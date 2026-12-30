CREATE OR REPLACE FUNCTION crm_private.crm_sms_verify_payment(
 p_actor_id uuid,p_booking_id bigint,p_challenge_id uuid,p_candidate_mac text,p_phone_mac text,p_destination text,
 p_charge numeric,p_amount numeric,p_expected_paid numeric,p_method text,p_payment_date date,p_due_date date,p_reference text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v_booking public.bookings%ROWTYPE;
 v_paid numeric;
 v_result text;
 v_today date := (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.crm_user_roles WHERE user_id=p_actor_id AND role='staff') THEN RETURN 'invalid_or_expired'; END IF;
 IF p_charge IS NULL OR p_amount IS NULL OR p_expected_paid IS NULL
 OR p_charge::text IN ('NaN','Infinity','-Infinity') OR p_amount::text IN ('NaN','Infinity','-Infinity') OR p_expected_paid::text IN ('NaN','Infinity','-Infinity')
 OR p_charge<0 OR p_amount<0 OR p_expected_paid<0 OR p_charge>1000000000 OR p_amount>1000000000
 OR p_charge<>round(p_charge,2) OR p_amount<>round(p_amount,2) OR p_expected_paid<>round(p_expected_paid,2)
 OR (p_amount>0 AND (p_method IS NULL OR p_method NOT IN ('Cash','UPI','Bank Transfer','Card','Other') OR p_payment_date IS NULL OR p_payment_date>v_today))
 THEN RETURN 'invalid_payment'; END IF;
 PERFORM pg_advisory_xact_lock(91891201::bigint);
 SELECT * INTO v_booking FROM public.bookings WHERE id=p_booking_id FOR UPDATE;
 IF NOT FOUND OR v_booking.service_status IS DISTINCT FROM 'in_progress' THEN RETURN 'invalid_or_expired'; END IF;
 SELECT coalesce(sum(amount),0) INTO v_paid FROM public.payments WHERE booking_id=p_booking_id;
 IF v_paid IS DISTINCT FROM p_expected_paid THEN RETURN 'payment_conflict'; END IF;
 IF v_paid+p_amount>p_charge THEN RETURN 'invalid_payment'; END IF;
 IF EXISTS(SELECT 1 FROM public.crm_booking_material_usage WHERE booking_id=p_booking_id AND state='digital') AND (p_amount<>0 OR p_charge IS DISTINCT FROM coalesce(v_booking.service_charge,0)) THEN RETURN 'digital_bill'; END IF;
 v_result:=crm_private.crm_sms_verify(p_actor_id,p_booking_id,p_challenge_id,p_candidate_mac,p_phone_mac,p_destination);
 IF v_result IS DISTINCT FROM 'completed' THEN RETURN v_result; END IF;
 -- Same transaction: any error rolls back OTP consumption, closure, material deduction and payment.
 UPDATE public.bookings SET service_charge=p_charge,
 payment_due_date=CASE WHEN p_charge=v_paid+p_amount THEN NULL ELSE coalesce(p_due_date,payment_due_date) END
 WHERE id=p_booking_id;
 IF p_amount>0 THEN
 INSERT INTO public.payments(booking_id,amount,payment_date,payment_method,reference_number,notes,created_by,staff_request_id)
 VALUES(p_booking_id,p_amount,p_payment_date,p_method,left(p_reference,250),'Received at OTP call closure',p_actor_id,p_challenge_id);
 END IF;
 RETURN 'completed';
END;
$$;
REVOKE ALL ON FUNCTION crm_private.crm_sms_verify_payment(uuid,bigint,uuid,text,text,text,numeric,numeric,numeric,text,date,date,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION crm_private.crm_sms_verify_payment(uuid,bigint,uuid,text,text,text,numeric,numeric,numeric,text,date,date,text) TO service_role;
CREATE OR REPLACE FUNCTION public.crm_sms_verify_payment(
 p_actor_id uuid,p_booking_id bigint,p_challenge_id uuid,p_candidate_mac text,p_phone_mac text,p_destination text,
 p_charge numeric,p_amount numeric,p_expected_paid numeric,p_method text,p_payment_date date,p_due_date date,p_reference text
) RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT crm_private.crm_sms_verify_payment(p_actor_id,p_booking_id,p_challenge_id,p_candidate_mac,p_phone_mac,p_destination,p_charge,p_amount,p_expected_paid,p_method,p_payment_date,p_due_date,p_reference)
$$;
REVOKE ALL ON FUNCTION public.crm_sms_verify_payment(uuid,bigint,uuid,text,text,text,numeric,numeric,numeric,text,date,date,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_sms_verify_payment(uuid,bigint,uuid,text,text,text,numeric,numeric,numeric,text,date,date,text) TO service_role;