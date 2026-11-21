import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { resolveVenueFeature } from "@/lib/features/resolve";
import { ownerLogin, ownerSignup, createVenue, createBookingSlot, bookSlot, createScanner } from "./actions";
import { WeeklyCalendar } from "./weekly-calendar";

type OwnerPageProps = {
  searchParams: Promise<{ error?: string; confirm?: string; setup?: string }>;
};

const errorMessages: Record<string, string> = {
  invalid: "تحقق من البيانات المدخلة، ويجب ألا تقل كلمة المرور عن 8 أحرف.",
  signup: "تعذر إنشاء الحساب. قد يكون البريد مستخدمًا مسبقًا.",
  venue: "تعذر حفظ بيانات الصالة. حاول مرة أخرى.",
  login: "تعذر تسجيل الدخول؛ تحقق من البريد وكلمة المرور.",
  slot: "تعذر إضافة الموعد. تحقق من التاريخ والوقت وعدم تكرار الموعد.",
  groom: "تعذر إنشاء حساب العريس. تحقق من رقم الجوال بصيغة دولية ومن عدم استخدامه سابقًا.",
  taken: "حُجز هذا الموعد بالفعل. حدّث الصفحة واختر موعدًا آخر.",
  scanner: "تعذر إنشاء حساب موظف الاستقبال. تحقق من رقم الجوال ومن عدم استخدامه سابقًا.",
  feature: "إدارة المواعيد غير متاحة في اشتراك الصالة الحالي.",
  suspended: "تم تعليق الصالة. تواصل مع إدارة Celebria للمساعدة.",
};
const subscriptionLabels: Record<string, string> = {
  trial: "تجريبي",
  active: "نشط",
  past_due: "متأخر السداد",
  cancelled: "ملغى",
  expired: "منتهٍ",
};

