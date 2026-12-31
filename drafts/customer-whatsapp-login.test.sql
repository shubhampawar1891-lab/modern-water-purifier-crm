begin;
create temp table customers(id uuid primary key,name text,phone text,customer_status text);
insert into customers values('10000000-0000-0000-0000-000000000001','Demo Alpha','9000000001','Active'),('10000000-0000-0000-0000-000000000002','Demo Beta','9000000002','Active'),('10000000-0000-0000-0000-000000000003','Inactive','9000000003','Inactive');
create temp table customer_login_challenges(
 id uuid primary key, customer_id uuid references pg_temp.customers(id) on delete cascade,
 phone10 text not null, normalized_name text not null, phone_mac text not null,
 otp_mac text not null, state text not null check(state in('reserved','no_match','sent','failed','used','locked','superseded')),
 attempts int not null default 0 check(attempts between 0 and 5),created_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '5 minutes'
);
create temp table customer_login_sessions(
 token_mac text primary key,customer_id uuid not null references pg_temp.customers(id) on delete cascade,
 phone10 text not null,normalized_name text not null,expires_at timestamptz not null default now()+interval '30 minutes',revoked_at timestamptz
);
create index customer_login_phone_rate on pg_temp.customer_login_challenges(phone_mac,created_at);
alter table pg_temp.customer_login_challenges enable row level security;
alter table pg_temp.customer_login_sessions enable row level security;
revoke all on pg_temp.customer_login_challenges,pg_temp.customer_login_sessions from public,anon,authenticated,service_role;

