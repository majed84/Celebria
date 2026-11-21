"use client";

import { useActionState, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Card } from "@/components/ui/card";
import { createBookingAction, type CreateBookingResult } from "./actions";

type BookingFormProps = {
  date: string;
  minimumDate: string;
  bookingId?: string;
  startTime?: string;
  endTime?: string;
  appUrl: string;
};

const initialState: CreateBookingResult = { error: null, success: null };

export function BookingForm({
  date,
  minimumDate,
  bookingId,
  startTime,
  endTime,
  appUrl,
}: BookingFormProps) {
  const [state, formAction, pending] = useActionState(createBookingAction, initialState);
  const [copyError, setCopyError] = useState("");

  async function copyCredentials() {
    if (!state.success) return;
    try {
      await navigator.clipboard.writeText(
        `اسم المستخدم: ${state.success.phone}\nكلمة المرور المؤقتة: ${state.success.password}`,
      );
      setCopyError("");
    } catch {
      setCopyError("تعذر نسخ البيانات. انسخها يدويًا قبل مغادرة الصفحة.");
    }
  }

  if (state.success) {
    const loginUrl = `${appUrl}/groom?groom=${encodeURIComponent(state.success.groomId)}`;
    return (
      <Card className="mt-5">
        <p className="rounded-lg bg-emerald-50 p-3 font-semibold text-emerald-800">تم إنشاء الحجز وحساب العريس.</p>
        <div className="mt-5 grid gap-5 md:grid-cols-[1fr_auto]">
          <div className="space-y-3">
            <p><span className="font-semibold">العريس:</span> {state.success.groomName}</p>
            <p><span className="font-semibold">موعد الحفل:</span> {state.success.date} · {state.success.startTime}–{state.success.endTime}</p>
            <p><span className="font-semibold">اسم المستخدم:</span> {state.success.phone}</p>
            <p><span className="font-semibold">كلمة المرور المؤقتة:</span> <code dir="ltr" className="rounded bg-stone-100 px-2 py-1">{state.success.password}</code></p>
            <p className="text-sm text-stone-600">احفظ كلمة المرور الآن؛ لن تظهر مجددًا بعد مغادرة هذه الصفحة.</p>
            <button type="button" onClick={copyCredentials} className="rounded-lg border px-4 py-2 text-sm font-semibold">
              نسخ بيانات الدخول
            </button>
            {copyError ? <p role="alert" className="text-sm text-red-700">{copyError}</p> : null}
          </div>
          <div className="text-center">
            <QRCodeSVG value={loginUrl} size={144} />
            <p className="mt-2 text-xs text-stone-600">رمز الوصول إلى صفحة دخول العريس</p>
          </div>
        </div>
        <a href="/owner" className="mt-5 inline-block rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white">العودة إلى التقويم</a>
      </Card>
    );
  }

  return (
    <Card className="mt-5">
      {state.error ? <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p> : null}
      <form action={formAction} className="grid gap-4 sm:grid-cols-2">
        {bookingId ? (
          <>
            <input type="hidden" name="event_date" value={date} />
            <input type="hidden" name="booking_id" value={bookingId} />
          </>
        ) : null}
        <div className="rounded-lg bg-stone-50 p-3 sm:col-span-2">
          <p className="font-semibold">تاريخ الحفل: {date}</p>
          {bookingId ? (
            <p className="mt-1 text-sm text-stone-600">الموعد المتاح: {startTime?.slice(0, 5)}–{endTime?.slice(0, 5)}</p>
          ) : <p className="mt-1 text-sm text-stone-600">أدخل وقت بداية الحفل ونهايته لإنشاء الموعد والحجز.</p>}
        </div>
        {!bookingId ? (
          <>
            <label className="text-sm sm:col-span-2">تاريخ الحفل
              <input name="event_date" type="date" defaultValue={date} min={minimumDate} required className="mt-1 w-full rounded-lg border p-2.5" />
            </label>
            <label className="text-sm">من
              <input name="start_time" type="time" required className="mt-1 w-full rounded-lg border p-2.5" />
            </label>
            <label className="text-sm">إلى
              <input name="end_time" type="time" required className="mt-1 w-full rounded-lg border p-2.5" />
            </label>
          </>
        ) : null}
        <label className="text-sm">اسم العريس
          <input name="groom_name" required minLength={2} maxLength={120} className="mt-1 w-full rounded-lg border p-2.5" />
        </label>
        <label className="text-sm">اسم المستخدم (رقم الجوال بصيغة دولية)
          <input name="phone" type="tel" autoComplete="username" required pattern="\+[1-9][0-9]{7,14}" placeholder="+966..." className="mt-1 w-full rounded-lg border p-2.5" />
        </label>
        <p className="text-sm text-stone-600 sm:col-span-2">سننشئ كلمة مرور مؤقتة فريدة، وستظهر لك مرة واحدة بعد نجاح الحجز.</p>
        <button disabled={pending} className="rounded-lg bg-brand-600 px-4 py-3 font-semibold text-white disabled:opacity-60 sm:col-span-2">
          {pending ? "جارٍ إنشاء الحجز..." : "إنشاء الحجز وحساب العريس"}
        </button>
      </form>
    </Card>
  );
}
