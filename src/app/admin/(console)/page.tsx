import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { RevenueChart } from "@/components/admin/revenue-chart";

function monthStart(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1).toISOString().slice(0, 10);
}

export default async function AdminDashboardPage() {
  const { supabase } = await requireAdmin();
  const today = new Date().toISOString().slice(0, 10);
  const weekEnd = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const monthStartDate = monthStart(new Date());
  const chartRangeStart = new Date();
  chartRangeStart.setMonth(chartRangeStart.getMonth() - 5, 1);
  const chartRangeDate = monthStart(chartRangeStart);
  const [{ count: venueCount, error: venueError }, { count: activeCount, error: activeError }, { data: payments, error: paymentsError }, { count: renewalCount, error: renewalError }, { data: expiring, error: expiringError }] =
    await Promise.all([
      supabase.from("celebria_venues").select("id", { count: "exact", head: true }).neq("status", "archived"),
      supabase.from("celebria_subscriptions").select("id", { count: "exact", head: true }).eq("status", "active").is("archived_at", null),
      supabase.from("celebria_payments").select("amount, created_at").eq("status", "paid").gte("created_at", `${chartRangeDate}T00:00:00.000Z`),
      supabase.from("celebria_subscriptions").select("id", { count: "exact", head: true }).in("status", ["trial", "active"]).is("archived_at", null).gte("current_period_end", today).lte("current_period_end", weekEnd),
      supabase.from("celebria_subscriptions").select("id, venue_id, status, current_period_end").in("status", ["trial", "active", "past_due"]).is("archived_at", null).lt("current_period_end", today).limit(10),
    ]);
  if (venueError || activeError || paymentsError || renewalError || expiringError) {
    throw new Error(`تعذر تحميل مؤشرات المنصة: ${venueError?.message ?? activeError?.message ?? paymentsError?.message ?? renewalError?.message ?? expiringError?.message}`);
  }
  const monthRevenue = (payments ?? []).filter((payment) => payment.created_at.slice(0, 10) >= monthStartDate).reduce((total, payment) => total + Number(payment.amount), 0);

  const chartData = Array.from({ length: 6 }, (_, index) => {
    const date = new Date();
    date.setMonth(date.getMonth() - (5 - index), 1);
    const first = new Date(date.getFullYear(), date.getMonth(), 1);
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 1);
    const total = (payments ?? []).filter((payment) => {
      const created = new Date(payment.created_at);
      return created >= first && created < last;
    }).reduce((sum, payment) => sum + Number(payment.amount), 0);
    return { month: date.toLocaleDateString("ar-SA", { month: "short" }), revenue: total };
  });
  const expiredVenueIds = [...new Set((expiring ?? []).map((subscription) => subscription.venue_id))];
  const { data: venues, error: venuesError } = expiredVenueIds.length
    ? await supabase.from("celebria_venues").select("id, name").in("id", expiredVenueIds)
    : { data: [], error: null };
  if (venuesError) throw new Error(`تعذر تحميل أسماء الصالات المنتهية: ${venuesError.message}`);
  const venueNames = new Map((venues ?? []).map((venue) => [venue.id, venue.name]));
  const subscriptionLabels: Record<string, string> = {
    trial: "تجريبي",
    active: "نشط",
    past_due: "متأخر السداد",
  };

  return (
    <div>
      <h1 className="text-3xl font-bold">لوحة القيادة</h1>
      <p className="mt-1 text-stone-600">نظرة عامة على أداء منصة Celebria.</p>
      <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card><p className="text-sm text-stone-500">إجمالي الصالات</p><p className="mt-2 text-3xl font-bold">{venueCount ?? 0}</p></Card>
        <Card><p className="text-sm text-stone-500">الاشتراكات النشطة</p><p className="mt-2 text-3xl font-bold">{activeCount ?? 0}</p></Card>
        <Card><p className="text-sm text-stone-500">إيرادات هذا الشهر</p><p className="mt-2 text-3xl font-bold" dir="ltr">{new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(monthRevenue)}</p></Card>
        <Card><p className="text-sm text-stone-500">تجديدات خلال 7 أيام</p><p className="mt-2 text-3xl font-bold">{renewalCount ?? 0}</p></Card>
      </section>
      <Card className="mt-6"><h2 className="font-bold">الإيرادات الشهرية</h2><RevenueChart data={chartData} /></Card>
      <Card className="mt-6">
        <h2 className="font-bold">تنبيهات الاشتراكات المنتهية</h2>
        {(expiring ?? []).length ? <ul className="mt-3 space-y-2">{(expiring ?? []).map((sub) => <li key={sub.id} className="flex justify-between gap-3 text-sm"><span>{venueNames.get(sub.venue_id) ?? "صالة غير معروفة"} · {subscriptionLabels[sub.status] ?? "منتهٍ"}</span><span>{sub.current_period_end}</span></li>)}</ul> : <p className="mt-3 text-sm text-stone-500">لا توجد اشتراكات منتهية.</p>}
      </Card>
    </div>
  );
}