create function pg_temp.crm_customer_login_exchange_internal(action text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare v_challenge uuid; v_phone text; v_name text; v_phone_mac text; v_otp_mac text; v_token_mac text;
 v_customer uuid; v_count int; v_row record; v_session record; v_current_name text; denied jsonb:=jsonb_build_object('status','unavailable');
begin
 if current_setting('role',true) is distinct from 'service_role' then raise exception 'Server access only' using errcode='42501';end if;
 if action='reserve' then
  v_challenge:=(p->>'challenge_id')::uuid;v_phone:=regexp_replace(coalesce(p->>'phone',''),'[^0-9]','','g');
  if v_phone~'^91[6-9][0-9]{9}$' then v_phone:=right(v_phone,10);end if;
  v_name:=lower(regexp_replace(trim(coalesce(p->>'name','')),'[[:space:]]+',' ','g'));v_phone_mac:=p->>'phone_mac';v_otp_mac:=p->>'otp_mac';
  if v_challenge is null or v_phone!~'^[6-9][0-9]{9}$' or v_name='' or length(v_name)>150 or coalesce(v_phone_mac,'')!~'^[0-9a-f]{64}$' or coalesce(v_otp_mac,'')!~'^[0-9a-f]{64}$' then return denied;end if;
  perform pg_advisory_xact_lock(hashtextextended('customer-login:'||v_phone_mac,0));
  if exists(select 1 from pg_temp.customer_login_challenges c where c.phone_mac=v_phone_mac and c.created_at>now()-interval '60 seconds') or (select count(*) from pg_temp.customer_login_challenges c where c.phone_mac=v_phone_mac and c.created_at>now()-interval '15 minutes')>=3 then return denied;end if;
  select count(*)::int,(array_agg(c.id order by c.id) filter(where lower(trim(coalesce(c.customer_status,'')))='active'))[1] into v_count,v_customer from pg_temp.customers c
   where regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') in(v_phone,'91'||v_phone,'0'||v_phone) and lower(regexp_replace(trim(c.name),'[[:space:]]+',' ','g'))=v_name;
  if v_count<>1 then v_customer:=null;end if;
  if v_customer is not null then update pg_temp.customer_login_challenges c set state='superseded' where c.customer_id=v_customer and c.state in('reserved','sent');end if;
  insert into pg_temp.customer_login_challenges(id,customer_id,phone10,normalized_name,phone_mac,otp_mac,state)
   values(v_challenge,v_customer,case when v_customer is null then '' else v_phone end,case when v_customer is null then '' else v_name end,v_phone_mac,v_otp_mac,case when v_customer is null then 'no_match' else 'reserved' end);
  return jsonb_build_object('status',case when v_customer is null then 'unavailable' else 'send_allowed' end);
 elsif action='delivery' then
  if jsonb_typeof(p->'accepted') is distinct from 'boolean' then return denied;end if;
  update pg_temp.customer_login_challenges c set state=case when (p->>'accepted')::boolean then 'sent' else 'failed' end
   where c.id=(p->>'challenge_id')::uuid and c.state='reserved' and c.expires_at>now();
  return jsonb_build_object('status',case when found then 'recorded' else 'unavailable' end);
 elsif action='verify' then
  v_otp_mac:=p->>'otp_mac';v_token_mac:=p->>'token_mac';v_challenge:=(p->>'challenge_id')::uuid;
  if coalesce(v_otp_mac,'')!~'^[0-9a-f]{64}$' or coalesce(v_token_mac,'')!~'^[0-9a-f]{64}$' then return denied;end if;
  select * into v_row from pg_temp.customer_login_challenges c where c.id=v_challenge for update;
  if not found or v_row.state<>'sent' or v_row.expires_at<=now() or v_row.attempts>=5 or v_row.customer_id is null then return denied;end if;
  if v_row.otp_mac<>v_otp_mac then update pg_temp.customer_login_challenges c set attempts=v_row.attempts+1,state=case when v_row.attempts+1>=5 then 'locked' else 'sent' end where c.id=v_challenge;return denied;end if;
  perform 1 from pg_temp.customers c where c.id=v_row.customer_id and lower(trim(coalesce(c.customer_status,'')))='active' and regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') in(v_row.phone10,'91'||v_row.phone10,'0'||v_row.phone10) and lower(regexp_replace(trim(c.name),'[[:space:]]+',' ','g'))=v_row.normalized_name for share;
  if not found then return denied;end if;
  update pg_temp.customer_login_challenges c set state='used' where c.id=v_challenge;
  insert into pg_temp.customer_login_sessions(token_mac,customer_id,phone10,normalized_name) values(v_token_mac,v_row.customer_id,v_row.phone10,v_row.normalized_name);
  return jsonb_build_object('status','verified');
 elsif action='session' then
  v_token_mac:=p->>'token_mac';
  select * into v_session from pg_temp.customer_login_sessions s where s.token_mac=v_token_mac and s.revoked_at is null and s.expires_at>now();
  if not found then return denied;end if;
  select c.name into v_current_name from pg_temp.customers c where c.id=v_session.customer_id and lower(trim(coalesce(c.customer_status,'')))='active' and regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') in(v_session.phone10,'91'||v_session.phone10,'0'||v_session.phone10) and lower(regexp_replace(trim(c.name),'[[:space:]]+',' ','g'))=v_session.normalized_name;
  if not found or (select count(*) from pg_temp.customers c where regexp_replace(coalesce(c.phone,''),'[^0-9]','','g') in(v_session.phone10,'91'||v_session.phone10,'0'||v_session.phone10) and lower(regexp_replace(trim(c.name),'[[:space:]]+',' ','g'))=v_session.normalized_name)<>1 then return denied;end if;
  return jsonb_build_object('status','verified','verified_phone',v_session.phone10,'verified_name',v_current_name,'customer_id',v_session.customer_id);
 elsif action='logout' then
  update pg_temp.customer_login_sessions s set revoked_at=now() where s.token_mac=p->>'token_mac' and s.revoked_at is null;return jsonb_build_object('status','logged_out');
 end if;
 return denied;
exception when invalid_text_representation or unique_violation then return denied;
end $fn$;
revoke all on function pg_temp.crm_customer_login_exchange_internal(text,jsonb) from public,anon,authenticated;
grant execute on function pg_temp.crm_customer_login_exchange_internal(text,jsonb) to service_role;
create function pg_temp.crm_customer_login_exchange(action text,p jsonb) returns jsonb language sql security invoker set search_path='' as $f$ select pg_temp.crm_customer_login_exchange_internal(action,p) $f$;
revoke all on function pg_temp.crm_customer_login_exchange(text,jsonb) from public,anon,authenticated;
grant execute on function pg_temp.crm_customer_login_exchange(text,jsonb) to service_role;

do $$ begin if has_function_privilege('anon','pg_temp.crm_customer_login_exchange(text,jsonb)','execute') or has_function_privilege('authenticated','pg_temp.crm_customer_login_exchange(text,jsonb)','execute') then raise exception 'client may call';end if;end $$;
set local role service_role;
do $$ declare x jsonb; a uuid:='20000000-0000-0000-0000-000000000001'; b uuid:='20000000-0000-0000-0000-000000000002'; code text:=repeat('a',64); tok text:=repeat('b',64); begin
 x:=pg_temp.crm_customer_login_exchange('reserve',jsonb_build_object('challenge_id',a,'phone','9000000001','name','Demo Alpha','phone_mac',repeat('1',64),'otp_mac',code));if x->>'status'<>'send_allowed' then raise exception 'reserve failed';end if;
 x:=pg_temp.crm_customer_login_exchange('verify',jsonb_build_object('challenge_id',a,'otp_mac',code,'token_mac',tok));if x->>'status'<>'unavailable' then raise exception 'unsent OTP accepted';end if;
 x:=pg_temp.crm_customer_login_exchange('delivery',jsonb_build_object('challenge_id',a,'accepted',true));if x->>'status'<>'recorded' then raise exception 'delivery failed';end if;
 x:=pg_temp.crm_customer_login_exchange('verify',jsonb_build_object('challenge_id',a,'otp_mac',repeat('c',64),'token_mac',tok));if x->>'status'<>'unavailable' then raise exception 'wrong code accepted';end if;
 x:=pg_temp.crm_customer_login_exchange('verify',jsonb_build_object('challenge_id',a,'otp_mac',code,'token_mac',tok));if x->>'status'<>'verified' then raise exception 'correct OTP rejected';end if;
 x:=pg_temp.crm_customer_login_exchange('verify',jsonb_build_object('challenge_id',a,'otp_mac',code,'token_mac',repeat('d',64)));if x->>'status'<>'unavailable' then raise exception 'OTP reused';end if;
 x:=pg_temp.crm_customer_login_exchange('session',jsonb_build_object('token_mac',tok));if x->>'status'<>'verified' or x->>'verified_phone'<>'9000000001' then raise exception 'session identity wrong';end if;
 x:=pg_temp.crm_customer_login_exchange('session',jsonb_build_object('token_mac',repeat('d',64)));if x->>'status'<>'unavailable' then raise exception 'forged session accepted';end if;
 x:=pg_temp.crm_customer_login_exchange('reserve',jsonb_build_object('challenge_id','20000000-0000-0000-0000-000000000005','phone','9000000001','name','Demo Alpha','phone_mac',repeat('1',64),'otp_mac',code));if x->>'status'<>'unavailable' then raise exception 'resend not limited';end if;
 x:=pg_temp.crm_customer_login_exchange('reserve',jsonb_build_object('challenge_id',b,'phone','9000000002','name','Demo Beta','phone_mac',repeat('2',64),'otp_mac',code));if x->>'status'<>'send_allowed' then raise exception 'reserve beta failed';end if;
 perform pg_temp.crm_customer_login_exchange('delivery',jsonb_build_object('challenge_id',b,'accepted',true));
 for i in 1..5 loop x:=pg_temp.crm_customer_login_exchange('verify',jsonb_build_object('challenge_id',b,'otp_mac',repeat('c',64),'token_mac',repeat('e',64)));if x->>'status'<>'unavailable' then raise exception 'wrong code accepted';end if;end loop;
 x:=pg_temp.crm_customer_login_exchange('verify',jsonb_build_object('challenge_id',b,'otp_mac',code,'token_mac',repeat('e',64)));if x->>'status'<>'unavailable' then raise exception 'attempt limit bypassed';end if;
 x:=pg_temp.crm_customer_login_exchange('reserve',jsonb_build_object('challenge_id','20000000-0000-0000-0000-000000000003','phone','9000000003','name','Inactive','phone_mac',repeat('3',64),'otp_mac',code));if x->>'status'<>'unavailable' then raise exception 'inactive accepted';end if;
 x:=pg_temp.crm_customer_login_exchange('logout',jsonb_build_object('token_mac',tok));if x->>'status'<>'logged_out' then raise exception 'logout failed';end if;
 x:=pg_temp.crm_customer_login_exchange('session',jsonb_build_object('token_mac',tok));if x->>'status'<>'unavailable' then raise exception 'logout session valid';end if;
end $$;
reset role;
rollback;
select 'Customer login synthetic checks PASS; rolled back' as result;