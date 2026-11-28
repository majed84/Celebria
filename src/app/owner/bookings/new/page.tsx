import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { resolveVenueFeature } from "@/lib/features/resolve";
import { createDatabaseClient } from "@/lib/db/client";
import { BookingForm } from "../booking-form";

type NewBookingPageProps = {
  searchParams: Promise<{ date?: string; slot?: string }>;
};

function isCalendarDate(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export default async function NewBookingPage({ searchParams }: NewBookingPageProps) {
  const params = await searchParams;
  const db = await createDatabaseClient();
  const { data: authResult } = await db.auth.getUser();
  if (!authResult.user) redirect("/owner");

  const { data: venue, error: venueError } = await db
    .from("celebria_venues")
    .select("id, name, status")
    .eq("owner_id", authResult.user.id)
    .maybeSingle();
  if (venueError) throw new Error(`تعذر تحميل بيانات الصالة: ${venueError.message}`);
  if (!venue) redirect("/owner?setup=1");
  if (venue.status !== "active") redirect("/owner?error=suspended");
  if (!(await resolveVenueFeature(db, venue.id, "realtime_calendar"))) {
    return <main className="mx-auto max-w-3xl px-5 py-10"><Card><p>إنشاء الحجوزات غير متاح في اشتراك الصالة الحالي.</p><Link className="mt-4 inline-block underline" href="/owner">العودة إلى التقويم</Link></Card></main>;
  }

  const minimumDate = new Date().toISOString().slice(0, 10);
  const date = isCalendarDate(params.date) ? params.date : minimumDate;
  let slot: { id: string; event_date: string; start_time: string; end_time: string } | null = null;
  if (params.slot) {
    const { data, error } = await db
      .from("celebria_bookings")
      .select("id, event_date, start_time, end_time, status")
      .eq("id", params.slot)
      .eq("venue_id", venue.id)
      .maybeSingle();
    if (error) throw new Error(`تعذر تحميل الموعد: ${error.message}`);
    if (!data || data.status !== "available") {
      return <main className="mx-auto max-w-3xl px-5 py-10"><Card><p role="alert" className="text-red-700">هذا الموعد لم يعد متاحًا. حدّث التقويم لاختيار موعد آخر.</p><Link className="mt-4 inline-block underline" href="/owner">العودة إلى التقويم</Link></Card></main>;
    }
    slot = {
      id: data.id,
      event_date: data.event_date,
      start_time: data.start_time,
      end_time: data.end_time,
    };
  }

  return (
    <main className="mx-auto max-w-3xl px-5 py-8">
      <Link href="/owner" className="text-sm font-semibold text-brand-700 underline">العودة إلى تقويم الصالة</Link>
      <Link href="/owner/settings" className="mr-4 text-sm font-semibold text-brand-700 underline">الفواتير والاشتراك</Link>
      <p className="mt-5 text-sm font-bold text-brand-600">حجز جديد · {venue.name}</p>
      <h1 className="mt-1 text-3xl font-bold">بيانات الحجز والعريس</h1>
      <p className="mt-2 leading-7 text-stone-600">أدخل بيانات الحفل والعريس. بعد نجاح الحجز ستظهر كلمة المرور المؤقتة ورمز QR.</p>
      <BookingForm
        date={slot?.event_date ?? date}
        minimumDate={minimumDate}
        bookingId={slot?.id}
        startTime={slot?.start_time}
        endTime={slot?.end_time}
        appUrl={process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}
      />
    </main>
  );
}
