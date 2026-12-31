// OFFLINE server adapter draft. No deploy entry point, credentials or network calls.
// All provider/DB operations are injected server-side. Never import into a browser bundle.
const ORIGIN='https://service.modernwaterpurifier.in';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN=/^[0-9a-f]{64}$/;
const issues=new Set(['no_water','low_flow','leak','taste','power','noise','routine','other']);
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
export function normalizePhone(value){if(typeof value!=='string'||!/^[+\d ()-]{10,22}$/.test(value))return null;return value.replace(/\D/g,'').match(/^(?:91|0)?([6-9]\d{9})$/)?.[1]||null}
function otp(){let v=new Uint32Array(1);do{crypto.getRandomValues(v)}while(v[0]>=4294000000);return String(v[0]%1000000).padStart(6,'0')}
function date(value){return value==null||value===''?null:typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value?value:false}
export function createCustomerPortalHandler({secret,rpc,sendOtp,admit,defer}={}){
 // admit MUST enforce global spend limit and trusted gateway IP abuse limit; fail closed without it.
 const enabled=secret instanceof Uint8Array&&secret.byteLength>=32&&[rpc,sendOtp,admit,defer].every(f=>typeof f==='function');
 const key=enabled?crypto.subtle.importKey('raw',secret,{name:'HMAC',hash:'SHA-256'},false,['sign']):null;
 async function mac(value){return hex(new Uint8Array(await crypto.subtle.sign('HMAC',await key,new TextEncoder().encode(value))))}
 return async function handle(req){
  const origin=req.headers.get('Origin'), headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization,content-type,apikey,x-client-info'};
  if(origin===ORIGIN)headers['Access-Control-Allow-Origin']=origin;
  const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
  if(origin!==ORIGIN)return reply({status:'unavailable'},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return reply({status:'unavailable'},405);
  if(!enabled)return reply({status:'unavailable'},503);
  if(Number(req.headers.get('content-length')||0)>4096)return reply({status:'invalid_request'},413);
  try{
   const raw=await req.text();if(raw.length>4096)return reply({status:'invalid_request'},413);
   const b=JSON.parse(raw),action=b?.action;
   if(!['start','verify','snapshot','booking','change','logout'].includes(action))return reply({status:'invalid_request'},400);
   if(await admit(req,action)!==true)return reply({status:'unavailable'},429);
   const authCall=(action,p)=>rpc('crm_customer_login_exchange',{action,p});
   if(action==='start'){
    const id=crypto.randomUUID(),phone=normalizePhone(b.phone),name=typeof b.name==='string'?b.name.trim():'';
    if(!phone||!name||name.length>150)return reply({status:'invalid_request'},400);
    const code=otp(),phoneMac=await mac('phone:'+phone),otpMac=await mac('login:'+id+':'+code);
    // Defer the same reserve task for every well-formed request; unknown accounts receive identical response shape.
    await defer(async()=>{
     try{
      const reserved=await authCall('reserve',{challenge_id:id,phone,name,phone_mac:phoneMac,otp_mac:otpMac});
      if(reserved?.status!=='send_allowed')return;
      let accepted=false;
      try{accepted=(await sendOtp({destination:phone,otp:code,purpose:'customer_login'}))?.accepted===true}catch{}
      await authCall('delivery',{challenge_id:id,accepted});
     }catch{/* do not log private payloads */}
    });
    return reply({status:'requested',challenge_id:id});
   }
   if(action==='verify'){
    if(typeof b.challenge_id!=='string'||!UUID.test(b.challenge_id)||typeof b.code!=='string'||!/^\d{6}$/.test(b.code))return reply({status:'unavailable'});
    const token=hex(crypto.getRandomValues(new Uint8Array(32)));
    const result=await authCall('verify',{challenge_id:b.challenge_id,otp_mac:await mac('login:'+b.challenge_id+':'+b.code),token_mac:await mac('session:'+token)});
    return result?.status==='verified'?reply({status:'verified',token}):reply({status:'unavailable'});
   }
   const token=req.headers.get('Authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
   if(!token||!TOKEN.test(token))return reply({status:'login_required'},401);
   const token_mac=await mac('session:'+token);
   if(action==='logout'){await authCall('logout',{token_mac});return reply({status:'logged_out'});}
   const session=await authCall('session',{token_mac});
   if(session?.status!=='verified'||!normalizePhone(session.verified_phone)||typeof session.verified_name!=='string'||!session.verified_name.trim())return reply({status:'login_required'},401);
   const id={p_verified_phone:session.verified_phone,p_verified_name:session.verified_name};
   if(action==='snapshot'){const data=await rpc('crm_customer_portal_snapshot',{p_verified_phone:id.p_verified_phone,p_customer_name:id.p_verified_name});return reply({status:'ok',machines:Array.isArray(data)?data:[]});}
   const requestId=b.request_id,d=date(b.preferred_date);
   if(typeof requestId!=='string'||!UUID.test(requestId)||d===false)return reply({status:'invalid_request'},400);
   if(action==='booking'){
    const details=typeof b.details==='string'?b.details.trim():'';if(!issues.has(b.issue)||details.length>500||(b.issue==='other'&&!details))return reply({status:'invalid_request'},400);
    const out=await rpc('crm_create_verified_customer_booking',{...id,p_request_id:requestId,p_issue:b.issue,p_details:details,p_preferred_date:d});
    const status=['received','already_received','already_pending','contact_office','retry','invalid_request'].includes(out?.status)?out.status:'unavailable';
    return reply({status,...(['received','already_received','already_pending'].includes(status)&&Number.isSafeInteger(out.booking_id)?{booking_id:out.booking_id}:{})});
   }
   const reason=typeof b.reason==='string'?b.reason.trim():'';
   if(!['cancel','reschedule'].includes(b.kind)||!Number.isSafeInteger(b.booking_id)||b.booking_id<=0||!reason||reason.length>500||(b.kind==='cancel'&&d!==null)||(b.kind==='reschedule'&&d===null))return reply({status:'invalid_request'},400);
   const out=await rpc('crm_request_verified_booking_change',{...id,p_request_id:requestId,p_booking_id:b.booking_id,p_kind:b.kind,p_reason:reason,p_preferred_date:d});
   return reply({status:['received','already_received','contact_office','retry','invalid_request'].includes(out?.status)?out.status:'unavailable'});
  }catch{return reply({status:'unavailable'},503)}
 };
}
