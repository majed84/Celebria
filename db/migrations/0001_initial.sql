DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'celebria_app') THEN
    CREATE ROLE celebria_app NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'celebria_service') THEN
    CREATE ROLE celebria_service NOLOGIN BYPASSRLS;
  END IF;
END
$$;

CREATE TABLE celebria_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE,
  phone text UNIQUE,
  password_hash text NOT NULL,
  full_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('venue_owner', 'groom', 'scanner', 'super_admin')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

CREATE TABLE celebria_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES celebria_users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX celebria_sessions_expiry_idx ON celebria_sessions(expires_at);

CREATE TABLE celebria_admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES celebria_users(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE celebria_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  price_monthly numeric(12, 2) NOT NULL DEFAULT 0 CHECK (price_monthly >= 0),
  price_yearly numeric(12, 2) NOT NULL DEFAULT 0 CHECK (price_yearly >= 0),
  max_guests_per_booking integer NOT NULL DEFAULT 100 CHECK (max_guests_per_booking > 0),
  features jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(features) = 'object'),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE celebria_venues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  location_lat double precision,
  location_lng double precision,
  timezone text NOT NULL DEFAULT 'Asia/Riyadh',
  max_capacity integer NOT NULL CHECK (max_capacity BETWEEN 1 AND 10000),
  owner_id uuid NOT NULL UNIQUE REFERENCES celebria_users(id) ON DELETE RESTRICT,
  subscription_status text NOT NULL DEFAULT 'trial'
    CHECK (subscription_status IN ('trial', 'active', 'past_due', 'cancelled', 'expired')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((location_lat IS NULL) = (location_lng IS NULL)),
  CHECK (location_lat IS NULL OR location_lat BETWEEN -90 AND 90),
  CHECK (location_lng IS NULL OR location_lng BETWEEN -180 AND 180)
);

CREATE TABLE celebria_venue_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id uuid NOT NULL REFERENCES celebria_venues(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES celebria_users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('venue_owner', 'scanner')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (venue_id, user_id)
);

CREATE TABLE celebria_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id uuid NOT NULL REFERENCES celebria_venues(id) ON DELETE RESTRICT,
  plan_id uuid NOT NULL REFERENCES celebria_plans(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'trial'
    CHECK (status IN ('trial', 'active', 'past_due', 'cancelled', 'expired')),
  current_period_start date NOT NULL DEFAULT current_date,
  current_period_end date NOT NULL,
  trial_ends_at date,
  cancelled_at timestamptz,
  archived_at timestamptz,
  billing_cycle text NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'yearly')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX celebria_subscriptions_venue_idx ON celebria_subscriptions(venue_id, created_at DESC);
CREATE INDEX celebria_subscriptions_renewal_idx ON celebria_subscriptions(status, current_period_end);

CREATE TABLE celebria_venue_features (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id uuid NOT NULL REFERENCES celebria_venues(id) ON DELETE CASCADE,
  feature_key text NOT NULL CHECK (feature_key IN (
    'gifts', 'sms', 'reports_export', 'qr_branding', 'guest_management', 'realtime_calendar'
  )),
  enabled boolean NOT NULL,
  override_reason text,
  created_by uuid REFERENCES celebria_admins(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (venue_id, feature_key)
);

CREATE TABLE celebria_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id uuid NOT NULL REFERENCES celebria_venues(id) ON DELETE RESTRICT,
  groom_id uuid REFERENCES celebria_users(id) ON DELETE SET NULL,
  event_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'booked', 'cancelled')),
  invitation_message text CHECK (invitation_message IS NULL OR length(invitation_message) <= 1000),
  invitation_design text NOT NULL DEFAULT 'classic' CHECK (invitation_design IN ('classic', 'floral', 'modern')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_time > start_time),
  UNIQUE (venue_id, event_date, start_time)
);
CREATE INDEX celebria_bookings_venue_date_idx ON celebria_bookings(venue_id, event_date, start_time);

