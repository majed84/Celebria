import { AdminActionForm } from "@/components/admin/action-form";
import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { FEATURE_KEYS } from "@/lib/features";
import { normalizeFeatureMap } from "@/lib/features/resolve";

export default async function AdminPlansPage() {
  const { supabase } = await requireAdmin();
  const [{ data: plans, error: plansError }, { data: subscriptions, error: subscriptionsError }] =
    await Promise.all([
      supabase.from("celebria_plans").select("id, name, price_monthly, price_yearly, max_guests_per_booking, features, is_active, created_at").order("price_monthly"),
      supabase.from("celebria_subscriptions").select("plan_id, status").is("archived_at", null).in("status", ["trial", "active"]),
    ]);
  if (plansError || subscriptionsError) {
    throw new Error(`تعذر تحميل الخطط: ${plansError?.message ?? subscriptionsError?.message}`);
  }
  const featureTemplate = Object.fromEntries(FEATURE_KEYS.map((key) => [key, false]));

  return (
    <div>
      <h1 className="text-3xl font-bold">إدارة الخطط</h1>
      <Card className="mt-5">
        <h2 className="mb-4 font-bold">إنشاء خطة</h2>
        <AdminActionForm endpoint="/api/admin/plans" fields={[
          { name: "name", label: "اسم الخطة", required: true },
          { name: "price_monthly", label: "السعر الشهري (USD)", type: "number", required: true },
          { name: "price_yearly", label: "السعر السنوي (USD)", type: "number", required: true },
          { name: "max_guests_per_booking", label: "حد المعازيم لكل حجز", type: "number", required: true },
          { name: "features", label: "مصفوفة المزايا بصيغة JSON", type: "json", required: true, initialValue: JSON.stringify(featureTemplate, null, 2) },
        ]} submitLabel="إنشاء الخطة" />
      </Card>
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        {(plans ?? []).map((plan) => {
          const activeCount = (subscriptions ?? []).filter((item) => item.plan_id === plan.id).length;
          const features = normalizeFeatureMap(plan.features);
          return <Card key={plan.id}>
            <div className="mb-4 flex justify-between gap-3"><div><h2 className="text-xl font-bold">{plan.name}</h2><p className="mt-1 text-sm text-stone-500">{activeCount} اشتراك نشط أو تجريبي</p></div><span className={plan.is_active ? "text-emerald-700" : "text-stone-500"}>{plan.is_active ? "مفعّلة" : "متوقفة"}</span></div>
            <AdminActionForm endpoint={`/api/admin/plans/${plan.id}`} method="PATCH" fields={[
              { name: "name", label: "اسم الخطة", required: true, initialValue: plan.name },
              { name: "price_monthly", label: "السعر الشهري (USD)", type: "number", required: true, initialValue: plan.price_monthly },
              { name: "price_yearly", label: "السعر السنوي (USD)", type: "number", required: true, initialValue: plan.price_yearly },
              { name: "max_guests_per_booking", label: "حد المعازيم لكل حجز", type: "number", required: true, initialValue: plan.max_guests_per_booking },
              { name: "features", label: "المزايا الافتراضية JSON", type: "json", required: true, initialValue: JSON.stringify(features, null, 2) },
              { name: "is_active", label: "حالة الخطة", type: "select", required: true, initialValue: String(plan.is_active), options: [{ value: "true", label: "مفعّلة" }, { value: "false", label: "متوقفة" }] },
            ]} submitLabel="حفظ التعديلات" />
            {plan.is_active ? <div className="mt-4 border-t pt-4"><AdminActionForm endpoint={`/api/admin/plans/${plan.id}`} method="DELETE" fields={[]} submitLabel="إيقاف الخطة" /></div> : null}
          </Card>;
        })}
      </div>
    </div>
  );
}
