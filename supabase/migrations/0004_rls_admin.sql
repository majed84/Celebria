-- ============================================================
-- Celebria — RLS Admin Platform
-- عزل منصة الإدارة عن باقي المستخدمين
-- ============================================================

-- 1. تفعيل RLS
alter table celebria_admins              enable row level security;
alter table celebria_plans               enable row level security;
alter table celebria_subscriptions       enable row level security;
alter table celebria_venue_features      enable row level security;
alter table celebria_admin_audit_log     enable row level security;
alter table celebria_payments            enable row level security;

-- 2. دالة مساعدة
create or replace function is_admin()
returns boolean
language sql stable security definer
as $$
  select exists(select 1 from celebria_admins where user_id = auth.uid());
$$;

-- 3. جدول الإدارة نفسه: لا يقرأه إلا الإدارة
create policy "admin_only" on celebria_admins
for all using (is_admin());

-- 4. الخطط: الإدارة تعدل، الجميع يقرأ النشطة فقط
create policy "admin_manage_plans" on celebria_plans
for all using (is_admin());

create policy "public_read_active_plans" on celebria_plans
for select using (is_active = true);

-- 5. الاشتراكات: الإدارة تعدل، صاحب الصالة يقرأ اشتراكه فقط
create policy "admin_manage_subs" on celebria_subscriptions
for all using (is_admin());

create policy "owner_read_own_sub" on celebria_subscriptions
for select using (venue_id = get_my_venue_id());

-- 6. تجاوزات المزايا
create policy "admin_manage_features" on celebria_venue_features
for all using (is_admin());

create policy "owner_read_own_features" on celebria_venue_features
for select using (venue_id = get_my_venue_id());

-- 7. سجل التدقيق: الإدارة فقط، وللقراءة/الإدخال دون حذف أو تعديل
create policy "admin_read_audit" on celebria_admin_audit_log
for select using (is_admin());

create policy "admin_insert_audit" on celebria_admin_audit_log
for insert with check (is_admin());
-- لا سياسة UPDATE أو DELETE → ممنوعان تمامًا

-- 8. المدفوعات
create policy "admin_manage_payments" on celebria_payments
for all using (is_admin());

create policy "owner_read_own_payments" on celebria_payments
for select using (venue_id = get_my_venue_id());