CREATE TABLE celebria_grooms (
  id uuid PRIMARY KEY REFERENCES celebria_users(id) ON DELETE CASCADE,
  phone text NOT NULL UNIQUE,
  venue_id uuid NOT NULL REFERENCES celebria_venues(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE celebria_guests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES celebria_bookings(id) ON DELETE CASCADE,
  groom_id uuid NOT NULL REFERENCES celebria_grooms(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 120),
  phone text CHECK (phone IS NULL OR length(phone) <= 20),
  qr_login_token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  qr_info_token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX celebria_guests_booking_idx ON celebria_guests(booking_id);

CREATE TABLE celebria_login_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_id uuid NOT NULL UNIQUE REFERENCES celebria_guests(id) ON DELETE RESTRICT,
  scanned_at timestamptz NOT NULL DEFAULT now(),
  scanner_id uuid REFERENCES celebria_users(id) ON DELETE SET NULL,
  success boolean NOT NULL DEFAULT true
);

CREATE TABLE celebria_gifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES celebria_bookings(id) ON DELETE CASCADE,
  guest_id uuid REFERENCES celebria_guests(id) ON DELETE SET NULL,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  payment_status text NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded')),
  gateway text NOT NULL DEFAULT 'manual',
  gateway_ref text,
  message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE celebria_congratulations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES celebria_bookings(id) ON DELETE CASCADE,
  guest_id uuid REFERENCES celebria_guests(id) ON DELETE SET NULL,
  text text NOT NULL CHECK (length(text) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE celebria_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES celebria_subscriptions(id) ON DELETE RESTRICT,
  venue_id uuid NOT NULL REFERENCES celebria_venues(id) ON DELETE RESTRICT,
  target_plan_id uuid REFERENCES celebria_plans(id) ON DELETE RESTRICT,
  billing_cycle text CHECK (billing_cycle IN ('monthly', 'yearly')),
  amount numeric(12, 2) NOT NULL CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paid', 'failed', 'refunded')),
  gateway text NOT NULL DEFAULT 'manual',
  gateway_ref text,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX celebria_one_pending_plan_payment
  ON celebria_payments(subscription_id)
  WHERE status = 'pending' AND target_plan_id IS NOT NULL;

CREATE TABLE celebria_admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES celebria_admins(id) ON DELETE RESTRICT,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION celebria_current_user_id()
RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;

CREATE OR REPLACE FUNCTION celebria_current_role()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT role FROM celebria_users WHERE id = celebria_current_user_id() AND is_active
$$;

CREATE OR REPLACE FUNCTION celebria_current_venue_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (SELECT id FROM celebria_venues WHERE owner_id = celebria_current_user_id()),
    (SELECT venue_id FROM celebria_grooms WHERE id = celebria_current_user_id()),
    (SELECT venue_id FROM celebria_venue_members
      WHERE user_id = celebria_current_user_id() AND role = 'scanner' LIMIT 1)
  )
$$;

CREATE OR REPLACE FUNCTION celebria_is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM celebria_admins WHERE user_id = celebria_current_user_id())
$$;

CREATE OR REPLACE FUNCTION celebria_protect_venue_controls()
RETURNS trigger LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user = 'celebria_service' OR pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.timezone) THEN
    RAISE EXCEPTION 'المنطقة الزمنية غير صالحة';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.owner_id <> celebria_current_user_id() AND NOT celebria_is_admin() THEN
      RAISE EXCEPTION 'لا يمكن إنشاء صالة لمستخدم آخر';
    END IF;
    IF NOT celebria_is_admin() THEN
      NEW.status := 'active';
      NEW.subscription_status := 'trial';
    END IF;
  ELSIF NOT celebria_is_admin() AND (
    NEW.owner_id IS DISTINCT FROM OLD.owner_id
    OR NEW.status IS DISTINCT FROM OLD.status
    OR NEW.subscription_status IS DISTINCT FROM OLD.subscription_status
  ) THEN
    RAISE EXCEPTION 'لا يمكن تعديل حالة الصالة أو مالكها مباشرة';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER celebria_venues_protect_controls
BEFORE INSERT OR UPDATE ON celebria_venues
FOR EACH ROW EXECUTE FUNCTION celebria_protect_venue_controls();

CREATE OR REPLACE FUNCTION celebria_prevent_unsafe_delete()
RETURNS trigger LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_TABLE_NAME IN ('celebria_venues', 'celebria_subscriptions') THEN
    RAISE EXCEPTION 'الحذف النهائي غير مسموح؛ استخدم الأرشفة أو الإلغاء';
  END IF;
  IF TG_TABLE_NAME = 'celebria_plans' AND EXISTS (
    SELECT 1 FROM celebria_subscriptions
    WHERE plan_id = OLD.id AND status IN ('trial', 'active') AND archived_at IS NULL
  ) THEN
    RAISE EXCEPTION 'لا يمكن حذف خطة مرتبطة باشتراك نشط';
  END IF;
  RETURN OLD;
