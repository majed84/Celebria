create extension if not exists pgcrypto with schema extensions;

create table public.celebria_venues (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location_lat double precision,
  location_lng double precision,
  timezone text not null default 'Asia/Riyadh',
  max_capacity integer not null check (max_capacity between 1 and 10000),
  owner_id uuid not null unique references auth.users(id) on delete restrict,
  subscription_status text not null default 'trial'
    check (subscription_status in ('trial', 'active', 'past_due', 'cancelled', 'expired')),
  status text not null default 'active' check (status in ('active', 'suspended', 'archived')),
  created_at timestamptz not null default now(),
  check (location_lat is null or location_lat between -90 and 90),
  check (location_lng is null or location_lng between -180 and 180)
);

create table public.celebria_venue_members (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.celebria_venues(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('venue_owner', 'scanner')),
  created_at timestamptz not null default now(),
  unique (venue_id, user_id)
);

create table public.celebria_bookings (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.celebria_venues(id) on delete restrict,
  groom_id uuid references auth.users(id) on delete set null,
  event_date date not null,
  start_time time not null,
  end_time time not null,
  status text not null default 'available' check (status in ('available', 'booked', 'cancelled')),
  invitation_message text check (invitation_message is null or length(invitation_message) <= 1000),
  invitation_design text not null default 'classic' check (invitation_design in ('classic', 'floral', 'modern')),
  created_at timestamptz not null default now(),
  check (end_time > start_time),
  unique (venue_id, event_date, start_time)
);

