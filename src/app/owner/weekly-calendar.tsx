"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { createClient } from "@/lib/supabase/browser";

type Booking = {
  id: string;
  event_date: string;
  start_time: string;
  end_time: string;
  status: string;
  groom_id: string | null;
};

type WeeklyCalendarProps = {
  bookings: Booking[];
  venueId: string;
  realtimeEnabled: boolean;
  appUrl: string;
  bookAction: (formData: FormData) => void | Promise<void>;
};

export function WeeklyCalendar({
  bookings,
  venueId,
  realtimeEnabled,
  appUrl,
  bookAction,
}: WeeklyCalendarProps) {
  const router = useRouter();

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

  if (bookings.length === 0) {
    return <p className="py-8 text-center text-stone-500">لا توجد مواعيد خلال الأيام السبعة القادمة.</p>;
  }

  return (
    <div className="space-y-3">
      {bookings.map((booking) => (
        <article key={booking.id} className="rounded-xl border border-stone-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">{booking.event_date} · {booking.start_time.slice(0, 5)}–{booking.end_time.slice(0, 5)}</p>
            <span className={booking.status === "booked" ? "rounded-full bg-brand-50 px-3 py-1 text-sm text-brand-700" : "rounded-full bg-emerald-50 px-3 py-1 text-sm text-emerald-700"}>
              {booking.status === "booked" ? "محجوز" : "متاح"}
            </span>
          </div>
          {booking.status === "available" ? (
            <form action={bookAction} className="mt-4 grid gap-2 sm:grid-cols-4">
              <input type="hidden" name="booking_id" value={booking.id} />
              <input name="groom_name" required placeholder="اسم العريس" className="rounded-lg border p-2" />
              <input name="phone" required placeholder="الجوال بصيغة +966..." className="rounded-lg border p-2" />
              <input name="password" type="password" minLength={8} required placeholder="كلمة مرور العريس" className="rounded-lg border p-2" />
              <button className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white">حجز وإنشاء الحساب</button>
            </form>
          ) : null}
          {booking.status === "booked" && booking.groom_id ? (
            <div className="mt-4 flex items-center gap-3">
              <QRCodeSVG value={`${appUrl}/groom?groom=${booking.groom_id}`} size={88} />
              <p className="text-xs text-stone-600">رمز فتح صفحة العريس؛ يتطلب تسجيل الدخول برقم الجوال وكلمة المرور.</p>
            </div>
          ) : null}
        </article>
      ))}
    </div>
  );
}
