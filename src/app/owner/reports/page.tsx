import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { resolveVenueFeature } from "@/lib/features/resolve";
import { createClient } from "@/lib/supabase/server";

type GuestRow = { id: string; name: string; booking_id: string };
type AttendanceRow = { id: string; guest_id: string; scanned_at: string };
type GiftRow = { booking_id: string; amount: number; payment_status: string };

export default async function OwnerReportsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/owner");
  const { data: venue, error: venueError } = await supabase
    .from("celebria_venues")
    .select("id, name")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (venueError) throw new Error(`تعذر تحميل الصالة: ${venueError.message}`);
  if (!venue) redirect("/owner");
  const exportEnabled = await resolveVenueFeature(supabase, venue.id, "reports_export");
  const since = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  const { data: bookings, error: bookingsError } = await supabase
    .from("celebria_bookings")
    .select("id, event_date, start_time, status")
    .eq("venue_id", venue.id)
    .gte("event_date", since)
    .order("event_date", { ascending: false })
    .limit(250);
  if (bookingsError) throw new Error(`تعذر تحميل الحجوزات: ${bookingsError.message}`);
  const bookingIds = (bookings ?? []).map((booking) => booking.id);
  const [{ data: guestsRaw, error: guestsError }, { data: giftsRaw, error: giftsError }] =
    bookingIds.length > 0
      ? await Promise.all([
          supabase.from("celebria_guests").select("id, name, booking_id").in("booking_id", bookingIds),
          supabase.from("celebria_gifts").select("booking_id, amount, payment_status").in("booking_id", bookingIds),
        ])
      : [{ data: [], error: null }, { data: [], error: null }];
  if (guestsError || giftsError) {
    throw new Error(`تعذر تحميل تفاصيل التقارير: ${guestsError?.message ?? giftsError?.message}`);
  }
  const guests = (guestsRaw ?? []) as GuestRow[];
  const guestIds = guests.map((guest) => guest.id);
  const { data: attendanceRaw, error: attendanceError } = guestIds.length
    ? await supabase.from("celebria_login_logs").select("id, guest_id, scanned_at").in("guest_id", guestIds)
    : { data: [], error: null };
  if (attendanceError) throw new Error(`تعذر تحميل سجلات الدخول: ${attendanceError.message}`);
  const attendance = (attendanceRaw ?? []) as AttendanceRow[];
  const gifts = (giftsRaw ?? []) as GiftRow[];
  const guestsByBooking = new Map<string, GuestRow[]>();
  const logsByGuest = new Map<string, AttendanceRow[]>();
  for (const guest of guests) {
    const list = guestsByBooking.get(guest.booking_id) ?? [];
    list.push(guest);
    guestsByBooking.set(guest.booking_id, list);
  }
  for (const log of attendance) {
    const list = logsByGuest.get(log.guest_id) ?? [];
    list.push(log);
    logsByGuest.set(log.guest_id, list);
  }

  return (
    <main className="mx-auto max-w-5xl px-5 py-8">
      <a href="/owner" className="text-sm text-brand-700 underline">العودة إلى لوحة الصالة</a>
      <header className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl font-bold">تقارير {venue.name}</h1><p className="mt-1 text-sm text-stone-500">آخر 90 يومًا</p></div>
        {exportEnabled ? <a href="/api/owner/reports/export" className="rounded-lg border px-4 py-2 text-sm font-semibold">تنزيل ملف CSV</a> : null}
      </header>
      <div className="mt-6 space-y-4">
        {(bookings ?? []).map((booking) => {
          const bookingGuests = guestsByBooking.get(booking.id) ?? [];
          const paidGiftTotal = gifts
            .filter((gift) => gift.booking_id === booking.id && gift.payment_status === "paid")
            .reduce((sum, gift) => sum + Number(gift.amount), 0);
          return (
            <Card key={booking.id}>
              <div className="flex flex-wrap justify-between gap-2">
                <h2 className="font-bold">{booking.event_date} · {booking.start_time.slice(0, 5)}</h2>
                <span className="text-sm text-stone-500">{bookingGuests.length} مدعوًا · <span dir="ltr">{new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(paidGiftTotal)}</span> هدايا</span>
              </div>
              {bookingGuests.length ? <div className="mt-4 divide-y">{bookingGuests.map((guest) => {
                const logs = logsByGuest.get(guest.id) ?? [];
                return <div key={guest.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm"><span>{guest.name}</span><span className="text-stone-600">{logs.length ? logs.map((log) => new Date(log.scanned_at).toLocaleString("ar-SA")).join("، ") : "لم يُسجل الدخول"}</span></div>;
              })}</div> : <p className="mt-3 text-sm text-stone-500">لا توجد قائمة ضيوف لهذا الحجز.</p>}
            </Card>
          );
        })}
        {!bookings?.length ? <Card><p className="text-center text-stone-500">لا توجد حجوزات في الفترة المحددة.</p></Card> : null}
      </div>
    </main>
  );
}
