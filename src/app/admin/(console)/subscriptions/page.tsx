import { AdminActionForm } from "@/components/admin/action-form";
import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/requireAdmin";

const labels: Record<string, string> = {
  trial: "تجريبي",
  active: "نشط",
  past_due: "متأخر",
  cancelled: "ملغى",
  expired: "منتهٍ",
};

export default async function AdminSubscriptionsPage() {
  const { supabase } = await requireAdmin();
  const [{ data: subscriptions, error: subscriptionError }, { data: venues, error: venueError }, { data: plans, error: planError }] =
    await Promise.all([
      supabase.from("celebria_subscriptions").select("id, venue_id, plan_id, status, current_period_start, current_period_end, trial_ends_at, created_at").is("archived_at", null).order("created_at", { ascending: false }).limit(500),
      supabase.from("celebria_venues").select("id, name"),
      supabase.from("celebria_plans").select("id, name"),
    ]);
  if (subscriptionError || venueError || planError) {
    throw new Error(`تعذر تحميل الاشتراكات: ${subscriptionError?.message ?? venueError?.message ?? planError?.message}`);
  }
  const venueNames = new Map((venues ?? []).map((venue) => [venue.id, venue.name]));
  const planNames = new Map((plans ?? []).map((plan) => [plan.id, plan.name]));

  return (
    <div>
      <h1 className="text-3xl font-bold">الاشتراكات</h1>
      <div className="mt-5 space-y-4">
        {(subscriptions ?? []).map((subscription) => <Card key={subscription.id}>
          <div className="flex flex-wrap justify-between gap-3">
            <div><h2 className="font-bold">{venueNames.get(subscription.venue_id) ?? "صالة غير معروفة"}</h2><p className="mt-1 text-sm text-stone-600">الخطة: {planNames.get(subscription.plan_id) ?? "غير معروفة"} · الحالة: {labels[subscription.status] ?? subscription.status}</p><p className="mt-1 text-sm text-stone-500">الفترة: {subscription.current_period_start} — {subscription.current_period_end}{subscription.trial_ends_at ? ` · نهاية التجربة ${subscription.trial_ends_at}` : ""}</p></div>
            <AdminActionForm endpoint={`/api/admin/subscriptions/${subscription.id}`} method="PATCH" fields={[
              { name: "action", label: "الإجراء", type: "select", required: true, options: [{ value: "extend", label: "تمديد الاشتراك" }, { value: "activate", label: "تحويل التجربة إلى نشط" }, { value: "cancel", label: "إلغاء الاشتراك" }, { value: "past_due", label: "تعيين متأخر السداد" }] },
              { name: "days", label: "أيام التمديد", type: "number", initialValue: 30 },
            ]} submitLabel="تطبيق" />
          </div>
        </Card>)}
      </div>
    </div>
  );
}
