"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { resolveVenueFeature } from "@/lib/features/resolve";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const venueSchema = z.object({
  name: z.string().trim().min(2).max(120),
  max_capacity: z.coerce.number().int().min(1).max(10000),
  location_lat: z.coerce.number().min(-90).max(90).optional(),
  location_lng: z.coerce.number().min(-180).max(180).optional(),
});

export async function ownerSignup(formData: FormData) {
  const parsed = venueSchema.safeParse({
    name: formData.get("venue_name"),
    max_capacity: formData.get("max_capacity"),
    location_lat: formData.get("location_lat") || undefined,
    location_lng: formData.get("location_lng") || undefined,
  });
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const ownerName = String(formData.get("owner_name") ?? "").trim();
  if (!parsed.success || !email || password.length < 8 || ownerName.length < 2) {
    redirect("/owner?error=invalid");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: ownerName } },
  });
  if (error || !data.user) {
    redirect("/owner?error=signup");
  }
  if (!data.session) {
    redirect("/owner?confirm=1");
  }

  const { error: venueError } = await supabase.from("celebria_venues").insert({
    ...parsed.data,
    owner_id: data.user.id,
  });
  if (venueError) {
    await supabase.auth.signOut();
    redirect("/owner?error=venue");
  }
  redirect("/owner");
}

export async function ownerLogin(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    redirect("/owner?error=login");
  }
  redirect("/owner");
}

export async function createVenue(formData: FormData) {
  const parsed = venueSchema.safeParse({
    name: formData.get("name"),
    max_capacity: formData.get("max_capacity"),
    location_lat: formData.get("location_lat") || undefined,
    location_lng: formData.get("location_lng") || undefined,
  });
  if (!parsed.success) {
    redirect("/owner?error=invalid");
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/owner");
  }
  const { data: existing, error: existingError } = await supabase
    .from("celebria_venues")
    .select("id")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (existingError) {
    throw new Error(`تعذر التحقق من الصالة: ${existingError.message}`);
  }
  if (existing) {
    redirect("/owner");
  }
  const { error } = await supabase
    .from("celebria_venues")
    .insert({ ...parsed.data, owner_id: user.id });
  if (error) {
    redirect("/owner?error=venue");
  }
  redirect("/owner");
}

export async function createBookingSlot(formData: FormData) {
  const date = z.string().date().safeParse(String(formData.get("event_date") ?? ""));
  const start = z.string().regex(/^\d{2}:\d{2}$/).safeParse(String(formData.get("start_time") ?? ""));
  const end = z.string().regex(/^\d{2}:\d{2}$/).safeParse(String(formData.get("end_time") ?? ""));
  if (!date.success || !start.success || !end.success || end.data <= start.data) {
    redirect("/owner?error=slot");
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/owner");
  }
  const { data: venue, error: venueError } = await supabase
    .from("celebria_venues")
    .select("id, status")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (venueError) {
    throw new Error(`تعذر تحميل بيانات الصالة: ${venueError.message}`);
  }
  if (!venue) {
    redirect("/owner?setup=1");
  }
  if (venue.status !== "active") {
    redirect("/owner?error=suspended");
  }
  const { error } = await supabase.from("celebria_bookings").insert({
    venue_id: venue.id,
    event_date: date.data,
    start_time: start.data,
    end_time: end.data,
  });
  if (error?.message.includes("ميزة إدارة المواعيد غير متاحة في الاشتراك الحالي")) {
    redirect("/owner?error=feature");
  }
  if (error) {
    redirect("/owner?error=slot");
  }
  revalidatePath("/owner");
}

