"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { resolveVenueFeature } from "@/lib/features/resolve";
import { createClient } from "@/lib/supabase/server";

export async function groomLogin(formData: FormData) {
  const phone = String(formData.get("phone") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const groomId = String(formData.get("groom_id") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ phone, password });
  if (error) {
    redirect("/groom?error=login");
  }
  if (groomId) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user || user.id !== groomId) {
      await supabase.auth.signOut();
      redirect("/groom?error=login");
    }
    redirect(`/groom?groom=${encodeURIComponent(groomId)}`);
  }
  redirect("/groom");
}

async function getGroomBooking(bookingId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/groom");
  }
  const { data: booking, error } = await supabase
    .from("celebria_bookings")
    .select("id, venue_id")
    .eq("id", bookingId)
    .eq("groom_id", user.id)
    .maybeSingle();
  if (error) {
    throw new Error(`تعذر التحقق من الحجز: ${error.message}`);
  }
  if (!booking) {
    redirect("/groom?error=booking");
  }
  return { supabase, user, booking };
}

async function requireGuestManagement(
  supabase: Awaited<ReturnType<typeof createClient>>,
  venueId: string,
) {
  const enabled = await resolveVenueFeature(supabase, venueId, "guest_management");
  if (!enabled) redirect("/groom?error=feature");
}

export async function addGuest(bookingId: string, formData: FormData) {
  const input = z
    .object({
      name: z.string().trim().min(2).max(120),
      phone: z.string().trim().max(20).optional(),
    })
    .safeParse({
      name: formData.get("name"),
      phone: String(formData.get("phone") ?? "").trim() || undefined,
    });
  if (!input.success) {
    redirect("/groom?error=guest");
  }
  const { supabase, user, booking } = await getGroomBooking(bookingId);
  await requireGuestManagement(supabase, booking.venue_id);
  const { error } = await supabase.from("celebria_guests").insert({
    booking_id: bookingId,
    groom_id: user.id,
    name: input.data.name,
    phone: input.data.phone ?? null,
  });
  if (error) {
    redirect("/groom?error=guest");
  }
  revalidatePath("/groom");
}

export async function updateGuest(bookingId: string, guestId: string, formData: FormData) {
  const name = z.string().trim().min(2).max(120).safeParse(String(formData.get("name") ?? ""));
  const phone = String(formData.get("phone") ?? "").trim();
  if (!name.success || phone.length > 20) {
    redirect("/groom?error=guest");
  }
  const { supabase, user, booking } = await getGroomBooking(bookingId);
  await requireGuestManagement(supabase, booking.venue_id);
  const { data, error } = await supabase
    .from("celebria_guests")
    .update({ name: name.data, phone: phone || null })
    .eq("id", guestId)
    .eq("booking_id", bookingId)
    .eq("groom_id", user.id)
    .select("id")
    .maybeSingle();
  if (error) {
    throw new Error(`تعذر تحديث بيانات الضيف: ${error.message}`);
  }
  if (!data) {
    redirect("/groom?error=guest");
  }
  revalidatePath("/groom");
}

export async function deleteGuest(bookingId: string, guestId: string) {
  const { supabase, user, booking } = await getGroomBooking(bookingId);
  await requireGuestManagement(supabase, booking.venue_id);
  const { data, error } = await supabase
    .from("celebria_guests")
    .delete()
    .eq("id", guestId)
    .eq("booking_id", bookingId)
    .eq("groom_id", user.id)
    .select("id")
    .maybeSingle();
  if (error) {
    throw new Error(`تعذر حذف الضيف: ${error.message}`);
  }
  if (!data) {
    redirect("/groom?error=guest");
  }
  revalidatePath("/groom");
}

export async function updateInvitation(bookingId: string, formData: FormData) {
  const message = String(formData.get("invitation_message") ?? "").trim();
  const design = String(formData.get("invitation_design") ?? "classic");
  if (message.length > 1000 || !["classic", "floral", "modern"].includes(design)) {
    redirect("/groom?error=invitation");
  }
  const { supabase, user, booking } = await getGroomBooking(bookingId);
  const branded = await resolveVenueFeature(supabase, booking.venue_id, "qr_branding");
  const { error } = await supabase
    .from("celebria_bookings")
    .update({
      invitation_message: message || null,
      invitation_design: branded ? design : "classic",
    })
    .eq("id", bookingId)
    .eq("groom_id", user.id);
  if (error) {
    throw new Error(`تعذر حفظ تصميم الدعوة: ${error.message}`);
  }
  revalidatePath("/groom");
}

export async function submitCongratulations(infoToken: string, formData: FormData) {
  const token = z.string().uuid().safeParse(infoToken);
  const text = z.string().trim().min(1).max(2000).safeParse(String(formData.get("text") ?? ""));
  if (!token.success || !text.success) {
    redirect(`/g/${encodeURIComponent(infoToken)}?error=congratulation`);
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("celebria_submit_congratulation", {
    p_info_token: token.data,
    p_text: text.data,
  });
  if (error) {
    redirect(`/g/${encodeURIComponent(infoToken)}?error=congratulation`);
  }
  revalidatePath(`/g/${token.data}`);
  redirect(`/g/${token.data}?sent=1`);
}