create table public.celebria_grooms (
  id uuid primary key references auth.users(id) on delete cascade,
  phone text not null unique,
  venue_id uuid not null references public.celebria_venues(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table public.celebria_guests (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.celebria_bookings(id) on delete cascade,
  groom_id uuid not null references public.celebria_grooms(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 120),
  phone text check (phone is null or length(phone) <= 20),
  qr_login_token uuid not null unique default gen_random_uuid(),
  qr_info_token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table public.celebria_login_logs (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null unique references public.celebria_guests(id) on delete restrict,
  scanned_at timestamptz not null default now(),
  scanner_id uuid references auth.users(id) on delete set null,
  success boolean not null default true
);

create table public.celebria_gifts (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.celebria_bookings(id) on delete cascade,
  guest_id uuid references public.celebria_guests(id) on delete set null,
  amount numeric(12, 2) not null check (amount > 0),
  payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid', 'failed', 'refunded')),
  gateway text not null default 'manual',
  gateway_ref text,
  message text,
  created_at timestamptz not null default now()
);

create table public.celebria_congratulations (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.celebria_bookings(id) on delete cascade,
  guest_id uuid references public.celebria_guests(id) on delete set null,
  text text not null check (length(text) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table public.celebria_admins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null,
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.celebria_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  price_monthly numeric(12, 2) not null default 0 check (price_monthly >= 0),
  price_yearly numeric(12, 2) not null default 0 check (price_yearly >= 0),
  max_guests_per_booking integer not null default 100 check (max_guests_per_booking > 0),
  features jsonb not null default '{}'::jsonb check (jsonb_typeof(features) = 'object'),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.celebria_subscriptions (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.celebria_venues(id) on delete restrict,
  plan_id uuid not null references public.celebria_plans(id) on delete restrict,
  status text not null default 'trial'
    check (status in ('trial', 'active', 'past_due', 'cancelled', 'expired')),
  current_period_start date not null default current_date,
  current_period_end date not null,
  trial_ends_at date,
  cancelled_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
create index celebria_subscriptions_venue_idx
  on public.celebria_subscriptions(venue_id, created_at desc);
create index celebria_subscriptions_renewal_idx
  on public.celebria_subscriptions(status, current_period_end);

create table public.celebria_venue_features (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.celebria_venues(id) on delete cascade,
  feature_key text not null check (feature_key in (
    'gifts', 'sms', 'reports_export', 'qr_branding', 'guest_management', 'realtime_calendar'
  )),
  enabled boolean not null,
  override_reason text,
  created_by uuid references public.celebria_admins(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (venue_id, feature_key)
);

create table public.celebria_admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.celebria_admins(id) on delete restrict,
  action text not null,
  target_type text not null,
  target_id uuid not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.celebria_payments (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.celebria_subscriptions(id) on delete restrict,
  venue_id uuid not null references public.celebria_venues(id) on delete restrict,
  amount numeric(12, 2) not null check (amount >= 0),
  currency text not null default 'SAR',
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'failed', 'refunded')),
  gateway text not null default 'manual',
  gateway_ref text,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.celebria_admins a where a.user_id = auth.uid()
  );
$$;

create or replace function public.get_my_venue_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select v.id from public.celebria_venues v where v.owner_id = auth.uid() limit 1),
    (select g.venue_id from public.celebria_grooms g where g.id = auth.uid() limit 1),
    (select m.venue_id from public.celebria_venue_members m
      where m.user_id = auth.uid() and m.role = 'scanner' limit 1)
  );
$$;

create or replace function public.get_my_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when public.is_admin() then 'super_admin'
    when exists (select 1 from public.celebria_venues v where v.owner_id = auth.uid()) then 'venue_owner'
    when exists (select 1 from public.celebria_grooms g where g.id = auth.uid()) then 'groom'
    when exists (select 1 from public.celebria_venue_members m
      where m.user_id = auth.uid() and m.role = 'scanner') then 'scanner'
    else null
  end;
$$;

create or replace function public.celebria_protect_venue_control_fields()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from pg_timezone_names t where t.name = new.timezone) then
    raise exception 'المنطقة الزمنية غير صالحة';
  end if;
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.owner_id <> auth.uid() then
      raise exception 'لا يمكن إنشاء صالة لمستخدم آخر';
    end if;
    new.status := 'active';
    new.subscription_status := 'trial';
  else
    if new.owner_id is distinct from old.owner_id
      or new.status is distinct from old.status
      or new.subscription_status is distinct from old.subscription_status then
      raise exception 'لا يمكن تعديل حالة الصالة أو مالكها مباشرة';
    end if;
  end if;
  return new;
end;
$$;
create trigger celebria_venues_protect_controls
before insert or update on public.celebria_venues
for each row execute function public.celebria_protect_venue_control_fields();

create or replace function public.prevent_audit_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'سجل التدقيق غير قابل للتعديل أو الحذف';
end;
$$;

create or replace function public.audit_admin_mutation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin_id uuid;
  v_target_id uuid;
  v_new jsonb;
  v_old jsonb;
begin
  if not public.is_admin() then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  select a.id into v_admin_id from public.celebria_admins a where a.user_id = auth.uid();
  if tg_op = 'DELETE' then
    v_target_id := old.id;
    v_old := to_jsonb(old);
  elsif tg_op = 'INSERT' then
    v_target_id := new.id;
    v_new := to_jsonb(new);
  else
    v_target_id := new.id;
    v_new := to_jsonb(new);
    v_old := to_jsonb(old);
  end if;
  insert into public.celebria_admin_audit_log(admin_id, action, target_type, target_id, metadata)
  values (
    v_admin_id,
    lower(tg_op) || '.' || tg_table_name,
    replace(tg_table_name, 'celebria_', ''),
    v_target_id,
    jsonb_build_object('before', v_old, 'after', v_new)
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create or replace function public.prevent_soft_delete_violations()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_table_name in ('celebria_venues', 'celebria_subscriptions') then
    raise exception 'الحذف النهائي غير مسموح؛ استخدم الأرشفة أو الإلغاء';
  end if;
  if tg_table_name = 'celebria_plans' and exists (
    select 1 from public.celebria_subscriptions s
    where s.plan_id = old.id and s.status in ('trial', 'active') and s.archived_at is null
  ) then
    raise exception 'لا يمكن حذف خطة مرتبطة باشتراك نشط';
  end if;
  return old;
end;
$$;

create trigger celebria_audit_immutable
before update or delete on public.celebria_admin_audit_log
for each row execute function public.prevent_audit_mutation();

create trigger celebria_venues_admin_audit
after insert or update on public.celebria_venues
for each row execute function public.audit_admin_mutation();
create trigger celebria_plans_admin_audit
after insert or update or delete on public.celebria_plans
for each row execute function public.audit_admin_mutation();
create trigger celebria_subscriptions_admin_audit
after insert or update on public.celebria_subscriptions
for each row execute function public.audit_admin_mutation();
create trigger celebria_venue_features_admin_audit
after insert or update on public.celebria_venue_features
for each row execute function public.audit_admin_mutation();
create trigger celebria_payments_admin_audit
after insert or update on public.celebria_payments
for each row execute function public.audit_admin_mutation();
create trigger celebria_venues_no_delete
before delete on public.celebria_venues
for each row execute function public.prevent_soft_delete_violations();

create or replace function public.celebria_enforce_booking_features()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if public.get_my_role() = 'venue_owner' then
    if not public.celebria_is_feature_enabled(new.venue_id, 'realtime_calendar') then
      raise exception 'ميزة إدارة المواعيد غير متاحة في الاشتراك الحالي';
    end if;
  elsif public.get_my_role() = 'groom' then
    if new.venue_id is distinct from old.venue_id
      or new.groom_id is distinct from old.groom_id
      or new.status is distinct from old.status
      or new.event_date is distinct from old.event_date
      or new.start_time is distinct from old.start_time
      or new.end_time is distinct from old.end_time then
      raise exception 'لا يمكن تعديل بيانات الحجز الأساسية';
    end if;
    if not public.celebria_is_feature_enabled(new.venue_id, 'qr_branding')
      and new.invitation_design <> 'classic' then
      raise exception 'ميزة تخصيص الدعوة غير متاحة في الاشتراك الحالي';
    end if;
  end if;
  return new;
end;
$$;
create trigger celebria_bookings_feature_guard
before insert or update on public.celebria_bookings
for each row execute function public.celebria_enforce_booking_features();
create trigger celebria_subscriptions_no_delete
before delete on public.celebria_subscriptions
for each row execute function public.prevent_soft_delete_violations();
create trigger celebria_plans_active_delete_guard
before delete on public.celebria_plans
for each row execute function public.prevent_soft_delete_violations();

create or replace function public.celebria_create_trial_subscription()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_plan_id uuid;
begin
  select p.id into v_plan_id from public.celebria_plans p
  where p.name = 'Basic' and p.is_active
  limit 1;
  if v_plan_id is not null then
    insert into public.celebria_subscriptions(
      venue_id, plan_id, status, current_period_start, current_period_end, trial_ends_at
    )
    values (new.id, v_plan_id, 'trial', current_date, current_date + 14, current_date + 14);
  end if;
  return new;
end;
$$;
create trigger celebria_venue_trial_subscription
after insert on public.celebria_venues
for each row execute function public.celebria_create_trial_subscription();

create or replace function public.celebria_sync_venue_subscription_status()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
begin
  select s.status into v_status
  from public.celebria_subscriptions s
  where s.venue_id = new.venue_id and s.archived_at is null
  order by case s.status
    when 'active' then 0
    when 'trial' then 1
    when 'past_due' then 2
    when 'cancelled' then 3
    else 4
  end, s.created_at desc
  limit 1;
  update public.celebria_venues
  set subscription_status = coalesce(v_status, 'expired')
  where id = new.venue_id;
  return new;
end;
$$;
create trigger celebria_subscription_sync_venue
after insert or update on public.celebria_subscriptions
for each row execute function public.celebria_sync_venue_subscription_status();

create or replace function public.celebria_enforce_guest_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking public.celebria_bookings%rowtype;
  v_limit integer;
  v_count integer;
begin
  select b.* into v_booking from public.celebria_bookings b
  where b.id = new.booking_id for update;
  if not found or v_booking.groom_id is distinct from new.groom_id then
    raise exception 'الحجز غير مرتبط بحساب العريس';
  end if;
  select p.max_guests_per_booking into v_limit
  from public.celebria_subscriptions s
  join public.celebria_plans p on p.id = s.plan_id
  join public.celebria_venues v on v.id = s.venue_id
  where s.venue_id = v_booking.venue_id and s.archived_at is null
    and s.status in ('trial', 'active')
  order by s.created_at desc limit 1;
  select least(v_limit, v.max_capacity) into v_limit
  from public.celebria_venues v where v.id = v_booking.venue_id;
  if v_limit is null then
    raise exception 'لا يوجد اشتراك نشط يسمح بإضافة المعازيم';
  end if;
  select count(*) into v_count from public.celebria_guests g
  where g.booking_id = new.booking_id;
  if v_count >= v_limit then
    raise exception 'تم الوصول إلى الحد الأقصى للمعازيم في الخطة';
  end if;
  return new;
end;
$$;
create trigger celebria_guest_limit
before insert on public.celebria_guests
for each row execute function public.celebria_enforce_guest_limit();

create or replace function public.celebria_enforce_guest_management_feature()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking_id uuid;
  v_venue_id uuid;
begin
  if auth.uid() is null or public.is_admin() then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  v_booking_id := case when tg_op = 'DELETE' then old.booking_id else new.booking_id end;
  select b.venue_id into v_venue_id from public.celebria_bookings b
  where b.id = v_booking_id;
  if public.get_my_role() <> 'groom'
    or not public.celebria_is_feature_enabled(v_venue_id, 'guest_management') then
    raise exception 'ميزة إدارة المعازيم غير متاحة في الاشتراك الحالي';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger celebria_guests_feature_guard
before insert or update or delete on public.celebria_guests
for each row execute function public.celebria_enforce_guest_management_feature();

alter table public.celebria_venues enable row level security;
alter table public.celebria_venue_members enable row level security;
alter table public.celebria_bookings enable row level security;
alter table public.celebria_grooms enable row level security;
alter table public.celebria_guests enable row level security;
alter table public.celebria_login_logs enable row level security;
alter table public.celebria_gifts enable row level security;
alter table public.celebria_congratulations enable row level security;
alter table public.celebria_admins enable row level security;
alter table public.celebria_plans enable row level security;
alter table public.celebria_subscriptions enable row level security;
alter table public.celebria_venue_features enable row level security;
alter table public.celebria_admin_audit_log enable row level security;
alter table public.celebria_payments enable row level security;

create policy "venue members read own venue"
  on public.celebria_venues for select to authenticated
  using (public.is_admin() or (
    public.get_my_role() = 'venue_owner' and id = public.get_my_venue_id()
  ));
create policy "owners create own venue"
  on public.celebria_venues for insert to authenticated
  with check (owner_id = auth.uid());
create policy "owners update own venue"
  on public.celebria_venues for update to authenticated
  using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());

create policy "members read venue membership"
  on public.celebria_venue_members for select to authenticated
  using (public.is_admin() or (
    public.get_my_role() = 'venue_owner' and venue_id = public.get_my_venue_id()
  ));
create policy "admins manage venue membership"
  on public.celebria_venue_members for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "venue booking access"
  on public.celebria_bookings for select to authenticated
  using (
    public.is_admin()
    or (public.get_my_role() = 'venue_owner' and venue_id = public.get_my_venue_id())
    or groom_id = auth.uid()
  );
create policy "venue owners manage bookings"
  on public.celebria_bookings for all to authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.celebria_venues v
      where v.id = celebria_bookings.venue_id and v.owner_id = auth.uid()
    )
  )
  with check (
    public.is_admin() or exists (
      select 1 from public.celebria_venues v
      where v.id = celebria_bookings.venue_id and v.owner_id = auth.uid()
    )
  );