export async function bookSlot(formData: FormData) {
  const input = z
    .object({
      booking_id: z.string().uuid(),
      groom_name: z.string().trim().min(2).max(120),
      phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/),
      password: z.string().min(8).max(72),
    })
    .safeParse({
      booking_id: formData.get("booking_id"),
      groom_name: formData.get("groom_name"),
      phone: formData.get("phone"),
      password: formData.get("password"),
    });
  if (!input.success) {
    redirect("/owner?error=groom");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/owner");
  }
  const { data: venue, error: venueError } = await supabase
    .from("celebria_venues")
    .select("id, status")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (venueError) {
    throw new Error(`تعذر تحميل بيانات الصالة: ${venueError.message}`);
  }
  if (!venue) {
    redirect("/owner?setup=1");
  }
  if (venue.status !== "active") {
    redirect("/owner?error=suspended");
  }
  if (!(await resolveVenueFeature(supabase, venue.id, "realtime_calendar"))) {
    redirect("/owner?error=feature");
  }

  const admin = createAdminClient();
  const { data: booking, error: bookingError } = await admin
    .from("celebria_bookings")
    .select("id, status")
    .eq("id", input.data.booking_id)
    .eq("venue_id", venue.id)
    .maybeSingle();
  if (bookingError) {
    throw new Error(`تعذر التحقق من الموعد: ${bookingError.message}`);
  }
  if (!booking || booking.status !== "available") {
    redirect("/owner?error=taken");
  }

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    phone: input.data.phone,
    phone_confirm: true,
    password: input.data.password,
    user_metadata: { full_name: input.data.groom_name },
  });
  if (createError || !created.user) {
    redirect("/owner?error=groom");
  }

  const { error: groomError } = await admin.from("celebria_grooms").insert({
    id: created.user.id,
    phone: input.data.phone,
    venue_id: venue.id,
  });
  if (groomError) {
    const { error: cleanupError } = await admin.auth.admin.deleteUser(created.user.id);
    if (cleanupError) {
      throw new Error(`تعذر إنشاء ملف العريس أو تنظيف الحساب الجزئي: ${cleanupError.message}`);
    }
    redirect("/owner?error=groom");
  }

  const { data: reserved, error: reserveError } = await admin
    .from("celebria_bookings")
    .update({ groom_id: created.user.id, status: "booked" })
    .eq("id", booking.id)
    .eq("venue_id", venue.id)
    .eq("status", "available")
    .select("id")
    .maybeSingle();
  if (reserveError || !reserved) {
    const { error: cleanupError } = await admin.auth.admin.deleteUser(created.user.id);
    if (cleanupError) {
      throw new Error(`تعذر حجز الموعد أو تنظيف الحساب الجزئي: ${cleanupError.message}`);
    }
    redirect("/owner?error=taken");
  }
  revalidatePath("/owner");
}

export async function createScanner(formData: FormData) {
  const input = z
    .object({
      name: z.string().trim().min(2).max(120),
      phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/),
      password: z.string().min(8).max(72),
    })
    .safeParse({
      name: formData.get("name"),
      phone: formData.get("phone"),
      password: formData.get("password"),
    });
  if (!input.success) {
    redirect("/owner?error=scanner");
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/owner");
  }
  const { data: venue, error: venueError } = await supabase
    .from("celebria_venues")
    .select("id, status")
    .eq("owner_id", user.id)
    .maybeSingle();
  if (venueError) {
    throw new Error(`تعذر تحميل بيانات الصالة: ${venueError.message}`);
  }
  if (!venue) {
    redirect("/owner?setup=1");
  }
  if (venue.status !== "active") {
    redirect("/owner?error=suspended");
  }
  const admin = createAdminClient();
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    phone: input.data.phone,
    phone_confirm: true,
    password: input.data.password,
    user_metadata: { full_name: input.data.name },
  });
  if (createError || !created.user) {
    redirect("/owner?error=scanner");
  }
  const { error: memberError } = await admin.from("celebria_venue_members").insert({
    venue_id: venue.id,
    user_id: created.user.id,
    role: "scanner",
  });
  if (memberError) {
    const { error: cleanupError } = await admin.auth.admin.deleteUser(created.user.id);
    if (cleanupError) {
      throw new Error(`تعذر إضافة موظف الاستقبال أو تنظيف الحساب الجزئي: ${cleanupError.message}`);
    }
    redirect("/owner?error=scanner");
  }
  revalidatePath("/owner");
}
