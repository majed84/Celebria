import { AdminActionForm } from "@/components/admin/action-form";
import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/requireAdmin";

const paymentLabels: Record<string, string> = {
  pending: "معلّقة",
  paid: "مدفوعة",
  failed: "فاشلة",
  refunded: "مستردة",
};

export default async function AdminPaymentsPage() {
  const { supabase } = await requireAdmin();
  const [{ data: payments, error: paymentsError }, { data: venues, error: venuesError }, { data: subscriptions, error: subscriptionsError }] =
    await Promise.all([
      supabase.from("celebria_payments").select("id, venue_id, subscription_id, amount, currency, status, gateway, gateway_ref, paid_at, created_at").order("created_at", { ascending: false }).limit(500),
      supabase.from("celebria_venues").select("id, name"),
      supabase.from("celebria_subscriptions").select("id, venue_id").is("archived_at", null).order("created_at", { ascending: false }).limit(500),
    ]);
  if (paymentsError || venuesError || subscriptionsError) {
    throw new Error(`تعذر تحميل سجل المدفوعات: ${paymentsError?.message ?? venuesError?.message ?? subscriptionsError?.message}`);
  }
  const venueNames = new Map((venues ?? []).map((venue) => [venue.id, venue.name]));

  return (
    <div>
      <h1 className="text-3xl font-bold">المدفوعات</h1>
      <Card className="mt-5">
        <h2 className="mb-4 font-bold">إضافة دفعة يدوية</h2>
        <AdminActionForm endpoint="/api/admin/payments" fields={[
          { name: "subscriptionId", label: "الاشتراك", type: "select", required: true, options: (subscriptions ?? []).map((subscription) => ({ value: subscription.id, label: `${venueNames.get(subscription.venue_id) ?? "صالة"} · ${subscription.id.slice(0, 8)}` })) },
          { name: "amount", label: "المبلغ", type: "number", required: true },
          { name: "currency", label: "العملة", required: true, initialValue: "SAR" },
        ]} submitLabel="إنشاء سجل دفعة" />
      </Card>
      <div className="mt-5 space-y-3">
        {(payments ?? []).map((payment) => <Card key={payment.id}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div><h2 className="font-bold">{venueNames.get(payment.venue_id) ?? "صالة غير معروفة"} · {Number(payment.amount).toLocaleString("ar-SA")} {payment.currency}</h2><p className="mt-1 text-sm text-stone-600">الحالة: {paymentLabels[payment.status] ?? payment.status} · البوابة: {payment.gateway}</p><p className="mt-1 text-xs text-stone-500">المرجع: {payment.gateway_ref ?? "—"} · {payment.created_at.slice(0, 10)}</p></div>
            {payment.status === "pending" ? <AdminActionForm endpoint={`/api/admin/payments/${payment.id}`} method="PATCH" fields={[]} submitLabel="تعليم كمدفوعة يدويًا" /> : null}
          </div>
        </Card>)}
        {!payments?.length ? <Card><p className="text-center text-stone-500">لا توجد مدفوعات بعد.</p></Card> : null}
      </div>
    </div>
  );
}
