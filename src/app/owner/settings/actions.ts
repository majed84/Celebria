"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const venueSettingsSchema = z.object({
  name: z.string().trim().min(2).max(120),
  max_capacity: z.number().int().min(1).max(10000),
  location_lat: z.number().min(-90).max(90).nullable(),
  location_lng: z.number().min(-180).max(180).nullable(),
}).superRefine((venue, context) => {
  if ((venue.location_lat === null) !== (venue.location_lng === null)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "حدد إحداثيي الموقع معًا.", path: ["location_lat"] });
  }
});

function getPeriodDates(billingCycle: "monthly" | "yearly") {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const day = now.getUTCDate();
  const monthsToAdd = billingCycle === "yearly" ? 12 : 1;
  const targetMonth = month + monthsToAdd;
  const targetYear = year + Math.floor(targetMonth / 12);
  const normalizedMonth = targetMonth % 12;
  const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  return {
    start: new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10),
    end: new Date(Date.UTC(targetYear, normalizedMonth, Math.min(day, lastDay))).toISOString().slice(0, 10),
  };
}

export async function updateVenueSettings(formData: FormData) {
  const latitude = String(formData.get("location_lat") ?? "").trim();
  const longitude = String(formData.get("location_lng") ?? "").trim();
  const parsed = venueSettingsSchema.safeParse({
    name: formData.get("name"),
    max_capacity: Number(formData.get("max_capacity")),
    location_lat: latitude ? Number(latitude) : null,
    location_lng: longitude ? Number(longitude) : null,
  });
  if (!parsed.success) redirect("/owner/settings?error=venue");

  const supabase = await createClient();
  const { data: authResult } = await supabase.auth.getUser();
  if (!authResult.user) redirect("/owner");
  const { data: venue, error: venueError } = await supabase
    .from("celebria_venues")
    .select("id")
    .eq("owner_id", authResult.user.id)
    .maybeSingle();
  if (venueError) throw new Error(`تعذر التحقق من ملكية الصالة: ${venueError.message}`);
  if (!venue) redirect("/owner?setup=1");

  const { error } = await supabase
    .from("celebria_venues")
    .update(parsed.data)
    .eq("id", venue.id)
    .eq("owner_id", authResult.user.id);
  if (error) throw new Error(`تعذر حفظ إعدادات الصالة: ${error.message}`);
  revalidatePath("/owner");
  revalidatePath("/owner/settings");
  redirect("/owner/settings?saved=1");
}

export async function requestPlanChange(formData: FormData) {
  const input = z.object({
    plan_id: z.string().uuid(),
    billing_cycle: z.enum(["monthly", "yearly"]),
  }).safeParse({
    plan_id: formData.get("plan_id"),
    billing_cycle: formData.get("billing_cycle"),
  });
  if (!input.success) redirect("/owner/settings?error=plan");

  const supabase = await createClient();
  const { data: authResult } = await supabase.auth.getUser();
  if (!authResult.user) redirect("/owner");
  const { data: venue, error: venueError } = await supabase
    .from("celebria_venues")
    .select("id")
    .eq("owner_id", authResult.user.id)
    .maybeSingle();
  if (venueError) throw new Error(`تعذر التحقق من ملكية الصالة: ${venueError.message}`);
  if (!venue) redirect("/owner?setup=1");

  const { data: subscription, error: subscriptionError } = await supabase
    .from("celebria_subscriptions")
    .select("id, plan_id, status")
    .eq("venue_id", venue.id)
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (subscriptionError) throw new Error(`تعذر تحميل الاشتراك الحالي: ${subscriptionError.message}`);
  if (!subscription || !["trial", "active", "past_due"].includes(subscription.status)) {
    redirect("/owner/settings?error=subscription");
  }
  if (subscription.plan_id === input.data.plan_id) redirect("/owner/settings?error=same");

  const { data: pendingPayment, error: pendingError } = await supabase
    .from("celebria_payments")
    .select("id")
    .eq("venue_id", venue.id)
    .eq("status", "pending")
    .not("target_plan_id", "is", null)
    .limit(1)
    .maybeSingle();
  if (pendingError) throw new Error(`تعذر التحقق من طلب تغيير الاشتراك: ${pendingError.message}`);
  if (pendingPayment) redirect(`/owner/settings?invoice=${pendingPayment.id}`);

  const { data: plan, error: planError } = await supabase
    .from("celebria_plans")
    .select("id, name, price_monthly, price_yearly")
    .eq("id", input.data.plan_id)
    .eq("is_active", true)
    .maybeSingle();
  if (planError) throw new Error(`تعذر تحميل الخطة المطلوبة: ${planError.message}`);
  if (!plan) redirect("/owner/settings?error=plan");

  const amount = Number(input.data.billing_cycle === "monthly" ? plan.price_monthly : plan.price_yearly);
  if (amount === 0) {
    const admin = createAdminClient();
    const period = getPeriodDates(input.data.billing_cycle);
    const { error } = await admin
      .from("celebria_subscriptions")
      .update({
        plan_id: plan.id,
        billing_cycle: input.data.billing_cycle,
        current_period_start: period.start,
        current_period_end: period.end,
      })
      .eq("id", subscription.id)
      .eq("venue_id", venue.id);
    if (error) throw new Error(`تعذر تغيير الخطة: ${error.message}`);
    revalidatePath("/owner");
    revalidatePath("/owner/settings");
    redirect("/owner/settings?saved=1");
  }

  const admin = createAdminClient();
  const { data: payment, error: paymentError } = await admin
    .from("celebria_payments")
    .insert({
      subscription_id: subscription.id,
      venue_id: venue.id,
      target_plan_id: plan.id,
      billing_cycle: input.data.billing_cycle,
      amount,
      currency: "USD",
      status: "pending",
      gateway: "manual",
    })
    .select("id")
    .single();
  if (paymentError?.code === "23505") {
    const { data: existingPayment, error: existingPaymentError } = await supabase
      .from("celebria_payments")
      .select("id")
      .eq("venue_id", venue.id)
      .eq("status", "pending")
      .not("target_plan_id", "is", null)
      .limit(1)
      .maybeSingle();
    if (existingPaymentError) throw new Error(`تعذر العثور على طلب تغيير الاشتراك: ${existingPaymentError.message}`);
    if (existingPayment) redirect(`/owner/settings?invoice=${existingPayment.id}`);
  }
  if (paymentError) throw new Error(`تعذر إنشاء فاتورة تغيير الاشتراك: ${paymentError.message}`);

  revalidatePath("/owner/settings");
  revalidatePath("/admin/payments");
  redirect(`/owner/settings?invoice=${payment.id}`);
}
