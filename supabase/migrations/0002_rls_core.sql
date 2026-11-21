-- ============================================================
-- Celebria — RLS Core
-- العزل الأساسي لبيانات الصالات والحجوزات والضيوف
-- ============================================================

-- 1. تفعيل RLS على كل الجداول الحساسة
alter table celebria_venues      enable row level security;
alter table celebria_bookings    enable row level security;
alter table celebria_grooms      enable row level security;
alter table celebria_guests      enable row level security;
alter table celebria_login_logs  enable row level security;
alter table celebria_gifts       enable row level security;
alter table celebria_congratulations enable row level security;

-- 2. دوال مساعدة (Security Definer لتجاوز RLS الداخلي بأمان)
create or replace function get_my_venue_id()
returns uuid
language sql stable security definer
as $$
  select venue_id from celebria_profiles where user_id = auth.uid();
$$;

create or replace function get_my_role()
returns text
language sql stable security definer
as $$
  select role from celebria_profiles where user_id = auth.uid();
$$;

-- 3. سياسات جدول الصالات
create policy "owner_read_own_venue" on celebria_venues
for select using (owner_id = auth.uid());

create policy "owner_update_own_venue" on celebria_venues
for update using (owner_id = auth.uid());

-- 4. سياسات الحجوزات
create policy "owner_manage_own_bookings" on celebria_bookings
for all using (venue_id = get_my_venue_id());

create policy "groom_read_own_booking" on celebria_bookings
for select using (groom_id = auth.uid());

-- 5. سياسات الضيوف
create policy "groom_manage_own_guests" on celebria_guests
for all using (groom_id = auth.uid());

create policy "owner_read_venue_guests" on celebria_guests
for select using (
  exists (
    select 1 from celebria_bookings b
    where b.id = celebria_guests.booking_id
      and b.venue_id = get_my_venue_id()
  )
);

-- 6. سجل الدخول: القراءة فقط لصاحب الصالة والعريس
create policy "owner_read_venue_logs" on celebria_login_logs
for select using (
  exists (
    select 1 from celebria_guests g
    join celebria_bookings b on b.id = g.booking_id
    where g.id = celebria_login_logs.guest_id
      and b.venue_id = get_my_venue_id()
  )
);

-- 7. الموظف (Scanner) يستطيع فقط إدخال سجل جديد
create policy "scanner_insert_logs" on celebria_login_logs
for insert with check (get_my_role() = 'scanner');