create policy "grooms update own invitation"
  on public.celebria_bookings for update to authenticated
  using (groom_id = auth.uid())
  with check (groom_id = auth.uid());

create policy "grooms read own profile"
  on public.celebria_grooms for select to authenticated
  using (
    id = auth.uid()
    or (public.get_my_role() = 'venue_owner' and venue_id = public.get_my_venue_id())
    or public.is_admin()
  );
create policy "venue owners read groom links"
  on public.celebria_grooms for select to authenticated
  using (venue_id = public.get_my_venue_id() and public.get_my_role() = 'venue_owner');

create policy "guests visible to groom and venue"
  on public.celebria_guests for select to authenticated
  using (
    groom_id = auth.uid()
    or public.is_admin()
    or (public.get_my_role() = 'venue_owner' and exists (
      select 1 from public.celebria_bookings b
      where b.id = celebria_guests.booking_id and b.venue_id = public.get_my_venue_id()
    ))
  );
create policy "grooms insert own guests"
  on public.celebria_guests for insert to authenticated
  with check (
    groom_id = auth.uid() and exists (
      select 1 from public.celebria_bookings b
      where b.id = booking_id and b.groom_id = auth.uid()
    )
  );
create policy "grooms update own guests"
  on public.celebria_guests for update to authenticated
  using (groom_id = auth.uid() or public.is_admin())
  with check (
    (groom_id = auth.uid() and exists (
      select 1 from public.celebria_bookings b
      where b.id = booking_id and b.groom_id = auth.uid()
    )) or public.is_admin()
  );
