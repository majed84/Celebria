"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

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