END
$$;
CREATE TRIGGER celebria_venues_no_delete BEFORE DELETE ON celebria_venues
FOR EACH ROW EXECUTE FUNCTION celebria_prevent_unsafe_delete();
CREATE TRIGGER celebria_subscriptions_no_delete BEFORE DELETE ON celebria_subscriptions
FOR EACH ROW EXECUTE FUNCTION celebria_prevent_unsafe_delete();
CREATE TRIGGER celebria_plans_active_delete_guard BEFORE DELETE ON celebria_plans
FOR EACH ROW EXECUTE FUNCTION celebria_prevent_unsafe_delete();

CREATE OR REPLACE FUNCTION celebria_audit_admin_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE admin_id uuid;
DECLARE target_id uuid;
DECLARE before_row jsonb;
DECLARE after_row jsonb;
BEGIN
  IF current_user = 'celebria_service' OR NOT celebria_is_admin() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  SELECT id INTO admin_id FROM celebria_admins WHERE user_id = celebria_current_user_id();
  IF TG_OP = 'DELETE' THEN
    target_id := OLD.id;
    before_row := to_jsonb(OLD);
  ELSIF TG_OP = 'INSERT' THEN
    target_id := NEW.id;
    after_row := to_jsonb(NEW);
  ELSE
    target_id := NEW.id;
    before_row := to_jsonb(OLD);
    after_row := to_jsonb(NEW);
  END IF;
  INSERT INTO celebria_admin_audit_log(admin_id, action, target_type, target_id, metadata)
  VALUES (
    admin_id,
    lower(TG_OP) || '.' || TG_TABLE_NAME,
    replace(TG_TABLE_NAME, 'celebria_', ''),
    target_id,
    jsonb_build_object('before', before_row, 'after', after_row)
  );
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER celebria_venues_admin_audit AFTER INSERT OR UPDATE ON celebria_venues
FOR EACH ROW EXECUTE FUNCTION celebria_audit_admin_change();
CREATE TRIGGER celebria_plans_admin_audit AFTER INSERT OR UPDATE OR DELETE ON celebria_plans
FOR EACH ROW EXECUTE FUNCTION celebria_audit_admin_change();
CREATE TRIGGER celebria_subscriptions_admin_audit AFTER INSERT OR UPDATE ON celebria_subscriptions
FOR EACH ROW EXECUTE FUNCTION celebria_audit_admin_change();
CREATE TRIGGER celebria_features_admin_audit AFTER INSERT OR UPDATE ON celebria_venue_features
FOR EACH ROW EXECUTE FUNCTION celebria_audit_admin_change();
CREATE TRIGGER celebria_payments_admin_audit AFTER INSERT OR UPDATE ON celebria_payments
FOR EACH ROW EXECUTE FUNCTION celebria_audit_admin_change();
CREATE OR REPLACE FUNCTION celebria_prevent_audit_mutation()
RETURNS trigger LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'سجل التدقيق غير قابل للتعديل أو الحذف';
END
$$;
CREATE TRIGGER celebria_audit_immutable BEFORE UPDATE OR DELETE ON celebria_admin_audit_log
FOR EACH ROW EXECUTE FUNCTION celebria_prevent_audit_mutation();

CREATE OR REPLACE FUNCTION celebria_is_feature_enabled(p_venue_id uuid, p_feature_key text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    v.status = 'active'
    AND s.status IN ('trial', 'active')
    AND s.current_period_end >= (now() AT TIME ZONE v.timezone)::date
    AND COALESCE(f.enabled, (p.features ->> p_feature_key)::boolean, false),
    false
  )
  FROM celebria_venues v
  LEFT JOIN LATERAL (
    SELECT sub.plan_id, sub.status, sub.current_period_end
    FROM celebria_subscriptions sub
    WHERE sub.venue_id = v.id AND sub.archived_at IS NULL
    ORDER BY sub.created_at DESC LIMIT 1
  ) s ON true
  LEFT JOIN celebria_plans p ON p.id = s.plan_id
  LEFT JOIN celebria_venue_features f ON f.venue_id = v.id AND f.feature_key = p_feature_key
  WHERE v.id = p_venue_id
$$;

