import { NextResponse } from "next/server";
import { resolveVenueFeature } from "@/lib/features/resolve";
import { createClient } from "@/lib/supabase/server";

function csvCell(value: string | number) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const { data: venue, error: venueError } = await supabase
    .from("celebria_venues")
    .select("id")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (venueError) throw new Error(`تعذر تحميل الصالة: ${venueError.message}`);
  if (!venue) return NextResponse.json({ error: "الصالة غير موجودة." }, { status: 404 });
  const enabled = await resolveVenueFeature(supabase, venue.id, "reports_export");
  if (!enabled) return NextResponse.json({ error: "ميزة تصدير التقارير غير متاحة." }, { status: 403 });

  const { data: bookings, error: bookingsError } = await supabase
    .from("celebria_bookings")
    .select("id, event_date, start_time")
    .eq("venue_id", venue.id)
    .order("event_date", { ascending: false })
    .limit(500);
  if (bookingsError) throw new Error(`تعذر تحميل الحجوزات: ${bookingsError.message}`);
  const ids = (bookings ?? []).map((booking) => booking.id);
  const [{ data: guests, error: guestsError }, { data: gifts, error: giftsError }] = ids.length
    ? await Promise.all([
        supabase.from("celebria_guests").select("id, booking_id, name").in("booking_id", ids),
        supabase.from("celebria_gifts").select("booking_id, amount, payment_status").in("booking_id", ids),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (guestsError || giftsError) {
    throw new Error(`تعذر تحميل تفاصيل التقرير: ${guestsError?.message ?? giftsError?.message}`);
  }
  const guestIds = (guests ?? []).map((guest) => guest.id);
  const { data: logs, error: logsError } = guestIds.length
    ? await supabase.from("celebria_login_logs").select("guest_id, scanned_at").in("guest_id", guestIds)
    : { data: [], error: null };
  if (logsError) throw new Error(`تعذر تحميل سجلات الدخول: ${logsError.message}`);

  const headers = ["تاريخ الحفل", "وقت الحفل", "اسم الضيف", "وقت تسجيل الدخول", "إجمالي الهدايا المدفوعة (USD)"];
  const rows = [headers.map(csvCell).join(",")];
  for (const booking of bookings ?? []) {
    const paidTotal = (gifts ?? [])
      .filter((gift) => gift.booking_id === booking.id && gift.payment_status === "paid")
      .reduce((sum, gift) => sum + Number(gift.amount), 0);
    const bookingGuests = (guests ?? []).filter((guest) => guest.booking_id === booking.id);
    if (bookingGuests.length === 0) {
      rows.push([booking.event_date, booking.start_time, "", "", paidTotal].map(csvCell).join(","));
      continue;
    }
    for (const guest of bookingGuests) {
      const guestLogs = (logs ?? []).filter((log) => log.guest_id === guest.id);
      if (guestLogs.length === 0) {
        rows.push([booking.event_date, booking.start_time, guest.name, "لم يُسجل الدخول", paidTotal].map(csvCell).join(","));
      } else {
        for (const log of guestLogs) {
          rows.push([booking.event_date, booking.start_time, guest.name, log.scanned_at, paidTotal].map(csvCell).join(","));
        }
      }
    }
  }
  return new NextResponse(`\uFEFF${rows.join("\r\n")}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="celebria-reports.csv"',
      "cache-control": "no-store",
    },
  });
}
