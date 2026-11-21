"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { resolveVenueFeature } from "@/lib/features/resolve";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type CreateBookingResult = {
  error: string | null;
  success: {
    groomId: string;
    groomName: string;
    phone: string;
    password: string;
    date: string;
    startTime: string;
    endTime: string;
  } | null;
};

const bookingSchema = z.object({
  booking_id: z.string().uuid().optional(),
  event_date: z.string().date(),
  start_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  end_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  groom_name: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/),
}).superRefine((booking, context) => {
  if (!booking.booking_id && (!booking.start_time || !booking.end_time || booking.end_time <= booking.start_time)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "حدد وقتًا صحيحًا للحفل.", path: ["start_time"] });
  }
});

export async function createBookingAction(
  _previous: CreateBookingResult,
  formData: FormData,
): Promise<CreateBookingResult> {
  const parsed = bookingSchema.safeParse({
    booking_id: String(formData.get("booking_id") ?? "") || undefined,
    event_date: formData.get("event_date"),
    start_time: String(formData.get("start_time") ?? "") || undefined,
    end_time: String(formData.get("end_time") ?? "") || undefined,
    groom_name: formData.get("groom_name"),
    phone: formData.get("phone"),
  });
  if (!parsed.success) {
    return { error: "تحقق من اسم العريس ورقم الجوال وتاريخ ووقت الحفل.", success: null };
  }
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());
  if (parsed.data.event_date < today) {
    return { error: "لا يمكن إنشاء حجز في تاريخ سابق.", success: null };
  }

  const supabase = await createClient();
  const { data: authResult } = await supabase.auth.getUser();
  if (!authResult.user) return { error: "انتهت الجلسة. سجّل الدخول مجددًا.", success: null };

  const { data: venue, error: venueError } = await supabase
    .from("celebria_venues")
    .select("id, status")
    .eq("owner_id", authResult.user.id)
    .maybeSingle();
  if (venueError) throw new Error(`تعذر تحميل بيانات الصالة: ${venueError.message}`);
  if (!venue) return { error: "لم يتم العثور على صالتك.", success: null };
  if (venue.status !== "active") return { error: "الصالة معلّقة ولا يمكن إنشاء حجز حاليًا.", success: null };
  if (!(await resolveVenueFeature(supabase, venue.id, "realtime_calendar"))) {
    return { error: "إدارة الحجوزات غير متاحة في اشتراك الصالة الحالي.", success: null };
  }

  const admin = createAdminClient();
  let date = parsed.data.event_date;
  let startTime = parsed.data.start_time ?? "";
  let endTime = parsed.data.end_time ?? "";
  let slotId: string | null = null;

  if (parsed.data.booking_id) {
    const { data: slot, error: slotError } = await admin
      .from("celebria_bookings")
      .select("id, event_date, start_time, end_time, status")
      .eq("id", parsed.data.booking_id)
      .eq("venue_id", venue.id)
      .maybeSingle();
    if (slotError) throw new Error(`تعذر التحقق من الموعد: ${slotError.message}`);
    if (!slot || slot.status !== "available" || slot.event_date !== date) {
      return { error: "هذا الموعد لم يعد متاحًا. حدّث التقويم واختر موعدًا آخر.", success: null };
    }
    date = slot.event_date;
    startTime = slot.start_time;
    endTime = slot.end_time;
    slotId = slot.id;
  }

  const temporaryPassword = randomBytes(18).toString("base64url");
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    phone: parsed.data.phone,
    phone_confirm: true,
    password: temporaryPassword,
    user_metadata: { full_name: parsed.data.groom_name },
  });
  if (createError || !created.user) {
    return { error: "تعذر إنشاء حساب العريس. تحقق من رقم الجوال أو ربما يكون مستخدمًا مسبقًا.", success: null };
  }

  const { error: groomError } = await admin.from("celebria_grooms").insert({
    id: created.user.id,
    phone: parsed.data.phone,
    venue_id: venue.id,
  });
  if (groomError) {
    const { error: cleanupError } = await admin.auth.admin.deleteUser(created.user.id);
    if (cleanupError) throw new Error(`تعذر إنشاء ملف العريس أو تنظيف الحساب الجزئي: ${cleanupError.message}`);
    return { error: "تعذر إنشاء ملف العريس. تحقق من رقم الجوال.", success: null };
  }

  let bookingId = slotId;
  if (slotId) {
    const { data: reserved, error: reserveError } = await admin
      .from("celebria_bookings")
      .update({ groom_id: created.user.id, status: "booked" })
      .eq("id", slotId)
      .eq("venue_id", venue.id)
      .eq("status", "available")
      .select("id")
      .maybeSingle();
    if (reserveError || !reserved) {
      const { error: cleanupError } = await admin.auth.admin.deleteUser(created.user.id);
      if (cleanupError) throw new Error(`تعذر حجز الموعد أو تنظيف الحساب الجزئي: ${cleanupError.message}`);
      if (reserveError) throw new Error(`تعذر حجز الموعد: ${reserveError.message}`);
      return { error: "حُجز هذا الموعد للتو. حدّث التقويم واختر موعدًا آخر.", success: null };
    }
    bookingId = reserved.id;
  } else {
    const { data: booking, error: bookingError } = await admin
      .from("celebria_bookings")
      .insert({
        venue_id: venue.id,
        event_date: date,
        start_time: startTime,
        end_time: endTime,
        groom_id: created.user.id,
        status: "booked",
      })
      .select("id")
      .maybeSingle();
    if (bookingError || !booking) {
      const { error: cleanupError } = await admin.auth.admin.deleteUser(created.user.id);
      if (cleanupError) throw new Error(`تعذر حفظ الحجز أو تنظيف الحساب الجزئي: ${cleanupError.message}`);
      if (bookingError?.code === "23505") {
        return { error: "يوجد موعد مسجل في هذا الوقت. اختر وقتًا آخر.", success: null };
      }
      if (bookingError) throw new Error(`تعذر حفظ الحجز: ${bookingError.message}`);
      return { error: "تعذر حفظ الحجز.", success: null };
    }
    bookingId = booking.id;
  }

  if (!bookingId) throw new Error("لم يُنشأ مرجع الحجز.");
  revalidatePath("/owner");
  revalidatePath("/owner/bookings/new");
  return {
    error: null,
    success: {
      groomId: created.user.id,
      groomName: parsed.data.groom_name,
      phone: parsed.data.phone,
      password: temporaryPassword,
      date,
      startTime: startTime.slice(0, 5),
      endTime: endTime.slice(0, 5),
    },
  };
}