CREATE OR REPLACE FUNCTION celebria_create_trial_subscription()
RETURNS trigger LANGUAGE plpgsql
AS $$
DECLARE basic_plan uuid;
BEGIN
  SELECT id INTO basic_plan FROM celebria_plans WHERE name = 'Basic' AND is_active LIMIT 1;
  IF basic_plan IS NOT NULL THEN
    INSERT INTO celebria_subscriptions(venue_id, plan_id, status, current_period_start, current_period_end, trial_ends_at)
    VALUES (NEW.id, basic_plan, 'trial', current_date, current_date + 14, current_date + 14);
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER celebria_venue_trial_subscription
AFTER INSERT ON celebria_venues FOR EACH ROW EXECUTE FUNCTION celebria_create_trial_subscription();

CREATE OR REPLACE FUNCTION celebria_sync_venue_subscription_status()
RETURNS trigger LANGUAGE plpgsql
AS $$
DECLARE next_status text;
BEGIN
  SELECT status INTO next_status FROM celebria_subscriptions
  WHERE venue_id = NEW.venue_id AND archived_at IS NULL
  ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'trial' THEN 1 WHEN 'past_due' THEN 2 WHEN 'cancelled' THEN 3 ELSE 4 END,
    created_at DESC LIMIT 1;
  UPDATE celebria_venues SET subscription_status = COALESCE(next_status, 'expired') WHERE id = NEW.venue_id;
  RETURN NEW;
END
$$;
CREATE TRIGGER celebria_subscription_sync_venue
AFTER INSERT OR UPDATE ON celebria_subscriptions FOR EACH ROW EXECUTE FUNCTION celebria_sync_venue_subscription_status();

CREATE OR REPLACE FUNCTION celebria_enforce_guest_limit()
RETURNS trigger LANGUAGE plpgsql
AS $$
DECLARE venue_limit integer;
DECLARE current_guests integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM celebria_bookings WHERE id = NEW.booking_id AND groom_id = NEW.groom_id FOR UPDATE
  ) THEN
    RAISE EXCEPTION 'الحجز غير مرتبط بحساب العريس';
  END IF;
  SELECT LEAST(p.max_guests_per_booking, v.max_capacity) INTO venue_limit
  FROM celebria_bookings b
  JOIN celebria_venues v ON v.id = b.venue_id
  JOIN LATERAL (
    SELECT plan_id FROM celebria_subscriptions
    WHERE venue_id = b.venue_id AND archived_at IS NULL AND status IN ('trial', 'active')
    ORDER BY created_at DESC LIMIT 1
  ) s ON true
  JOIN celebria_plans p ON p.id = s.plan_id
  WHERE b.id = NEW.booking_id;
  IF venue_limit IS NULL THEN RAISE EXCEPTION 'لا يوجد اشتراك نشط يسمح بإضافة المعازيم'; END IF;
  SELECT count(*) INTO current_guests FROM celebria_guests WHERE booking_id = NEW.booking_id;
  IF current_guests >= venue_limit THEN RAISE EXCEPTION 'تم الوصول إلى الحد الأقصى للمعازيم في الخطة'; END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER celebria_guest_limit
BEFORE INSERT ON celebria_guests FOR EACH ROW EXECUTE FUNCTION celebria_enforce_guest_limit();

CREATE OR REPLACE FUNCTION celebria_enforce_booking_features()
RETURNS trigger LANGUAGE plpgsql
AS $$
DECLARE active_role text;
BEGIN
  IF current_user = 'celebria_service' OR celebria_is_admin() THEN
    RETURN NEW;
  END IF;
  active_role := celebria_current_role();
  IF active_role = 'venue_owner' THEN
    IF NOT celebria_is_feature_enabled(NEW.venue_id, 'realtime_calendar') THEN
      RAISE EXCEPTION 'ميزة إدارة المواعيد غير متاحة في الاشتراك الحالي';
    END IF;
  ELSIF active_role = 'groom' AND TG_OP = 'UPDATE' THEN
    IF NEW.venue_id IS DISTINCT FROM OLD.venue_id
      OR NEW.groom_id IS DISTINCT FROM OLD.groom_id
      OR NEW.status IS DISTINCT FROM OLD.status
      OR NEW.event_date IS DISTINCT FROM OLD.event_date
      OR NEW.start_time IS DISTINCT FROM OLD.start_time
      OR NEW.end_time IS DISTINCT FROM OLD.end_time THEN
      RAISE EXCEPTION 'لا يمكن تعديل بيانات الحجز الأساسية';
    END IF;
    IF NOT celebria_is_feature_enabled(NEW.venue_id, 'qr_branding')
      AND NEW.invitation_design <> 'classic' THEN
      RAISE EXCEPTION 'ميزة تخصيص الدعوة غير متاحة في الاشتراك الحالي';
    END IF;
  ELSE
    RAISE EXCEPTION 'غير مصرح بتعديل هذا الحجز';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER celebria_bookings_feature_guard