create policy "grooms delete own guests"
  on public.celebria_guests for delete to authenticated
  using (groom_id = auth.uid() or public.is_admin());

create policy "scanner read check-in result"
  on public.celebria_login_logs for select to authenticated
  using (
    public.is_admin()
    or (public.get_my_role() = 'venue_owner' and exists (
      select 1 from public.celebria_guests g
      join public.celebria_bookings b on b.id = g.booking_id
      where g.id = guest_id and b.venue_id = public.get_my_venue_id()
    ))
  );
create policy "grooms read own attendance"
  on public.celebria_login_logs for select to authenticated
  using (
    exists (select 1 from public.celebria_guests g where g.id = guest_id and g.groom_id = auth.uid())
    or public.is_admin()
  );

create policy "authorized gift reports"
  on public.celebria_gifts for select to authenticated
  using (
    public.is_admin()
    or (public.get_my_role() = 'venue_owner' and exists (
      select 1 from public.celebria_bookings b
      where b.id = booking_id and b.venue_id = public.get_my_venue_id()
    ))
    or exists (
      select 1 from public.celebria_bookings b
      where b.id = booking_id and b.groom_id = auth.uid()
    )
  );
create policy "grooms read congratulations"
  on public.celebria_congratulations for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.celebria_bookings b
      where b.id = booking_id and (
        b.groom_id = auth.uid()
        or (public.get_my_role() = 'venue_owner' and b.venue_id = public.get_my_venue_id())
      )
    )
  );

