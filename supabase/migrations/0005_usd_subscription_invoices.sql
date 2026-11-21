alter table public.celebria_payments
  add column target_plan_id uuid references public.celebria_plans(id) on delete restrict,
  add column billing_cycle text check (billing_cycle in ('monthly', 'yearly'));

alter table public.celebria_subscriptions
  add column billing_cycle text not null default 'monthly'
  check (billing_cycle in ('monthly', 'yearly'));

update public.celebria_payments
set currency = 'USD'
where currency <> 'USD';

alter table public.celebria_payments
  alter column currency set default 'USD',
  add constraint celebria_payments_usd_only check (currency = 'USD');

create unique index celebria_one_pending_plan_payment
  on public.celebria_payments(subscription_id)
  where status = 'pending' and target_plan_id is not null;

create or replace function public.celebria_apply_paid_subscription_plan()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.status = 'pending'
    and new.status = 'paid'
    and new.target_plan_id is not null then
    update public.celebria_subscriptions
    set plan_id = new.target_plan_id,
        billing_cycle = coalesce(new.billing_cycle, 'monthly'),
        status = 'active',
        trial_ends_at = null,
        cancelled_at = null,
        current_period_start = current_date,
        current_period_end = case coalesce(new.billing_cycle, 'monthly')
          when 'yearly' then (current_date + interval '1 year')::date
          else (current_date + interval '1 month')::date
        end
    where id = new.subscription_id
      and venue_id = new.venue_id
      and archived_at is null
      and status in ('trial', 'active', 'past_due');

    if not found then
      raise exception 'تعذر تطبيق الخطة: الاشتراك غير نشط أو غير موجود';
    end if;
  end if;
  return new;
end;
$$;

create trigger celebria_apply_paid_subscription_plan
after update of status on public.celebria_payments
for each row execute function public.celebria_apply_paid_subscription_plan();