BEFORE INSERT OR UPDATE ON celebria_bookings
FOR EACH ROW EXECUTE FUNCTION celebria_enforce_booking_features();

CREATE OR REPLACE FUNCTION celebria_enforce_guest_management()
RETURNS trigger LANGUAGE plpgsql
AS $$
DECLARE booking_id uuid;
DECLARE venue_id uuid;
BEGIN
  IF current_user = 'celebria_service' OR celebria_is_admin() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  booking_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.booking_id ELSE NEW.booking_id END;
  SELECT b.venue_id INTO venue_id FROM celebria_bookings b WHERE b.id = booking_id;
  IF celebria_current_role() <> 'groom'
    OR NOT celebria_is_feature_enabled(venue_id, 'guest_management') THEN
    RAISE EXCEPTION 'ميزة إدارة المعازيم غير متاحة في الاشتراك الحالي';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER celebria_guests_feature_guard
BEFORE INSERT OR UPDATE OR DELETE ON celebria_guests
FOR EACH ROW EXECUTE FUNCTION celebria_enforce_guest_management();

CREATE OR REPLACE FUNCTION celebria_apply_paid_subscription_plan()
RETURNS trigger LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'pending' AND NEW.status = 'paid' AND NEW.target_plan_id IS NOT NULL THEN
    UPDATE celebria_subscriptions
    SET plan_id = NEW.target_plan_id,
        billing_cycle = COALESCE(NEW.billing_cycle, 'monthly'),
        status = 'active',
        trial_ends_at = NULL,
        cancelled_at = NULL,
        current_period_start = current_date,
        current_period_end = CASE COALESCE(NEW.billing_cycle, 'monthly')
          WHEN 'yearly' THEN (current_date + interval '1 year')::date
          ELSE (current_date + interval '1 month')::date
        END
    WHERE id = NEW.subscription_id AND venue_id = NEW.venue_id
      AND archived_at IS NULL AND status IN ('trial', 'active', 'past_due');
    IF NOT FOUND THEN RAISE EXCEPTION 'تعذر تطبيق الخطة: الاشتراك غير نشط أو غير موجود'; END IF;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER celebria_apply_paid_subscription_plan
AFTER UPDATE OF status ON celebria_payments FOR EACH ROW EXECUTE FUNCTION celebria_apply_paid_subscription_plan();

ALTER TABLE celebria_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE celebria_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE celebria_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE celebria_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE celebria_venues ENABLE ROW LEVEL SECURITY;
ALTER TABLE celebria_venue_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE celebria_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE celebria_venue_features ENABLE ROW LEVEL SECURITY;
ALTER TABLE celebria_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE celebria_grooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE celebria_guests ENABLE ROW LEVEL SECURITY;
ALTER TABLE celebria_login_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE celebria_gifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE celebria_congratulations ENABLE ROW LEVEL SECURITY;
ALTER TABLE celebria_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE celebria_admin_audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY celebria_users_self ON celebria_users FOR SELECT TO celebria_app
  USING (id = celebria_current_user_id());
CREATE POLICY celebria_sessions_self ON celebria_sessions FOR ALL TO celebria_app
  USING (user_id = celebria_current_user_id()) WITH CHECK (user_id = celebria_current_user_id());
CREATE POLICY celebria_admins_admin ON celebria_admins FOR ALL TO celebria_app
  USING (celebria_is_admin()) WITH CHECK (celebria_is_admin());
CREATE POLICY celebria_plans_read ON celebria_plans FOR SELECT TO celebria_app
  USING (is_active OR celebria_is_admin());
CREATE POLICY celebria_plans_admin_write ON celebria_plans FOR ALL TO celebria_app
  USING (celebria_is_admin()) WITH CHECK (celebria_is_admin());
CREATE POLICY celebria_venues_scope ON celebria_venues FOR ALL TO celebria_app
  USING (owner_id = celebria_current_user_id() OR celebria_is_admin())
  WITH CHECK (owner_id = celebria_current_user_id() OR celebria_is_admin());
CREATE POLICY celebria_members_scope ON celebria_venue_members FOR ALL TO celebria_app
  USING (user_id = celebria_current_user_id() OR venue_id = celebria_current_venue_id() OR celebria_is_admin())
  WITH CHECK (venue_id = celebria_current_venue_id() OR celebria_is_admin());