create policy "admins read admin identities"
  on public.celebria_admins for select to authenticated using (public.is_admin());
create policy "admins read plans and owners read subscribed plan"
  on public.celebria_plans for select to authenticated
  using (
    public.is_admin()
    or (public.get_my_role() = 'venue_owner' and exists (
      select 1 from public.celebria_subscriptions s
      where s.plan_id = id and s.venue_id = public.get_my_venue_id() and s.archived_at is null
    ))
  );
create policy "admins manage plans"
  on public.celebria_plans for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "admins and owners read subscriptions"
  on public.celebria_subscriptions for select to authenticated
  using (
    public.is_admin()
    or (public.get_my_role() = 'venue_owner' and venue_id = public.get_my_venue_id())
  );
create policy "admins manage subscriptions"
  on public.celebria_subscriptions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "admins and owners read venue feature overrides"
  on public.celebria_venue_features for select to authenticated
  using (
    public.is_admin()
    or (public.get_my_role() = 'venue_owner' and venue_id = public.get_my_venue_id())
  );
create policy "admins manage venue feature overrides"
  on public.celebria_venue_features for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "admins read audit log"
  on public.celebria_admin_audit_log for select to authenticated using (public.is_admin());
create policy "admins append audit log"
  on public.celebria_admin_audit_log for insert to authenticated with check (
    public.is_admin() and admin_id = (
      select a.id from public.celebria_admins a where a.user_id = auth.uid()
    )
  );

create policy "admins and owners read payments"
  on public.celebria_payments for select to authenticated
  using (
    public.is_admin()
    or (public.get_my_role() = 'venue_owner' and venue_id = public.get_my_venue_id())
  );

