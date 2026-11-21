import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { PrintButton } from "@/components/print-button";
import { createClient } from "@/lib/supabase/server";
import { updateVenueSettings, requestPlanChange } from "./actions";
import { VenueLocationPicker } from "../venue-location-picker";

type SettingsPageProps = {
  searchParams: Promise<{ error?: string; saved?: string; invoice?: string }>;
};

const errorMessages: Record<string, string> = {
  venue: "تحقق من اسم الصالة والسعة وموقعها.",
  plan: "تعذر تقديم طلب تغيير الخطة. تحقق من اختيارك وحاول مجددًا.",
  same: "هذه هي الخطة الحالية لصالتك.",
  subscription: "لا يوجد اشتراك قابل للتغيير حاليًا.",
};

function usd(value: number | string) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value));
}

export default async function OwnerSettingsPage({ searchParams }: SettingsPageProps) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: authResult } = await supabase.auth.getUser();
  if (!authResult.user) redirect("/owner");

  const { data: venue, error: venueError } = await supabase
    .from("celebria_venues")
    .select("id, name, max_capacity, location_lat, location_lng")
    .eq("owner_id", authResult.user.id)
    .maybeSingle();
  if (venueError) throw new Error(`تعذر تحميل بيانات الصالة: ${venueError.message}`);
  if (!venue) redirect("/owner?setup=1");

  const paymentsQuery = supabase
    .from("celebria_payments")
    .select("id, subscription_id, amount, currency, status, target_plan_id, billing_cycle, created_at")
    .eq("venue_id", venue.id)
    .not("target_plan_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1);
  const validInvoiceId = params.invoice && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(params.invoice)
    ? params.invoice
    : null;
  const [{ data: subscription, error: subscriptionError }, { data: plans, error: plansError }, { data: payments, error: paymentsError }] =
    await Promise.all([
    supabase
      .from("celebria_subscriptions")
      .select("id, plan_id, billing_cycle, status, current_period_start, current_period_end")
      .eq("venue_id", venue.id)
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("celebria_plans")
      .select("id, name, price_monthly, price_yearly, is_active")
      .eq("is_active", true)
      .order("price_monthly"),
    validInvoiceId ? paymentsQuery.eq("id", validInvoiceId) : paymentsQuery.eq("status", "pending"),
  ]);
  if (subscriptionError || plansError || paymentsError) {
    throw new Error(`تعذر تحميل إعدادات الاشتراك: ${subscriptionError?.message ?? plansError?.message ?? paymentsError?.message}`);
  }

  const invoice = payments?.[0] ?? null;
  const relevantPlanIds = [
    subscription?.plan_id,
    invoice?.target_plan_id,
  ].filter((id): id is string => Boolean(id));
  const { data: referencedPlans, error: referencedPlansError } = relevantPlanIds.length
    ? await supabase.from("celebria_plans").select("id, name, price_monthly, price_yearly").in("id", relevantPlanIds)
    : { data: [], error: null };
  if (referencedPlansError) throw new Error(`تعذر تحميل تفاصيل الخطط: ${referencedPlansError.message}`);

  const plansById = new Map((referencedPlans ?? []).map((plan) => [plan.id, plan]));
  for (const plan of plans ?? []) plansById.set(plan.id, plan);
  const currentPlan = subscription ? plansById.get(subscription.plan_id) : undefined;
  const targetPlan = invoice?.target_plan_id ? plansById.get(invoice.target_plan_id) : undefined;
  const paymentLabels: Record<string, string> = {
    pending: "معلّقة بانتظار تأكيد الدفع",
    paid: "مدفوعة",
    failed: "فاشلة",
    refunded: "مستردة",
  };
  const subscriptionLabels: Record<string, string> = {
    trial: "تجريبي",
    active: "نشط",
    past_due: "متأخر السداد",
    cancelled: "ملغى",
    expired: "منتهٍ",
  };

  return (
    <main className="mx-auto max-w-5xl px-5 py-8">
      <Link href="/owner" className="text-sm font-semibold text-brand-700 underline">العودة إلى لوحة الصالة</Link>
      <h1 className="mt-4 text-3xl font-bold">إعدادات الصالة والاشتراك</h1>
      {params.error ? <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{errorMessages[params.error] ?? "تعذر إكمال العملية."}</p> : null}
      {params.saved ? <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">تم حفظ التغييرات.</p> : null}

      <Card className="mt-5">
        <h2 className="text-xl font-bold">بيانات الصالة وموقعها</h2>
        <form action={updateVenueSettings} className="mt-4 grid gap-4">
          <label className="text-sm">اسم الصالة
            <input name="name" required minLength={2} maxLength={120} defaultValue={venue.name} className="mt-1 w-full rounded-lg border p-2.5" />
          </label>
          <label className="text-sm">السعة القصوى بالكراسي
            <input name="max_capacity" type="number" min={1} max={10000} required defaultValue={venue.max_capacity} className="mt-1 w-full rounded-lg border p-2.5" />
          </label>
          <VenueLocationPicker latitude={venue.location_lat} longitude={venue.location_lng} />
          <button className="justify-self-start rounded-lg bg-brand-600 px-5 py-2.5 font-semibold text-white">حفظ بيانات الصالة</button>
        </form>
      </Card>

      <Card className="mt-5">
        <h2 className="text-xl font-bold">الاشتراك الحالي</h2>
        {subscription ? (
          <div className="mt-3 space-y-1 text-sm text-stone-700">
            <p>الخطة: <span className="font-semibold">{currentPlan?.name ?? "الخطة الحالية"}</span></p>
            <p>الحالة: {subscriptionLabels[subscription.status] ?? subscription.status}</p>
            <p>الفترة: {subscription.current_period_start} إلى {subscription.current_period_end}</p>
            {currentPlan ? <p>السعر الشهري: <span dir="ltr">{usd(currentPlan.price_monthly)}</span></p> : null}
          </div>
        ) : <p className="mt-3 text-sm text-stone-600">لا يوجد اشتراك مسجل للصالة.</p>}

        <form action={requestPlanChange} className="mt-5 grid gap-3 sm:grid-cols-3">
          <label className="text-sm">الخطة الجديدة
            <select name="plan_id" required defaultValue="" className="mt-1 w-full rounded-lg border p-2.5">
              <option value="" disabled>اختر خطة</option>
              {(plans ?? []).map((plan) => (
                <option key={plan.id} value={plan.id} disabled={plan.id === subscription?.plan_id}>
                  {plan.name} · {usd(plan.price_monthly)} شهريًا
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">دورة الفوترة
            <select name="billing_cycle" required defaultValue="monthly" className="mt-1 w-full rounded-lg border p-2.5">
              <option value="monthly">شهري</option>
              <option value="yearly">سنوي</option>
            </select>
          </label>
          <button className="self-end rounded-lg border border-brand-600 px-4 py-2.5 font-semibold text-brand-700">طلب تغيير الخطة</button>
        </form>
        <p className="mt-3 text-xs leading-6 text-stone-500">سيبقى اشتراكك الحالي كما هو حتى تأكيد الدفع يدويًا من إدارة Celebria. جميع الأسعار بالدولار الأمريكي.</p>
      </Card>

      {subscription && currentPlan ? (
        <Card id="current-subscription-invoice" className="mt-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-brand-600">Celebria</p>
              <h2 className="mt-1 text-xl font-bold">فاتورة اشتراك الصالة</h2>
            </div>
            <PrintButton targetId="current-subscription-invoice" />
          </div>
          <div className="mt-4 grid gap-2 border-y py-4 text-sm sm:grid-cols-2">
            <p>الصالة: <span className="font-semibold">{venue.name}</span></p>
            <p>الخطة: <span className="font-semibold">{currentPlan.name}</span></p>
            <p>دورة الفوترة: {subscription.billing_cycle === "yearly" ? "سنوية" : "شهرية"}</p>
            <p>الفترة: {subscription.current_period_start} إلى {subscription.current_period_end}</p>
            <p className="text-lg font-bold">قيمة الاشتراك: <span dir="ltr">{usd(subscription.billing_cycle === "yearly" ? currentPlan.price_yearly : currentPlan.price_monthly)}</span></p>
            <p>الحالة: {subscriptionLabels[subscription.status] ?? subscription.status}</p>
          </div>
        </Card>
      ) : null}

      {invoice && targetPlan ? (
        <Card id="plan-change-invoice" className="mt-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-brand-600">Celebria</p>
              <h2 className="mt-1 text-xl font-bold">{invoice.status === "paid" ? "إيصال اشتراك" : "فاتورة طلب تغيير الاشتراك"}</h2>
              <p className="mt-1 text-sm text-stone-500">رقم الفاتورة: {invoice.id.slice(0, 8).toUpperCase()}</p>
            </div>
            <PrintButton targetId="plan-change-invoice" />
          </div>
          <div className="mt-5 grid gap-2 border-y py-4 text-sm sm:grid-cols-2">
            <p>الصالة: <span className="font-semibold">{venue.name}</span></p>
            <p>الخطة: <span className="font-semibold">{targetPlan.name}</span></p>
            <p>دورة الفوترة: {invoice.billing_cycle === "yearly" ? "سنوية" : "شهرية"}</p>
            <p>التاريخ: {invoice.created_at.slice(0, 10)}</p>
            <p>الحالة: {paymentLabels[invoice.status] ?? invoice.status}</p>
            <p className="text-lg font-bold">الإجمالي: <span dir="ltr">{usd(invoice.amount)}</span></p>
          </div>
          {invoice.status === "pending" ? <p className="mt-3 text-sm text-stone-600 print:hidden">هذه فاتورة معلّقة. بعد إتمام الدفع، تتولى إدارة المنصة تأكيدها وتفعيل الخطة وبدء فترة الفوترة الجديدة.</p> : null}
        </Card>
      ) : invoice ? (
        <Card className="mt-5"><p>تم تسجيل فاتورة تغيير الخطة، لكن تعذر تحميل تفاصيل الخطة المستهدفة.</p></Card>
      ) : null}
    </main>
  );
}
