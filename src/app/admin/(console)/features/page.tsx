import { AdminActionForm } from "@/components/admin/action-form";
import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { FEATURE_KEYS } from "@/lib/features";
import { isFeatureEnabled, normalizeFeatureMap, type FeatureOverrides } from "@/lib/features/resolve";

type OverrideRow = { venue_id: string; feature_key: string; enabled: boolean };
type SubscriptionRow = { venue_id: string; plan_id: string; status: string };

const featureLabels: Record<(typeof FEATURE_KEYS)[number], string> = {
  gifts: "الهدايا والنقوط",
  sms: "الرسائل النصية",
  reports_export: "تصدير التقارير",
  qr_branding: "تخصيص رمز الدعوة",
  guest_management: "إدارة المعازيم",
  realtime_calendar: "التقويم المباشر",
};

export default async function AdminFeaturesPage() {
  const { supabase } = await requireAdmin();
  const [{ data: plansRaw, error: plansError }, { data: subscriptionsRaw, error: subscriptionsError }, { data: overridesRaw, error: overridesError }, { data: venuesRaw, error: venuesError }] =
    await Promise.all([
      supabase.from("celebria_plans").select("id, name, features, is_active").order("name"),
      supabase.from("celebria_subscriptions").select("venue_id, plan_id, status").is("archived_at", null).in("status", ["trial", "active"]),
      supabase.from("celebria_venue_features").select("venue_id, feature_key, enabled"),
      supabase.from("celebria_venues").select("id, name").neq("status", "archived"),
    ]);
  if (plansError || subscriptionsError || overridesError || venuesError) {
    throw new Error(`تعذر تحميل كتالوج المزايا: ${plansError?.message ?? subscriptionsError?.message ?? overridesError?.message ?? venuesError?.message}`);
  }
  const plans = plansRaw ?? [];
  const subscriptions = (subscriptionsRaw ?? []) as SubscriptionRow[];
  const overrides = (overridesRaw ?? []) as OverrideRow[];
  const venueNames = new Map((venuesRaw ?? []).map((venue) => [venue.id, venue.name]));
  const planById = new Map(plans.map((plan) => [plan.id, normalizeFeatureMap(plan.features)]));

  return (
    <div>
      <h1 className="text-3xl font-bold">كتالوج المزايا</h1>
      <p className="mt-1 text-stone-600">تُطبّق ميزة الخطة على صالاتها تلقائيًا، ويعلوها أي تجاوز فردي للصالة.</p>
      <div className="mt-5 space-y-4">
        {FEATURE_KEYS.map((key) => {
          const enabledVenueIds = new Set<string>();
          for (const subscription of subscriptions) {
            const venueOverride = overrides.find((item) => item.venue_id === subscription.venue_id && item.feature_key === key);
            const featureOverrides: FeatureOverrides = { [key]: venueOverride?.enabled ?? null };
            if (isFeatureEnabled(key, planById.get(subscription.plan_id) ?? {}, featureOverrides)) {
              enabledVenueIds.add(subscription.venue_id);
            }
          }
          return <Card key={key}>
            <div className="flex flex-wrap justify-between gap-2"><h2 className="font-bold">{featureLabels[key]}</h2><span className="text-sm text-stone-600">مفعّلة لدى {enabledVenueIds.size} صالة</span></div>
            <p className="mt-2 text-sm text-stone-600">الصالات التي تستخدمها: {[...enabledVenueIds].map((id) => venueNames.get(id) ?? "صالة غير معروفة").join("، ") || "لا توجد صالات حاليًا."}</p>
            <p className="mt-1 text-xs text-stone-500">مفتاح الميزة: {key}</p>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {plans.map((plan) => <div key={plan.id} className="rounded-xl border p-3"><p className="mb-2 text-sm font-semibold">{plan.name} · {normalizeFeatureMap(plan.features)[key] ? "مفعّلة افتراضيًا" : "معطّلة افتراضيًا"}{!plan.is_active ? " · خطة متوقفة" : ""}</p><AdminActionForm endpoint="/api/admin/features" fields={[{ name: "planId", label: "الخطة", type: "select", required: true, initialValue: plan.id, options: [{ value: plan.id, label: plan.name }] }, { name: "featureKey", label: "الميزة", type: "select", required: true, initialValue: key, options: [{ value: key, label: featureLabels[key] }] }, { name: "enabled", label: "الحالة", type: "select", required: true, initialValue: String(normalizeFeatureMap(plan.features)[key] ?? false), options: [{ value: "true", label: "تفعيل" }, { value: "false", label: "تعطيل" }] }]} submitLabel="تطبيق على الخطة" /></div>)}
            </div>
          </Card>;
        })}
      </div>
    </div>
  );
}
