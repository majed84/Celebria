import Link from "next/link";
import { redirect } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { Card } from "@/components/ui/card";
import { resolveVenueFeature } from "@/lib/features/resolve";
import { createClient } from "@/lib/supabase/server";
import { addGuest, deleteGuest, groomLogin, updateGuest, updateInvitation } from "./actions";

type GroomPageProps = {
  searchParams: Promise<{ error?: string; groom?: string }>;
};

const errorText: Record<string, string> = {
  login: "تعذر تسجيل الدخول. تحقق من رقم الجوال وكلمة المرور.",
  guest: "تعذر حفظ بيانات الضيف. تحقق من الاسم وحد الاستخدام في خطتك.",
  booking: "لا يوجد حجز مرتبط بهذا الحساب.",
  invitation: "تعذر حفظ الدعوة؛ تحقق من النص والتصميم.",
  feature: "الميزة غير متاحة في اشتراك الصالة الحالي.",
};

export default async function GroomPage({ searchParams }: GroomPageProps) {
  const params = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md items-center px-5 py-12">
        <Card className="w-full">
          <Link href="/" className="text-sm font-bold text-brand-600">Celebria</Link>
          <h1 className="mt-3 text-2xl font-bold">دخول العريس</h1>
          {params.error ? <p role="alert" className="mt-3 text-sm text-red-700">{errorText[params.error] ?? "تعذر تسجيل الدخول."}</p> : null}
          <form action={groomLogin} className="mt-5 grid gap-3">
            {params.groom ? <input type="hidden" name="groom_id" value={params.groom} /> : null}
            <label className="text-sm">رقم الجوال بصيغة دولية<input name="phone" type="tel" required placeholder="+966..." className="mt-1 w-full rounded-lg border p-2.5" /></label>
            <label className="text-sm">كلمة المرور<input name="password" type="password" required className="mt-1 w-full rounded-lg border p-2.5" /></label>
            <button className="rounded-lg bg-brand-600 p-2.5 font-semibold text-white">تسجيل الدخول</button>
          </form>
        </Card>
      </main>
    );
  }

  const [{ data: groom, error: groomError }, { data: booking, error: bookingError }] =
    await Promise.all([
      supabase.from("celebria_grooms").select("id, venue_id").eq("id", user.id).maybeSingle(),
      supabase.from("celebria_bookings").select("id, venue_id, event_date, start_time, end_time, invitation_message, invitation_design").eq("groom_id", user.id).maybeSingle(),
    ]);
  if (groomError || bookingError) {
    throw new Error(`تعذر تحميل بيانات العريس: ${groomError?.message ?? bookingError?.message}`);
  }
  if (!groom || !booking) {
    return <main className="mx-auto max-w-xl px-5 py-16"><Card><h1 className="text-xl font-bold">لا يوجد حجز مرتبط بهذا الحساب</h1><p className="mt-2 text-stone-600">يرجى التواصل مع إدارة الصالة.</p></Card></main>;
  }

  const [{ data: venueName, error: venueError }, { data: guests, error: guestsError }] =
    await Promise.all([
      supabase.rpc("celebria_get_groom_venue_name", { p_venue_id: groom.venue_id }),
      supabase.from("celebria_guests").select("id, name, phone, qr_login_token, qr_info_token").eq("booking_id", booking.id).eq("groom_id", user.id).order("created_at"),
    ]);
  if (venueError || guestsError) {
    throw new Error(`تعذر تحميل الحجز والضيوف: ${venueError?.message ?? guestsError?.message}`);
  }
  const [giftsEnabled, qrBrandingEnabled, guestManagementEnabled] = await Promise.all([
    resolveVenueFeature(supabase, groom.venue_id, "gifts"),
    resolveVenueFeature(supabase, groom.venue_id, "qr_branding"),
    resolveVenueFeature(supabase, groom.venue_id, "guest_management"),
  ]);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const pastEvent = new Date(`${booking.event_date}T${booking.end_time}`).getTime() < Date.now();
  const [{ data: attendance, error: attendanceError }, { data: gifts, error: giftsError }, { data: congratulations, error: congratulationsError }] = pastEvent
    ? await Promise.all([
        supabase.from("celebria_login_logs").select("id, scanned_at, guest:celebria_guests!inner(id, name, booking_id)").eq("guest.booking_id", booking.id).order("scanned_at"),
        giftsEnabled ? supabase.from("celebria_gifts").select("id, amount, payment_status").eq("booking_id", booking.id) : Promise.resolve({ data: [], error: null }),
        supabase.from("celebria_congratulations").select("id, text, created_at").eq("booking_id", booking.id).order("created_at", { ascending: false }),
      ])
    : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }];
  if (attendanceError || giftsError || congratulationsError) {
    throw new Error(`تعذر تحميل تقرير الحفل: ${attendanceError?.message ?? giftsError?.message ?? congratulationsError?.message}`);
  }
  const paidTotal = (gifts ?? []).reduce(
    (total, gift) => total + (gift.payment_status === "paid" ? Number(gift.amount) : 0),
    0,
  );
  const safeVenueName = typeof venueName === "string" ? venueName : "صالة الأفراح";

  return (
    <main className="mx-auto max-w-5xl px-5 py-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-sm font-bold text-brand-600">Celebria</p><h1 className="mt-1 text-3xl font-bold">مرحبًا {String(user.user_metadata.full_name ?? "بك")}</h1></div>
        <form action={async () => { "use server"; const client = await createClient(); await client.auth.signOut(); redirect("/groom"); }}><button className="rounded-lg border px-4 py-2 text-sm">تسجيل الخروج</button></form>
      </header>
      {params.error ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{errorText[params.error] ?? "تعذر إكمال العملية."}</p> : null}
      <Card className="mt-6">
        <h2 className="text-xl font-bold">{safeVenueName}</h2>
        <p className="mt-2 text-stone-600">موعد الحفل: {booking.event_date} · {booking.start_time.slice(0, 5)}–{booking.end_time.slice(0, 5)}</p>
        <form action={updateInvitation.bind(null, booking.id)} className="mt-5 grid gap-3 sm:grid-cols-3">
          <label className="sm:col-span-2 text-sm">عبارة الدعوة<textarea name="invitation_message" maxLength={1000} defaultValue={booking.invitation_message ?? ""} className="mt-1 min-h-20 w-full rounded-lg border p-2" /></label>
          <label className="text-sm">التصميم<select name="invitation_design" disabled={!qrBrandingEnabled} defaultValue={booking.invitation_design} className="mt-1 w-full rounded-lg border p-2"><option value="classic">كلاسيكي</option><option value="floral">زهري</option><option value="modern">عصري</option></select>{!qrBrandingEnabled ? <span className="mt-1 block text-xs text-stone-500">التصميم المخصص غير متاح في خطتك.</span> : null}</label>
          <button className="rounded-lg border px-4 py-2 text-sm font-semibold sm:col-span-3">حفظ بطاقة الدعوة</button>
        </form>
      </Card>
      <section className="mt-8">
        {guestManagementEnabled ? <>
        <div className="mb-4 flex items-center justify-between"><h2 className="text-xl font-bold">قائمة المعازيم</h2><span className="text-sm text-stone-500">{guests?.length ?? 0} ضيفًا</span></div>
        <Card>
          <form action={addGuest.bind(null, booking.id)} className="mb-5 grid gap-2 sm:grid-cols-3">
            <input name="name" required minLength={2} placeholder="اسم الضيف" className="rounded-lg border p-2.5" />
            <input name="phone" type="tel" placeholder="رقم الجوال (اختياري)" className="rounded-lg border p-2.5" />
            <button className="rounded-lg bg-brand-600 p-2.5 font-semibold text-white">إضافة ضيف</button>
          </form>
          <div className="space-y-4">
            {(guests ?? []).map((guest) => {
              const infoUrl = `${appUrl}/g/${guest.qr_info_token}`;
              const shareText = `يسرّني دعوتك لحفل زفافي في ${safeVenueName} يوم ${booking.event_date}. بطاقة الدعوة: ${infoUrl}`;
              const whatsappUrl = `https://wa.me/${guest.phone?.replace(/\D/g, "") ?? ""}?text=${encodeURIComponent(shareText)}`;
              return (
                <article key={guest.id} className="rounded-xl border p-4">
                  <form action={updateGuest.bind(null, booking.id, guest.id)} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
                    <input name="name" required defaultValue={guest.name} className="rounded-lg border p-2" aria-label="اسم الضيف" />
                    <input name="phone" defaultValue={guest.phone ?? ""} className="rounded-lg border p-2" aria-label="رقم جوال الضيف" />
                    <button className="rounded-lg border px-3 py-2 text-sm">حفظ</button>
                    <button formAction={deleteGuest.bind(null, booking.id, guest.id)} className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700">حذف</button>
                  </form>
                  <div className="mt-4 flex flex-wrap items-center gap-6 text-center">
                    <div><QRCodeSVG value={infoUrl} size={112} /><p className="mt-1 text-xs">رمز معلومات الدعوة</p></div>
                    <div><QRCodeSVG value={guest.qr_login_token} size={112} /><p className="mt-1 text-xs">رمز الدخول ليوم الحفل</p></div>
                    <div className="flex flex-col gap-2 text-right"><a href={infoUrl} className="text-sm text-brand-700 underline">فتح بطاقة الدعوة</a><a href={whatsappUrl} target="_blank" rel="noreferrer" className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white">مشاركة عبر واتساب</a></div>
                  </div>
                </article>
              );
            })}
          </div>
        </Card>
        </> : <Card><p className="text-sm text-stone-600">إدارة المعازيم غير متاحة في اشتراك الصالة الحالي.</p></Card>}
      </section>
      {giftsEnabled ? <Card className="mt-6"><h2 className="text-lg font-bold">الهدايا والنقوط</h2><p className="mt-2 text-stone-600">تُعرض الهدايا بعد انتهاء الحفل.</p></Card> : null}
      {pastEvent ? (
        <section className="mt-8 grid gap-4 md:grid-cols-3">
          <Card><h2 className="font-bold">الحضور</h2><p className="mt-2 text-2xl font-bold">{attendance?.length ?? 0}</p>{attendance?.map((row, index) => <p key={row.id} className="mt-2 text-sm">{index + 1}. {String((row.guest as { name?: string } | null)?.name ?? "ضيف")} — {new Date(row.scanned_at).toLocaleTimeString("ar-SA")}</p>)}</Card>
          {giftsEnabled ? <Card><h2 className="font-bold">إجمالي النقوط المدفوعة</h2><p className="mt-2 text-2xl font-bold" dir="ltr">{new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(paidTotal)}</p></Card> : null}
          <Card><h2 className="font-bold">التهاني</h2>{congratulations?.length ? congratulations.map((item) => <p key={item.id} className="mt-2 text-sm">{item.text}</p>) : <p className="mt-2 text-sm text-stone-500">لا توجد تهانٍ بعد.</p>}</Card>
        </section>
      ) : null}
    </main>
  );
}
