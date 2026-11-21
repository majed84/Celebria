# مخطط قاعدة البيانات (Multi-Tenant)

## الجداول الأساسية
- `venues`: id, name, location_lat, location_lng, max_capacity, owner_id, subscription_status
- `bookings`: id, venue_id, groom_id, event_date, start_time, end_time, status (available/booked)
- `grooms`: id (auth.users), phone, venue_id (للارتباط بالصالة)
- `guests`: id, booking_id, groom_id, name, phone, qr_login_token (فريد), qr_info_token (فريد)
- `login_logs`: id, guest_id, scanned_at, scanner_id, success (boolean)
- `gifts`: id, booking_id, guest_id, amount, payment_status, message
- `congratulations`: id, booking_id, guest_id, text, created_at

## قواعد العزل
كل جدول يحتوي على `venue_id` يجب أن يُطبق عليه RLS بحيث لا يرى المستخدم إلا صفوف `venue_id = get_my_venue_id()`.
## جداول منصة الإدارة (Celebria Admin Console)

### celebria_admins
- id (uuid, PK)
- user_id (uuid, FK -> auth.users, UNIQUE)
- display_name (text)
- permissions (jsonb, default '{}') — لمستقبل صلاحيات دقيقة
- created_at (timestamptz)
> لا يوجد ربط بـ venues. جدول مستقل تمامًا. لا تسجيل عام فيه.

### celebria_plans (الخطط التجارية)
- id (uuid, PK)
- name (text) — "Basic", "Pro", "Enterprise"
- price_monthly (numeric)
- price_yearly (numeric)
- max_guests_per_booking (int)
- features (jsonb) — { qr_branding: true, gifts: true, sms: false, ... }
- is_active (boolean)
- created_at

### celebria_subscriptions
- id (uuid, PK)
- venue_id (uuid, FK -> celebria_venues)
- plan_id (uuid, FK -> celebria_plans)
- status (enum: trial | active | past_due | cancelled | expired)
- current_period_start (date)
- current_period_end (date)
- trial_ends_at (date, nullable)
- cancelled_at (timestamptz, nullable)
- created_at

### celebria_venue_features (تفعيل فردي)
> تجاوز لمزايا الخطة لصالة محددة (تفعيل/تعطيل يدوي من الإدارة)
- id (uuid, PK)
- venue_id (uuid, FK)
- feature_key (text) — نفس مفاتيح features في الخطة
- enabled (boolean)
- override_reason (text, nullable)
- created_by (uuid, FK -> celebria_admins)
- created_at

### celebria_admin_audit_log (سجل التدقيق)
- id (uuid, PK)
- admin_id (uuid, FK -> celebria_admins)
- action (text) — "venue.suspend", "plan.change", "feature.toggle"
- target_type (text)
- target_id (uuid)
- metadata (jsonb)
- created_at
> إلزامي: كل تعديل من الإدارة يُسجل هنا.

### celebria_payments
- id (uuid, PK)
- subscription_id (uuid, FK)
- venue_id (uuid, FK)
- amount (numeric)
- currency (text)
- status (enum: pending | paid | failed | refunded)
- gateway (text) — "paytabs" | "myfatoorah" | "manual"
- gateway_ref (text)
- paid_at (timestamptz, nullable)
- created_at

## قواعد العزل
- لا يمكن لأي مستخدم بدور venue_owner/groom/scanner قراءة جداول celebria_admins أو celebria_plans أو celebria_subscriptions أو celebria_venue_features أو celebria_admin_audit_log.
- RLS: policy "admin_only" باستخدام دالة is_admin() تتحقق من وجود صف في celebria_admins لـ auth.uid().
- venue_owner يستطيع فقط **قراءة** خطته الحالية وحالة اشتراكه (subscription of his venue_id) — لا تعديل.
## مكان سياسات RLS
كل سياسات RLS تُكتب في `supabase/migrations/*.sql` وليس في كود TypeScript.
- 0002_rls_core.sql: عزل الصالات/الحجوزات/الضيوف.
- 0004_rls_admin.sql: عزل منصة الإدارة.
كل migration جديد يعدل RLS يجب أن ينشأ عبر `supabase migration new <name>`.