create or replace function public.celebria_is_feature_enabled(
  p_venue_id uuid,
  p_feature_key text
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_result boolean;
begin
  if p_feature_key not in ('gifts', 'sms', 'reports_export', 'qr_branding', 'guest_management', 'realtime_calendar') then
    raise exception 'ميزة غير معروفة';
  end if;
  if not public.is_admin() and (
    public.get_my_role() not in ('venue_owner', 'groom')
    or public.get_my_venue_id() is distinct from p_venue_id
  ) then
    raise exception 'غير مصرح بالوصول إلى مزايا هذه الصالة';
  end if;
  select case
    when v.status = 'active'
      and s.status in ('trial', 'active')
      and s.current_period_end >= (now() at time zone v.timezone)::date
      then coalesce(f.enabled, (p.features ->> p_feature_key)::boolean, false)
    else false
  end into v_result
  from public.celebria_venues v
  left join lateral (
    select sub.plan_id, sub.status, sub.current_period_end
    from public.celebria_subscriptions sub
    where sub.venue_id = v.id and sub.archived_at is null
    order by sub.created_at desc limit 1
  ) s on true
  left join public.celebria_plans p on p.id = s.plan_id
  left join public.celebria_venue_features f
    on f.venue_id = v.id and f.feature_key = p_feature_key
  where v.id = p_venue_id;
  return coalesce(v_result, false);
end;
$$;
grant execute on function public.celebria_is_feature_enabled(uuid, text) to authenticated;

drop policy "guests visible to groom and venue" on public.celebria_guests;
create policy "feature-gated groom guest access"
  on public.celebria_guests for select to authenticated
  using (
    public.is_admin()
    or (public.get_my_role() = 'venue_owner' and exists (
      select 1 from public.celebria_bookings b
      where b.id = celebria_guests.booking_id and b.venue_id = public.get_my_venue_id()
    ))
    or (groom_id = auth.uid() and exists (
      select 1 from public.celebria_bookings b
      where b.id = celebria_guests.booking_id
        and public.celebria_is_feature_enabled(b.venue_id, 'guest_management')
    ))
  );
drop policy "authorized gift reports" on public.celebria_gifts;
create policy "feature-gated gift reports"
  on public.celebria_gifts for select to authenticated
  using (
    public.is_admin()
    or (public.get_my_role() = 'venue_owner' and exists (
      select 1 from public.celebria_bookings b
      where b.id = celebria_gifts.booking_id and b.venue_id = public.get_my_venue_id()
    ))
    or (public.get_my_role() = 'groom' and exists (
      select 1 from public.celebria_bookings b
      where b.id = celebria_gifts.booking_id
        and b.groom_id = auth.uid()
        and public.celebria_is_feature_enabled(b.venue_id, 'gifts')
    ))
  );
create policy "admins manage payments"
  on public.celebria_payments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

alter table public.celebria_bookings replica identity full;
alter publication supabase_realtime add table public.celebria_bookings;

create or replace function public.celebria_guest_invitation(p_info_token uuid)
returns table (
  guest_name text,
  groom_name text,
  venue_name text,
  event_date date,
  start_time time,
  end_time time,
  invitation_message text,
  invitation_design text,
  location_lat double precision,
  location_lng double precision,
  gifts_enabled boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select g.name, u.raw_user_meta_data ->> 'full_name', v.name, b.event_date,
    b.start_time, b.end_time, b.invitation_message, b.invitation_design,
    v.location_lat, v.location_lng,
    coalesce(
      case when v.status = 'active'
        and subscription.status in ('trial', 'active')
        and subscription.current_period_end >= (now() at time zone v.timezone)::date
        then coalesce(override.enabled, (p.features ->> 'gifts')::boolean, false)
        else false end,
      false
    )
  from public.celebria_guests g
  join public.celebria_bookings b on b.id = g.booking_id
  join public.celebria_venues v on v.id = b.venue_id
  left join auth.users u on u.id = g.groom_id
  left join lateral (
    select s.plan_id, s.status, s.current_period_end
    from public.celebria_subscriptions s
    where s.venue_id = v.id and s.archived_at is null
    order by s.created_at desc limit 1
  ) subscription on true
  left join public.celebria_plans p on p.id = subscription.plan_id
  left join public.celebria_venue_features override
    on override.venue_id = v.id and override.feature_key = 'gifts'
  where g.qr_info_token = p_info_token and b.status = 'booked';
$$;
grant execute on function public.celebria_guest_invitation(uuid) to anon, authenticated;

create or replace function public.celebria_get_groom_venue_name(p_venue_id uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select v.name
  from public.celebria_venues v
  where v.id = p_venue_id
    and public.get_my_role() = 'groom'
    and public.get_my_venue_id() = p_venue_id;
$$;
grant execute on function public.celebria_get_groom_venue_name(uuid) to authenticated;

create or replace function public.celebria_redeem_login_qr(p_login_token uuid)
returns table (result text, guest_name text, scanned_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_guest public.celebria_guests%rowtype;
  v_booking public.celebria_bookings%rowtype;
  v_timezone text;
  v_venue_status text;
  v_scanned_at timestamptz := now();
begin
  select g.* into v_guest
  from public.celebria_guests g
  where g.qr_login_token = p_login_token
  for update;
  if not found then
    return query select 'unknown'::text, null::text, null::timestamptz;
    return;
  end if;

  select b.* into v_booking from public.celebria_bookings b where b.id = v_guest.booking_id;
  if public.get_my_role() <> 'scanner'
    or public.get_my_venue_id() is distinct from v_booking.venue_id then
    raise exception 'غير مصرح بمسح هذا الرمز';
  end if;
  select v.timezone, v.status into v_timezone, v_venue_status
  from public.celebria_venues v where v.id = v_booking.venue_id;
  if v_venue_status <> 'active' then
    return query select 'expired'::text, null::text, null::timestamptz;
    return;
  end if;
  if not exists (
    select 1 from public.celebria_login_logs l where l.guest_id = v_guest.id and l.success
  ) and v_booking.event_date = (v_scanned_at at time zone v_timezone)::date
    and (v_scanned_at at time zone v_timezone)::time >= v_booking.start_time
    and (v_scanned_at at time zone v_timezone)::time <= v_booking.end_time then
    insert into public.celebria_login_logs(guest_id, scanner_id, success)
    values (v_guest.id, auth.uid(), true);
    return query select 'accepted'::text, v_guest.name, v_scanned_at;
    return;
  end if;

  return query select
    case when v_booking.event_date <> (v_scanned_at at time zone v_timezone)::date
      or (v_scanned_at at time zone v_timezone)::time < v_booking.start_time
      or (v_scanned_at at time zone v_timezone)::time > v_booking.end_time
      then 'expired' else 'used' end,
    null::text, null::timestamptz;
end;
$$;
grant execute on function public.celebria_redeem_login_qr(uuid) to authenticated;

create or replace function public.celebria_submit_congratulation(
  p_info_token uuid,
  p_text text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking_id uuid;
  v_guest_id uuid;
  v_congratulation_id uuid;
begin
  if length(trim(p_text)) not between 1 and 2000 then
    raise exception 'يجب أن تكون التهنئة بين حرف واحد و2000 حرف';
  end if;
  select g.booking_id, g.id into v_booking_id, v_guest_id
  from public.celebria_guests g
  join public.celebria_bookings b on b.id = g.booking_id
  where g.qr_info_token = p_info_token and b.status = 'booked';
  if v_booking_id is null then
    raise exception 'رابط الدعوة غير صالح';
  end if;
  insert into public.celebria_congratulations(booking_id, guest_id, text)
  values (v_booking_id, v_guest_id, trim(p_text))
  returning id into v_congratulation_id;
  return v_congratulation_id;
end;
$$;
grant execute on function public.celebria_submit_congratulation(uuid, text) to anon, authenticated;

create or replace function public.celebria_create_gift(
  p_info_token uuid,
  p_amount numeric,
  p_message text default null
)
returns table (gift_id uuid, booking_id uuid)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_guest public.celebria_guests%rowtype;
  v_booking public.celebria_bookings%rowtype;
  v_gift_id uuid;
begin
  if p_amount < 1 or p_amount > 100000 then
    raise exception 'قيمة الهدية يجب أن تكون بين 1 و100000';
  end if;
  select g.* into v_guest from public.celebria_guests g
  where g.qr_info_token = p_info_token;
  if not found then
    raise exception 'رابط الدعوة غير صالح';
  end if;
  select b.* into v_booking from public.celebria_bookings b
  where b.id = v_guest.booking_id and b.status = 'booked';
  if not found or not exists (
    select 1
    from public.celebria_venues v
    join lateral (
      select s.plan_id, s.status, s.current_period_end
      from public.celebria_subscriptions s
      where s.venue_id = v.id and s.archived_at is null
      order by s.created_at desc limit 1
    ) subscription on true
    join public.celebria_plans p on p.id = subscription.plan_id
    left join public.celebria_venue_features f
      on f.venue_id = v.id and f.feature_key = 'gifts'
    where v.id = v_booking.venue_id and v.status = 'active'
      and subscription.status in ('trial', 'active')
      and subscription.current_period_end >= (now() at time zone v.timezone)::date
      and coalesce(f.enabled, (p.features ->> 'gifts')::boolean, false)
  ) then
    raise exception 'ميزة استقبال الهدايا غير متاحة';
  end if;
  insert into public.celebria_gifts(booking_id, guest_id, amount, message, gateway)
  values (v_booking.id, v_guest.id, p_amount, nullif(trim(p_message), ''), 'myfatoorah')
  returning id into v_gift_id;
  return query select v_gift_id, v_booking.id;
end;
$$;
grant execute on function public.celebria_create_gift(uuid, numeric, text) to anon, authenticated;
