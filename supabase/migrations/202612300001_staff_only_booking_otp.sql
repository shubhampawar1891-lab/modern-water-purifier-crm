ALTER TABLE crm_private.booking_otp_challenges DROP CONSTRAINT booking_otp_challenges_check;
ALTER TABLE crm_private.booking_otp_challenges ADD CONSTRAINT booking_otp_challenges_check CHECK (expires_at > created_at AND (expires_at = 'infinity'::timestamptz OR expires_at <= created_at + interval '5 minutes'));
ALTER TABLE crm_private.booking_completion_audit DROP CONSTRAINT booking_completion_audit_actor_role_check, DROP CONSTRAINT booking_completion_audit_check;
ALTER TABLE crm_private.booking_completion_audit ADD CONSTRAINT booking_completion_audit_actor_role_check CHECK (actor_role IN ('technician','staff','owner','manager')), ADD CONSTRAINT booking_completion_audit_check CHECK ((completion_method='sms_otp' AND actor_role IN ('technician','staff') AND technician_id IS NOT NULL AND challenge_id IS NOT NULL AND report_saved_at IS NOT NULL AND override_reason IS NULL) OR (completion_method='manual_override' AND actor_role IN ('owner','manager') AND challenge_id IS NULL AND override_reason IS NOT NULL AND length(trim(override_reason)) BETWEEN 5 AND 500));
CREATE OR REPLACE FUNCTION crm_private.crm_finalize_booking(p_booking_id bigint, p_actor_id uuid, p_challenge_id uuid, p_reason text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
    v_booking public.bookings%ROWTYPE;
    v_challenge crm_private.booking_otp_challenges%ROWTYPE;
    v_role text;
    v_actor_tech bigint;
    v_saved_at timestamptz;
    v_work_done text;
    v_method text;
BEGIN

    SELECT *
    INTO v_booking
    FROM public.bookings
    WHERE id = p_booking_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Booking not found';
    END IF;

    IF v_booking.service_status IS NULL
       OR v_booking.service_status NOT IN (
           'pending', 'in_progress'
       ) THEN
        RAISE EXCEPTION 'Booking cannot be completed';
    END IF;

    SELECT role, technician_id
    INTO v_role, v_actor_tech
    FROM public.crm_user_roles
    WHERE user_id = p_actor_id
    FOR UPDATE;

    IF NOT FOUND OR v_role IS NULL THEN
        RAISE EXCEPTION 'Access denied';
    END IF;

    SELECT saved_at, work_done
    INTO v_saved_at, v_work_done
    FROM crm_private.technician_reports
    WHERE booking_id = p_booking_id
      AND technician_id = v_booking.technician_id
    FOR UPDATE;

    IF p_challenge_id IS NOT NULL THEN

        v_method := 'sms_otp';

        IF v_role <> 'staff'
           OR v_booking.service_status <> 'in_progress'
        THEN
            RAISE EXCEPTION 'Access denied';
        END IF;

        PERFORM 1
        FROM public.technicians
        WHERE id = v_booking.technician_id
          AND lower(status) = 'active'
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Technician inactive';
        END IF;

        IF v_saved_at IS NULL
           OR coalesce(trim(v_work_done), '') = ''
        THEN
            RAISE EXCEPTION 'Service report required';
        END IF;

        SELECT *
        INTO v_challenge
        FROM crm_private.booking_otp_challenges
        WHERE id = p_challenge_id
        FOR UPDATE;

        IF NOT FOUND
           OR v_challenge.booking_id <> p_booking_id
           OR NOT EXISTS (SELECT 1 FROM public.crm_user_roles r WHERE r.user_id = v_challenge.requested_by AND r.role = 'technician' AND r.technician_id = v_booking.technician_id)
           OR v_challenge.technician_id IS DISTINCT FROM
              v_booking.technician_id
           OR v_challenge.customer_id IS DISTINCT FROM
              v_booking.customer_id
           OR v_challenge.report_saved_at IS DISTINCT FROM
              v_saved_at
           OR v_challenge.delivery_status <> 'sent'
           OR v_challenge.revoked_at IS NOT NULL
           OR v_challenge.consumed_at IS NULL
           OR v_challenge.consumed_at >
              v_challenge.expires_at
           OR v_challenge.consumed_xid IS DISTINCT FROM
              pg_current_xact_id()
        THEN
            RAISE EXCEPTION 'Valid OTP required';
        END IF;

        IF p_reason IS NOT NULL THEN
            RAISE EXCEPTION 'Invalid completion method';
        END IF;

    ELSE

        v_method := 'manual_override';

        IF v_role NOT IN ('owner', 'manager') THEN
            RAISE EXCEPTION 'Access denied';
        END IF;

        IF p_reason IS NULL
           OR length(trim(p_reason)) NOT BETWEEN 5 AND 500
        THEN
            RAISE EXCEPTION 'Completion reason required';
        END IF;

    END IF;

    INSERT INTO crm_private.booking_completion_audit (
        booking_id,
        customer_id,
        technician_id,
        completion_method,
        completed_by,
        actor_role,
        challenge_id,
        report_saved_at,
        override_reason
    )
    VALUES (
        p_booking_id,
        v_booking.customer_id,
        v_booking.technician_id,
        v_method,
        p_actor_id,
        v_role,
        p_challenge_id,
        v_saved_at,
        trim(p_reason)
    );

    UPDATE public.bookings
    SET
        service_status = 'completed',
        completed_date =
            (clock_timestamp() AT TIME ZONE
            'Asia/Kolkata')::date
    WHERE id = p_booking_id;

    IF v_saved_at IS NOT NULL THEN
        PERFORM crm_private.crm_copy_service_report(
            p_booking_id,
            v_saved_at
        );
    END IF;

    UPDATE crm_private.booking_otp_challenges
    SET revoked_at = clock_timestamp()
    WHERE booking_id = p_booking_id
      AND consumed_at IS NULL
      AND revoked_at IS NULL;

    RETURN 'completed';

END;
$function$
;
CREATE OR REPLACE FUNCTION crm_private.crm_sms_verify(p_actor_id uuid, p_booking_id bigint, p_challenge_id uuid, p_candidate_mac text, p_phone_mac text, p_destination text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_ch crm_private.booking_otp_challenges%ROWTYPE;
    v_customer uuid;
    v_tech bigint;
    v_phone text;
    v_saved_at timestamptz;
    v_phone_hash bytea;
    v_now timestamptz;
    v_attempts bigint;
BEGIN

    IF p_candidate_mac IS NULL
       OR p_candidate_mac !~ '^[0-9a-f]{64}$'
       OR p_phone_mac IS NULL
       OR p_phone_mac !~ '^[0-9a-f]{64}$'
    THEN
        RETURN 'invalid_or_expired';
    END IF;

    PERFORM pg_advisory_xact_lock(91891201::bigint);

    SELECT
        b.customer_id,
        b.technician_id,
        c.phone,
        d.saved_at
    INTO
        v_customer,
        v_tech,
        v_phone,
        v_saved_at
    FROM public.bookings b
    JOIN public.customers c
        ON c.id = b.customer_id
    JOIN public.crm_user_roles r
        ON r.user_id = p_actor_id
    JOIN public.technicians t
        ON t.id = b.technician_id
    JOIN crm_private.technician_reports d
        ON d.booking_id = b.id
        AND d.technician_id = b.technician_id
    WHERE b.id = p_booking_id
      AND r.user_id = p_actor_id
      AND r.role = 'staff'
      AND lower(t.status) = 'active'
      AND b.service_status = 'in_progress'
    FOR UPDATE OF b, c, r, t, d;

    IF NOT FOUND THEN
        RETURN 'invalid_or_expired';
    END IF;

    v_phone :=
        crm_private.crm_normalize_sms_phone(v_phone);

    IF v_phone IS NULL
       OR v_phone IS DISTINCT FROM p_destination
    THEN
        RETURN 'invalid_or_expired';
    END IF;

    v_phone_hash := decode(p_phone_mac, 'hex');

    SELECT *
    INTO v_ch
    FROM crm_private.booking_otp_challenges
    WHERE id = p_challenge_id
    FOR UPDATE;

    v_now := clock_timestamp();

    IF NOT FOUND
       OR v_ch.booking_id <> p_booking_id
       OR NOT EXISTS (SELECT 1 FROM public.crm_user_roles sender WHERE sender.user_id = v_ch.requested_by AND sender.role = 'technician' AND sender.technician_id = v_tech)
       OR v_ch.customer_id <> v_customer
       OR v_ch.technician_id <> v_tech
       OR v_ch.report_saved_at IS DISTINCT FROM v_saved_at
       OR v_ch.phone_mac IS DISTINCT FROM v_phone_hash
       OR v_ch.delivery_status <> 'sent'
       OR v_ch.expires_at <= v_now
       OR v_ch.consumed_at IS NOT NULL
       OR v_ch.revoked_at IS NOT NULL
    THEN
        RETURN 'invalid_or_expired';
    END IF;

    SELECT coalesce(sum(attempt_count), 0)
    INTO v_attempts
    FROM crm_private.booking_otp_challenges
    WHERE (
        booking_id = p_booking_id
        OR phone_mac = v_phone_hash
    )
    AND created_at > v_now - interval '30 minutes';

    IF v_ch.attempt_count >= 5
       OR v_attempts >= 5
    THEN
        RETURN 'attempt_limit';
    END IF;

    IF v_ch.otp_mac IS DISTINCT FROM
       decode(p_candidate_mac, 'hex')
    THEN

        UPDATE crm_private.booking_otp_challenges
        SET attempt_count = attempt_count + 1
        WHERE id = p_challenge_id;

        IF v_attempts + 1 >= 5 THEN
            RETURN 'attempt_limit';
        END IF;

        RETURN 'invalid_otp';

    END IF;

    UPDATE crm_private.booking_otp_challenges
    SET
        consumed_at = v_now,
        consumed_xid = pg_current_xact_id()
    WHERE id = p_challenge_id;

    RETURN crm_private.crm_finalize_booking(
        p_booking_id,
        p_actor_id,
        p_challenge_id,
        NULL
    );

END;
$function$
;
CREATE OR REPLACE FUNCTION crm_private.crm_sms_reserve(p_actor_id uuid, p_booking_id bigint, p_challenge_id uuid, p_otp_mac text, p_phone_mac text, p_destination text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_customer uuid;
    v_tech bigint;
    v_phone text;
    v_saved_at timestamptz;
    v_work_done text;
    v_phone_hash bytea;
    v_now timestamptz;
BEGIN

    IF p_challenge_id IS NULL
       OR p_otp_mac IS NULL
       OR p_otp_mac !~ '^[0-9a-f]{64}$'
       OR p_phone_mac IS NULL
       OR p_phone_mac !~ '^[0-9a-f]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid OTP request';
    END IF;

    PERFORM pg_advisory_xact_lock(91891201::bigint);

    SELECT
        b.customer_id,
        b.technician_id,
        c.phone,
        d.saved_at,
        d.work_done
    INTO
        v_customer,
        v_tech,
        v_phone,
        v_saved_at,
        v_work_done
    FROM public.bookings b
    JOIN public.customers c
        ON c.id = b.customer_id
    JOIN public.crm_user_roles r
        ON r.technician_id = b.technician_id
    JOIN public.technicians t
        ON t.id = b.technician_id
    JOIN crm_private.technician_reports d
        ON d.booking_id = b.id
        AND d.technician_id = b.technician_id
    WHERE b.id = p_booking_id
      AND r.user_id = p_actor_id
      AND r.role = 'technician'
      AND lower(t.status) = 'active'
      AND b.service_status = 'in_progress'
    FOR UPDATE OF b, c, r, t, d;

    IF NOT FOUND
       OR coalesce(trim(v_work_done), '') = ''
    THEN
        RAISE EXCEPTION 'Access denied or report missing';
    END IF;

    v_phone :=
        crm_private.crm_normalize_sms_phone(v_phone);

    IF v_phone IS NULL
       OR v_phone IS DISTINCT FROM p_destination
    THEN
        RAISE EXCEPTION 'Invalid customer mobile number';
    END IF;

    v_phone_hash := decode(p_phone_mac, 'hex');
    v_now := clock_timestamp();

    IF EXISTS (
        SELECT 1
        FROM crm_private.booking_otp_challenges
        WHERE (
            booking_id = p_booking_id
            OR phone_mac = v_phone_hash
        )
        AND created_at > v_now - interval '1 minute'
    ) THEN
        RAISE EXCEPTION 'Wait 60 seconds before resend';
    END IF;

    IF (
        SELECT count(*)
        FROM crm_private.booking_otp_challenges
        WHERE booking_id = p_booking_id
        AND created_at > v_now - interval '30 minutes'
    ) >= 3 THEN
        RAISE EXCEPTION 'Booking OTP request limit reached';
    END IF;

    IF (
        SELECT count(*)
        FROM crm_private.booking_otp_challenges
        WHERE phone_mac = v_phone_hash
        AND created_at > v_now - interval '1 hour'
    ) >= 5 THEN
        RAISE EXCEPTION 'Customer OTP request limit reached';
    END IF;

    IF (
        SELECT count(*)
        FROM crm_private.booking_otp_challenges
        WHERE technician_id = v_tech
        AND created_at > v_now - interval '1 hour'
    ) >= 20 THEN
        RAISE EXCEPTION 'Technician OTP limit reached';
    END IF;

    IF (
        SELECT coalesce(sum(attempt_count), 0)
        FROM crm_private.booking_otp_challenges
        WHERE (
            booking_id = p_booking_id
            OR phone_mac = v_phone_hash
        )
        AND created_at > v_now - interval '30 minutes'
    ) >= 5 THEN
        RAISE EXCEPTION 'OTP attempts limit reached';
    END IF;

    UPDATE crm_private.booking_otp_challenges
    SET revoked_at = v_now
    WHERE booking_id = p_booking_id
      AND consumed_at IS NULL
      AND revoked_at IS NULL;

    INSERT INTO crm_private.booking_otp_challenges (
        id,
        booking_id,
        technician_id,
        customer_id,
        requested_by,
        otp_mac,
        phone_mac,
        report_saved_at,
        created_at,
        expires_at
    )
    VALUES (
        p_challenge_id,
        p_booking_id,
        v_tech,
        v_customer,
        p_actor_id,
        decode(p_otp_mac, 'hex'),
        v_phone_hash,
        v_saved_at,
        v_now,
        'infinity'::timestamptz
    );

    RETURN p_challenge_id;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.crm_sms_context(p_actor_id uuid,p_booking_id bigint,p_action text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
SELECT jsonb_build_object('destination',crm_private.crm_normalize_sms_phone(c.phone),'challenge_id',CASE WHEN p_action='verify' THEN ch.id ELSE NULL END)
FROM public.bookings b JOIN public.customers c ON c.id=b.customer_id
JOIN public.crm_user_roles r ON r.user_id=p_actor_id
JOIN public.technicians t ON t.id=b.technician_id
JOIN crm_private.technician_reports d ON d.booking_id=b.id AND d.technician_id=b.technician_id
LEFT JOIN LATERAL (SELECT o.id FROM crm_private.booking_otp_challenges o WHERE o.booking_id=b.id AND o.technician_id=b.technician_id AND o.customer_id=b.customer_id AND o.report_saved_at=d.saved_at AND o.delivery_status='sent' AND o.revoked_at IS NULL AND o.consumed_at IS NULL AND o.expires_at>clock_timestamp() ORDER BY o.created_at DESC LIMIT 1) ch ON true
WHERE b.id=p_booking_id AND b.service_status='in_progress' AND lower(t.status)='active' AND coalesce(trim(d.work_done),'')<>''
AND crm_private.crm_normalize_sms_phone(c.phone) IS NOT NULL
AND ((p_action='send' AND r.role='technician' AND r.technician_id=b.technician_id) OR (p_action='verify' AND r.role='staff' AND ch.id IS NOT NULL))
$$;
REVOKE ALL ON FUNCTION public.crm_sms_context(uuid,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_sms_context(uuid,bigint,text) TO service_role;