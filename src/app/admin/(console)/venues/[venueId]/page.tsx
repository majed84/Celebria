import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminActionForm } from "@/components/admin/action-form";
import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { FEATURE_KEYS } from "@/lib/features";
import { isFeatureEnabled, normalizeFeatureMap, type FeatureOverrides } from "@/lib/features/resolve";

type VenueDetailsProps = { params: Promise<{ venueId: string }> };
type OverrideRow = { feature_key: string; enabled: boolean; override_reason: string | null };

const featureLabels: Record<(typeof FEATURE_KEYS)[number], string> = {
  gifts: "الهدايا والنقوط",
  sms: "الرسائل النصية",
  reports_export: "تصدير التقارير",
  qr_branding: "تخصيص رمز الدعوة",
  guest_management: "إدارة المعازيم",
  realtime_calendar: "التقويم المباشر",
};
const venueStatusLabels: Record<string, string> = {
  active: "مفعّلة",
  suspended: "معلّقة",
  archived: "مؤرشفة",
};
const subscriptionStatusLabels: Record<string, string> = {
  trial: "تجريبي",
  active: "نشط",
  past_due: "متأخر السداد",
  cancelled: "ملغى",
  expired: "منتهٍ",
};

export default async function AdminVenueDetailsPage({ params }: VenueDetailsProps) {
  const { venueId } = await params;
  const { supabase } = await requireAdmin();
  const [{ data: venue, error: venueError }, { data: subscription, error: subscriptionError }, { data: plans, error: plansError }, { data: overridesRaw, error: overridesError }, { count: bookingCount, error: bookingError }] =
    await Promise.all([
      supabase.from("celebria_venues").select("id, name, status, location_lat, location_lng, max_capacity, owner_id, created_at").eq("id", venueId).maybeSingle(),
      supabase.from("celebria_subscriptions").select("id, plan_id, status, current_period_start, current_period_end, trial_ends_at").eq("venue_id", venueId).is("archived_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("celebria_plans").select("id, name, features, is_active").order("name"),
      supabase.from("celebria_venue_features").select("feature_key, enabled, override_reason").eq("venue_id", venueId),
      supabase.from("celebria_bookings").select("id", { count: "exact", head: true }).eq("venue_id", venueId),
    ]);
  if (venueError || subscriptionError || plansError || overridesError || bookingError) {
    throw new Error(`تعذر تحميل تفاصيل الصالة: ${venueError?.message ?? subscriptionError?.message ?? plansError?.message ?? overridesError?.message ?? bookingError?.message}`);
  }
  if (!venue) notFound();
  const overrides = (overridesRaw ?? []) as OverrideRow[];
  const overrideMap: FeatureOverrides = Object.fromEntries(
    overrides.map((override) => [override.feature_key, override.enabled]),
  );
  const currentPlan = (plans ?? []).find((plan) => plan.id === subscription?.plan_id);
  const planFeatures = normalizeFeatureMap(currentPlan?.features);
  const currentPlanName = currentPlan?.name ?? "";

  return (
    <div>
      <Link href="/admin/venues" className="text-sm text-brand-700 underline">العودة إلى الصالات</Link>
      <h1 className="mt-3 text-3xl font-bold">{venue.name}</h1>
      <section className="mt-5 grid gap-4 md:grid-cols-2">
        <Card><h2 className="font-bold">بيانات الصالة</h2><dl className="mt-3 space-y-2 text-sm"><div>الحالة: {venueStatusLabels[venue.status] ?? venue.status}</div><div>السعة: {venue.max_capacity} كرسيًا</div><div>الإحداثيات: {venue.location_lat ?? "—"}, {venue.location_lng ?? "—"}</div><div>تاريخ الإنشاء: {venue.created_at.slice(0, 10)}</div><div>عدد الحجوزات: {bookingCount ?? 0}</div></dl></Card>
        <Card><h2 className="font-bold">الاشتراك الحالي</h2>{subscription ? <dl className="mt-3 space-y-2 text-sm"><div>الحالة: {subscriptionStatusLabels[subscription.status] ?? subscription.status}</div><div>الخطة: {currentPlanName || "غير معروفة"}</div><div>بداية الفترة: {subscription.current_period_start}</div><div>نهاية الفترة: {subscription.current_period_end}</div></dl> : <p className="mt-3 text-sm text-stone-500">لا يوجد اشتراك مسجل.</p>}</Card>
      </section>
      <section className="mt-5 grid gap-4 md:grid-cols-3">
        <Card><h2 className="mb-3 font-bold">تغيير حالة الصالة</h2><div className="flex flex-wrap gap-2"><AdminActionForm endpoint={`/api/admin/venues/${venue.id}`} method="PATCH" fields={[]} staticValues={{ action: "suspend" }} submitLabel="تعليق الصالة" /><AdminActionForm endpoint={`/api/admin/venues/${venue.id}`} method="PATCH" fields={[]} staticValues={{ action: "reactivate" }} submitLabel="تفعيل الصالة" /></div></Card>
        <Card className="md:col-span-2"><h2 className="mb-3 font-bold">تغيير الخطة</h2><AdminActionForm endpoint={`/api/admin/venues/${venue.id}`} method="PATCH" staticValues={{ action: "change_plan" }} fields={[{ name: "planId", label: "الخطة", type: "select", required: true, initialValue: currentPlan?.id ?? "", options: (plans ?? []).filter((plan) => plan.is_active).map((plan) => ({ value: plan.id, label: plan.name })) }]} submitLabel="حفظ الخطة" /></Card>
      </section>
      <Card className="mt-5">
        <h2 className="font-bold">مزايا الصالة الفعلية</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {FEATURE_KEYS.map((key) => {
            const enabled = isFeatureEnabled(key, planFeatures, overrideMap);
            const override = overrides.find((item) => item.feature_key === key);
            return <div key={key} className="rounded-xl border p-4"><div className="mb-3 flex justify-between gap-2"><span className="font-semibold">{featureLabels[key]}</span><span className={enabled ? "text-emerald-700" : "text-stone-500"}>{enabled ? "مفعّلة" : "معطّلة"}</span></div><AdminActionForm endpoint={`/api/admin/venues/${venue.id}/features`} fields={[{ name: "featureKey", label: "الميزة", type: "select", required: true, initialValue: key, options: [{ value: key, label: featureLabels[key] }] }, { name: "enabled", label: "الحالة", type: "select", required: true, initialValue: String(!enabled), options: [{ value: "true", label: "تفعيل" }, { value: "false", label: "تعطيل" }] }, { name: "reason", label: "سبب التجاوز", initialValue: override?.override_reason ?? "" }]} submitLabel="تطبيق التجاوز" /></div>;
          })}
        </div>
      </Card>
    </div>
  );
}
