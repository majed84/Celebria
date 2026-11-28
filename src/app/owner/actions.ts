"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { registerOwner } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/client";
import { createDatabaseClient } from "@/lib/db/client";

const venueSchema = z.object({
  name: z.string().trim().min(2).max(120),
  max_capacity: z.coerce.number().int().min(1).max(10000),
  location_lat: z.coerce.number().min(-90).max(90).optional(),
  location_lng: z.coerce.number().min(-180).max(180).optional(),
}).superRefine((venue, context) => {
  if ((venue.location_lat === undefined) !== (venue.location_lng === undefined)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "يجب تحديد خط العرض والطول معًا.",
      path: ["location_lat"],
    });
  }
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
  if (!parsed.success || !z.string().email().safeParse(email).success || password.length < 12 || ownerName.length < 2) {
    redirect("/owner?error=invalid");
  }

  const { user, error } = await registerOwner({
    email,
    password,
    fullName: ownerName,
    venue: {
      name: parsed.data.name,
      maxCapacity: parsed.data.max_capacity,
      locationLat: parsed.data.location_lat,
      locationLng: parsed.data.location_lng,
    },
  });
  if (error || !user) {
    redirect("/owner?error=signup");
  }
  redirect("/owner");
}

export async function ownerLogin(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const db = await createDatabaseClient();
  const { error } = await db.auth.signInWithPassword({ email, password });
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
  const db = await createDatabaseClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) {
    redirect("/owner");
  }
  const { data: existing, error: existingError } = await db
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
  const { error } = await db
    .from("celebria_venues")
    .insert({ ...parsed.data, owner_id: user.id });
  if (error) {
    redirect("/owner?error=venue");
  }
  redirect("/owner");
}

export async function createScanner(formData: FormData) {
  const input = z
    .object({
      name: z.string().trim().min(2).max(120),
      phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/),
      password: z.string().min(12).max(72),
    })
    .safeParse({
      name: formData.get("name"),
      phone: formData.get("phone"),
      password: formData.get("password"),
    });
  if (!input.success) {
    redirect("/owner?error=scanner");
  }
  const db = await createDatabaseClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) {
    redirect("/owner");
  }
  const { data: venue, error: venueError } = await db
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
  const admin = createServiceClient();
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    phone: input.data.phone,
    phone_confirm: true,
    password: input.data.password,
    user_metadata: { full_name: input.data.name, role: "scanner" },
  });
  if (createError || !created.user) {
    redirect("/owner?error=scanner");
  }
  const { error: memberError } = await admin.table("celebria_venue_members").insert({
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
