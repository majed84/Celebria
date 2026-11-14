import Link from "next/link";
import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/requireAdmin";

type VenuesPageProps = {
  searchParams: Promise<{ q?: string; status?: string; plan?: string; renewal?: string }>;
};

const stateLabels: Record<string, string> = {
  active: "مفعّلة",
  suspended: "معلّقة",
  archived: "مؤرشفة",
};
const subscriptionLabels: Record<string, string> = {
  trial: "تجريبي",
  active: "نشط",
  past_due: "متأخر السداد",
  cancelled: "ملغى",
  expired: "منتهٍ",
};

export default async function AdminVenuesPage({ searchParams }: VenuesPageProps) {
  const filters = await searchParams;
  const { supabase } = await requireAdmin();
  const [{ data: venues, error: venuesError }, { data: subscriptions, error: subscriptionsError }, { data: plans, error: plansError }] =
    await Promise.all([
      supabase.from("celebria_venues").select("id, name, status, subscription_status, created_at").neq("status", "archived").order("created_at", { ascending: false }).limit(500),
      supabase.from("celebria_subscriptions").select("venue_id, plan_id, status, current_period_end").is("archived_at", null).order("created_at", { ascending: false }).limit(1000),
      supabase.from("celebria_plans").select("id, name").order("name"),
    ]);
  if (venuesError || subscriptionsError || plansError) {
    throw new Error(`تعذر تحميل قائمة الصالات: ${venuesError?.message ?? subscriptionsError?.message ?? plansError?.message}`);
  }
  const planNames = new Map((plans ?? []).map((plan) => [plan.id, plan.name]));
  const subscriptionByVenue = new Map<string, (typeof subscriptions)[number]>();
  for (const subscription of subscriptions ?? []) {
    if (!subscriptionByVenue.has(subscription.venue_id)) subscriptionByVenue.set(subscription.venue_id, subscription);
  }
  const normalizedQuery = filters.q?.trim().toLocaleLowerCase("ar");
  const filtered = (venues ?? []).filter((venue) => {
    const sub = subscriptionByVenue.get(venue.id);
    return (!normalizedQuery || venue.name.toLocaleLowerCase("ar").includes(normalizedQuery))
      && (!filters.status || venue.status === filters.status)
      && (!filters.plan || sub?.plan_id === filters.plan)
      && (!filters.renewal || (sub?.current_period_end ?? "") <= filters.renewal);
  });

  return (
    <div>
      <h1 className="text-3xl font-bold">إدارة الصالات</h1>
      <Card className="mt-5">
        <form className="grid gap-3 md:grid-cols-4">
          <input name="q" defaultValue={filters.q} placeholder="ابحث باسم الصالة" className="rounded-lg border p-2" />
          <select name="status" defaultValue={filters.status ?? ""} className="rounded-lg border p-2"><option value="">كل الحالات</option><option value="active">مفعّلة</option><option value="suspended">معلّقة</option></select>
          <select name="plan" defaultValue={filters.plan ?? ""} className="rounded-lg border p-2"><option value="">كل الخطط</option>{(plans ?? []).map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select>
          <input name="renewal" type="date" defaultValue={filters.renewal} aria-label="تاريخ تجديد الاشتراك قبل" className="rounded-lg border p-2" />
          <button className="rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white md:col-span-4">تطبيق الفلاتر</button>
        </form>
      </Card>
      <div className="mt-5 overflow-x-auto rounded-2xl border bg-white">
        <table className="w-full min-w-[700px] text-right text-sm">
          <thead className="bg-stone-100"><tr><th className="p-3">الصالة</th><th className="p-3">الحالة</th><th className="p-3">الخطة</th><th className="p-3">الاشتراك</th><th className="p-3">تاريخ التجديد</th><th className="p-3">التفاصيل</th></tr></thead>
          <tbody>{filtered.map((venue) => {
            const sub = subscriptionByVenue.get(venue.id);
            return <tr key={venue.id} className="border-t"><td className="p-3 font-semibold">{venue.name}</td><td className="p-3">{stateLabels[venue.status] ?? "غير معروفة"}</td><td className="p-3">{sub ? planNames.get(sub.plan_id) ?? "غير معروفة" : "—"}</td><td className="p-3">{subscriptionLabels[sub?.status ?? venue.subscription_status] ?? "غير معروف"}</td><td className="p-3">{sub?.current_period_end ?? "—"}</td><td className="p-3"><Link href={`/admin/venues/${venue.id}`} className="text-brand-700 underline">عرض</Link></td></tr>;
          })}</tbody>
        </table>
        {!filtered.length ? <p className="p-8 text-center text-stone-500">لا توجد صالات تطابق عوامل التصفية.</p> : null}
      </div>
    </div>
  );
}