export default async function OwnerPage({ searchParams }: OwnerPageProps) {
  const params = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <main className="mx-auto grid min-h-screen max-w-5xl gap-6 px-5 py-12 md:grid-cols-2">
        <section>
          <Link href="/" className="text-sm font-bold text-brand-600">Celebria</Link>
          <h1 className="mt-4 text-3xl font-bold">إدارة صالتك تبدأ هنا</h1>
          <p className="mt-3 leading-7 text-stone-600">أنشئ حسابًا لإدارة المواعيد والحجوزات.</p>
          {params.confirm ? (
            <p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
              أرسلنا رسالة تحقق إلى بريدك. بعد تأكيده، سجّل الدخول وأكمل بيانات الصالة.
            </p>
          ) : null}
          {params.error ? (
            <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">
              {errorMessages[params.error] ?? "تعذر إكمال العملية."}
            </p>
          ) : null}
        </section>
        <div className="space-y-5">
          <Card>
            <h2 className="text-lg font-bold">إنشاء حساب صالة</h2>
            <form action={ownerSignup} className="mt-4 grid gap-3">
              <input name="owner_name" required minLength={2} placeholder="اسم صاحب الصالة" className="rounded-lg border p-2.5" />
              <input name="venue_name" required minLength={2} placeholder="اسم الصالة" className="rounded-lg border p-2.5" />
              <input name="email" type="email" required placeholder="البريد الإلكتروني" className="rounded-lg border p-2.5" />
              <input name="password" type="password" required minLength={8} placeholder="كلمة المرور (8 أحرف على الأقل)" className="rounded-lg border p-2.5" />
              <input name="max_capacity" type="number" min={1} max={10000} required placeholder="السعة القصوى بالكراسي" className="rounded-lg border p-2.5" />
              <div className="grid grid-cols-2 gap-3">
                <input name="location_lat" type="number" step="any" min={-90} max={90} placeholder="خط العرض" className="rounded-lg border p-2.5" />
                <input name="location_lng" type="number" step="any" min={-180} max={180} placeholder="خط الطول" className="rounded-lg border p-2.5" />
              </div>
              <button className="rounded-lg bg-brand-600 p-2.5 font-semibold text-white">إنشاء الحساب</button>
            </form>
          </Card>
          <Card>
            <h2 className="text-lg font-bold">لديك حساب؟</h2>
            <form action={ownerLogin} className="mt-4 grid gap-3">
              <input name="email" type="email" required placeholder="البريد الإلكتروني" className="rounded-lg border p-2.5" />
              <input name="password" type="password" required placeholder="كلمة المرور" className="rounded-lg border p-2.5" />
              <button className="rounded-lg border p-2.5 font-semibold">تسجيل الدخول</button>
            </form>
          </Card>
        </div>
      </main>
    );
  }

  const { data: venue, error: venueError } = await supabase
    .from("celebria_venues")
    .select("id, name, max_capacity, subscription_status, status")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (venueError) {
    throw new Error(`تعذر تحميل لوحة الصالة: ${venueError.message}`);
  }
  if (!venue) {
    return (
      <main className="mx-auto max-w-xl px-5 py-12">
        {params.error ? <p role="alert" className="mb-4 text-red-700">{errorMessages[params.error] ?? "تعذر إكمال العملية."}</p> : null}
        <Card>
          <h1 className="text-2xl font-bold">إكمال بيانات الصالة</h1>
          <form action={createVenue} className="mt-5 grid gap-3">
            <input name="name" required minLength={2} placeholder="اسم الصالة" className="rounded-lg border p-2.5" />
            <input name="max_capacity" type="number" min={1} max={10000} required placeholder="السعة القصوى" className="rounded-lg border p-2.5" />
            <input name="location_lat" type="number" step="any" min={-90} max={90} placeholder="خط العرض" className="rounded-lg border p-2.5" />
            <input name="location_lng" type="number" step="any" min={-180} max={180} placeholder="خط الطول" className="rounded-lg border p-2.5" />
            <button className="rounded-lg bg-brand-600 p-2.5 font-semibold text-white">حفظ بيانات الصالة</button>
          </form>
        </Card>
      </main>
    );
  }

  const [{ data: bookings, error: bookingsError }, { count: totalBookings, error: countError }, { data: subscription, error: subscriptionError }] =
    await Promise.all([
      supabase
        .from("celebria_bookings")
        .select("id, event_date, start_time, end_time, status, groom_id")
        .eq("venue_id", venue.id)
        .gte("event_date", new Date().toISOString().slice(0, 10))
        .lte("event_date", new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10))
        .order("event_date")
        .order("start_time"),
      supabase.from("celebria_bookings").select("id", { count: "exact", head: true }).eq("venue_id", venue.id),
      supabase.from("celebria_subscriptions").select("status, current_period_end, plan_id").eq("venue_id", venue.id).is("archived_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
  if (bookingsError || countError || subscriptionError) {
    throw new Error(`تعذر تحميل مؤشرات الصالة: ${bookingsError?.message ?? countError?.message ?? subscriptionError?.message}`);
  }
  const [exportEnabled, realtimeEnabled] = await Promise.all([
    resolveVenueFeature(supabase, venue.id, "reports_export"),
    resolveVenueFeature(supabase, venue.id, "realtime_calendar"),
  ]);
  const daysToEnd = subscription
    ? Math.ceil((new Date(`${subscription.current_period_end}T00:00:00`).getTime() - Date.now()) / 86400000)
    : null;
  const showBanner = subscription?.status === "trial" || (daysToEnd !== null && daysToEnd <= 5 && daysToEnd >= 0);

  return (
    <main className="mx-auto max-w-6xl px-5 py-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-bold text-brand-600">Celebria</p>
          <h1 className="mt-1 text-3xl font-bold">{venue.name}</h1>
          <p className="mt-1 text-stone-600">لوحة إدارة الصالة</p>
        </div>
        <form action={async () => { "use server"; const client = await createClient(); await client.auth.signOut(); redirect("/owner"); }}>
          <button className="rounded-lg border px-4 py-2 text-sm">تسجيل الخروج</button>
        </form>
      </header>
      {showBanner ? (
        <p className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          {subscription?.status === "trial" ? "أنت تستخدم الفترة التجريبية." : `سينتهي اشتراكك خلال ${daysToEnd} أيام.`}
        </p>
      ) : null}
      {venue.status === "suspended" ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{errorMessages.suspended}</p> : null}
      {params.error ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{errorMessages[params.error] ?? "تعذر إكمال العملية."}</p> : null}
      <section className="mt-6 grid gap-4 sm:grid-cols-3">
        <Card><p className="text-sm text-stone-500">الحجوزات القادمة خلال أسبوع</p><p className="mt-2 text-3xl font-bold">{bookings?.filter((item) => item.status === "booked").length ?? 0}</p></Card>
        <Card><p className="text-sm text-stone-500">إجمالي المواعيد المسجلة</p><p className="mt-2 text-3xl font-bold">{totalBookings ?? 0}</p></Card>
        <Card><p className="text-sm text-stone-500">حالة الاشتراك</p><p className="mt-2 text-xl font-bold">{subscription ? subscriptionLabels[subscription.status] ?? "غير معروف" : "غير مشترك"}</p></Card>
      </section>
      <section className="mt-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold">المواعيد خلال الأسبوع القادم</h2>
          {exportEnabled ? <a href="/api/owner/reports/export" className="rounded-lg border px-4 py-2 text-sm font-semibold">تصدير التقارير</a> : null}
        </div>
        <Card>
          <form action={createBookingSlot} className="mb-5 grid gap-3 sm:grid-cols-4">
            <label className="text-sm">التاريخ<input name="event_date" type="date" required className="mt-1 w-full rounded-lg border p-2" /></label>
            <label className="text-sm">من<input name="start_time" type="time" required className="mt-1 w-full rounded-lg border p-2" /></label>
            <label className="text-sm">إلى<input name="end_time" type="time" required className="mt-1 w-full rounded-lg border p-2" /></label>
            <button className="self-end rounded-lg bg-brand-600 p-2 font-semibold text-white">إضافة موعد متاح</button>
          </form>
          <WeeklyCalendar bookings={bookings ?? []} venueId={venue.id} realtimeEnabled={realtimeEnabled} appUrl={process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"} bookAction={bookSlot} />
        </Card>
      </section>
      <section className="mt-8 grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="text-lg font-bold">تقارير الحضور والهدايا</h2>
          <p className="mt-2 text-sm text-stone-600">عرض أسماء الحضور وأوقات تسجيل الدخول وإجمالي الهدايا.</p>
          <Link href="/owner/reports" className="mt-4 inline-block text-sm font-semibold text-brand-700 underline">فتح التقارير</Link>
        </Card>
        <Card>
          <h2 className="text-lg font-bold">إضافة موظف استقبال</h2>
          <form action={createScanner} className="mt-3 grid gap-2">
            <input name="name" required minLength={2} placeholder="اسم الموظف" className="rounded-lg border p-2" />
            <input name="phone" type="tel" required placeholder="الجوال بصيغة +966..." className="rounded-lg border p-2" />
            <input name="password" type="password" required minLength={8} placeholder="كلمة المرور" className="rounded-lg border p-2" />
            <button className="rounded-lg border p-2 text-sm font-semibold">إنشاء حساب موظف الاستقبال</button>
          </form>
        </Card>
      </section>
    </main>
  );
}