CREATE POLICY celebria_subscriptions_scope ON celebria_subscriptions FOR ALL TO celebria_app
  USING (venue_id = celebria_current_venue_id() OR celebria_is_admin())
  WITH CHECK (venue_id = celebria_current_venue_id() OR celebria_is_admin());
CREATE POLICY celebria_features_scope ON celebria_venue_features FOR ALL TO celebria_app
  USING (venue_id = celebria_current_venue_id() OR celebria_is_admin())
  WITH CHECK (venue_id = celebria_current_venue_id() OR celebria_is_admin());
CREATE POLICY celebria_bookings_scope ON celebria_bookings FOR ALL TO celebria_app
  USING (venue_id = celebria_current_venue_id() OR groom_id = celebria_current_user_id()
    OR celebria_is_admin())
  WITH CHECK (venue_id = celebria_current_venue_id() OR groom_id = celebria_current_user_id()
    OR celebria_is_admin());
CREATE POLICY celebria_grooms_scope ON celebria_grooms FOR ALL TO celebria_app
  USING (id = celebria_current_user_id() OR venue_id = celebria_current_venue_id()
    OR celebria_is_admin())
  WITH CHECK (id = celebria_current_user_id() OR celebria_is_admin());
CREATE POLICY celebria_guests_scope ON celebria_guests FOR ALL TO celebria_app
  USING (groom_id = celebria_current_user_id()
    OR EXISTS (SELECT 1 FROM celebria_bookings b WHERE b.id = booking_id AND b.venue_id = celebria_current_venue_id())
    OR celebria_is_admin())
  WITH CHECK (groom_id = celebria_current_user_id()
    OR EXISTS (SELECT 1 FROM celebria_bookings b WHERE b.id = booking_id AND b.venue_id = celebria_current_venue_id())
    OR celebria_is_admin());
CREATE POLICY celebria_logs_scope ON celebria_login_logs FOR ALL TO celebria_app
  USING (EXISTS (SELECT 1 FROM celebria_guests g JOIN celebria_bookings b ON b.id = g.booking_id
    WHERE g.id = guest_id AND (b.venue_id = celebria_current_venue_id() OR b.groom_id = celebria_current_user_id()))
    OR celebria_is_admin())
  WITH CHECK (EXISTS (SELECT 1 FROM celebria_guests g JOIN celebria_bookings b ON b.id = g.booking_id
    WHERE g.id = guest_id AND (b.venue_id = celebria_current_venue_id() OR b.venue_id IN
      (SELECT venue_id FROM celebria_venue_members WHERE user_id = celebria_current_user_id() AND role = 'scanner')))
    OR celebria_is_admin());
CREATE POLICY celebria_gifts_scope ON celebria_gifts FOR ALL TO celebria_app
  USING (EXISTS (SELECT 1 FROM celebria_bookings b WHERE b.id = booking_id
    AND (b.venue_id = celebria_current_venue_id() OR b.groom_id = celebria_current_user_id()))
    OR celebria_is_admin())
  WITH CHECK (EXISTS (SELECT 1 FROM celebria_bookings b WHERE b.id = booking_id
    AND (b.venue_id = celebria_current_venue_id() OR b.groom_id = celebria_current_user_id()))
    OR celebria_is_admin());
CREATE POLICY celebria_congratulations_read ON celebria_congratulations FOR SELECT TO celebria_app
  USING (EXISTS (SELECT 1 FROM celebria_bookings b WHERE b.id = booking_id
    AND (b.venue_id = celebria_current_venue_id() OR b.groom_id = celebria_current_user_id()))
    OR celebria_is_admin());
CREATE POLICY celebria_payments_scope ON celebria_payments FOR ALL TO celebria_app
  USING (venue_id = celebria_current_venue_id() OR celebria_is_admin())
  WITH CHECK (venue_id = celebria_current_venue_id() OR celebria_is_admin());
CREATE POLICY celebria_audit_admin_read ON celebria_admin_audit_log FOR SELECT TO celebria_app
  USING (celebria_is_admin());
CREATE POLICY celebria_audit_admin_insert ON celebria_admin_audit_log FOR INSERT TO celebria_app
  WITH CHECK (celebria_is_admin());

GRANT USAGE ON SCHEMA public TO celebria_app, celebria_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO celebria_app, celebria_service;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO celebria_app, celebria_service;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO celebria_app, celebria_service;
GRANT celebria_app, celebria_service TO CURRENT_USER;
