"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/browser";

type Booking = {
  id: string;
  event_date: string;
  start_time: string;
  end_time: string;
  status: string;
};

type MonthlyCalendarProps = {
  bookings: Booking[];
  month: string;
  venueId: string;
  realtimeEnabled: boolean;
};

const weekDays = ["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"];

function shiftMonth(month: string, offset: number) {
  const [year, value] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, value - 1 + offset, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthDays(month: string) {
  const [year, value] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, value - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, value, 0)).getUTCDate();
  const offset = (first.getUTCDay() + 1) % 7;
  return Array.from({ length: 42 }, (_, index) => {
    const day = index - offset + 1;
    if (day < 1 || day > daysInMonth) return null;
    return `${month}-${String(day).padStart(2, "0")}`;
  });
}

export function MonthlyCalendar({ bookings, month, venueId, realtimeEnabled }: MonthlyCalendarProps) {
  const router = useRouter();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const days = useMemo(() => monthDays(month), [month]);
  const bookingsByDate = useMemo(() => {
    const grouped = new Map<string, Booking[]>();
    for (const booking of bookings) {
      const current = grouped.get(booking.event_date) ?? [];
      current.push(booking);
      grouped.set(booking.event_date, current);
    }
    return grouped;
  }, [bookings]);

  useEffect(() => {
    setSelectedDate(null);
  }, [month]);

  useEffect(() => {
    if (!realtimeEnabled) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`venue-bookings-${venueId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "celebria_bookings", filter: `venue_id=eq.${venueId}` },
        () => router.refresh(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [router, venueId, realtimeEnabled]);

  const selectedBookings = selectedDate ? bookingsByDate.get(selectedDate) ?? [] : [];
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());
  const canBookSelectedDate = selectedDate !== null && selectedDate >= today;
  const displayMonth = new Intl.DateTimeFormat("ar-SA-u-ca-gregory", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${month}-01T00:00:00Z`));

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => router.push(`/owner?month=${shiftMonth(month, -1)}`)}
          className="rounded-lg border px-3 py-2 text-sm"
          aria-label="الشهر السابق"
        >
          الشهر السابق
        </button>
        <h3 className="font-bold capitalize">{displayMonth}</h3>
        <button
          type="button"
          onClick={() => router.push(`/owner?month=${shiftMonth(month, 1)}`)}
          className="rounded-lg border px-3 py-2 text-sm"
          aria-label="الشهر التالي"
        >
          الشهر التالي
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {weekDays.map((day) => <div key={day} className="py-2 text-center text-xs font-semibold text-stone-500">{day}</div>)}
        {days.map((date, index) => {
          if (!date) return <div key={`empty-${index}`} className="min-h-20 rounded-lg bg-stone-50/60 sm:min-h-24" />;
          const dateBookings = bookingsByDate.get(date) ?? [];
          const bookedCount = dateBookings.filter((booking) => booking.status === "booked").length;
          const availableCount = dateBookings.filter((booking) => booking.status === "available").length;
          const selected = date === selectedDate;
          return (
            <button
              key={date}
              type="button"
              onClick={() => setSelectedDate(date)}
              className={`min-h-20 rounded-lg border p-1.5 text-right transition sm:min-h-24 sm:p-2 ${
                selected ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600" : "border-stone-200 hover:border-brand-300"
              }`}
              aria-pressed={selected}
              aria-label={`${date}${bookedCount ? `، ${bookedCount} حجوزات` : ""}${availableCount ? `، ${availableCount} مواعيد متاحة` : ""}`}
            >
              <span className="text-sm font-bold">{Number(date.slice(-2))}</span>
              <span className="mt-1 flex flex-col gap-1">
                {bookedCount > 0 ? <span className="rounded bg-brand-100 px-1 text-[10px] text-brand-800">{bookedCount} محجوز</span> : null}
                {availableCount > 0 ? <span className="rounded bg-emerald-100 px-1 text-[10px] text-emerald-800">{availableCount} متاح</span> : null}
                {dateBookings.length === 0 ? <span className="text-[10px] text-stone-400">لا حجوزات</span> : null}
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-5 rounded-xl bg-stone-50 p-4">
        {!selectedDate ? <p className="text-sm text-stone-600">اختر يومًا لعرض المواعيد المتاحة والحجوزات.</p> : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h4 className="font-bold">مواعيد {selectedDate}</h4>
              {canBookSelectedDate ? (
                <Link href={`/owner/bookings/new?date=${selectedDate}`} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white">
                  حجز في هذا اليوم
                </Link>
              ) : <span className="text-sm text-stone-500">لا يمكن إنشاء حجز بتاريخ سابق.</span>}
            </div>
            {selectedBookings.length ? (
              <ul className="mt-3 space-y-2">
                {selectedBookings.map((booking) => (
                  <li key={booking.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-sm">
                    <span>{booking.start_time.slice(0, 5)}–{booking.end_time.slice(0, 5)}</span>
                    <span className={booking.status === "booked" ? "text-brand-700" : "text-emerald-700"}>
                      {booking.status === "booked" ? "محجوز" : "متاح"}
                    </span>
                    {booking.status === "available" && canBookSelectedDate ? (
                      <Link href={`/owner/bookings/new?date=${selectedDate}&slot=${booking.id}`} className="font-semibold text-brand-700 underline">
                        حجز هذا الموعد
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-stone-500">لا توجد مواعيد مسجلة لهذا اليوم بعد.</p>}
          </>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-xs text-stone-600">
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-brand-600" /> محجوز</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> متاح</span>
      </div>
    </div>
  );
}
