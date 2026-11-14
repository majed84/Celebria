import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/requireAdmin";

const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("suspend") }),
  z.object({ action: z.literal("reactivate") }),
  z.object({ action: z.literal("change_plan"), planId: z.string().uuid() }),
]);

type RouteContext = { params: Promise<{ venueId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const { supabase } = await requireAdmin();
  const { venueId } = await context.params;
  const input = requestSchema.safeParse(await request.json());
  if (!input.success) {
    return NextResponse.json({ error: "بيانات الإجراء غير صالحة." }, { status: 400 });
  }
  const { data: venue, error: venueError } = await supabase
    .from("celebria_venues")
    .select("id")
    .eq("id", venueId)
    .maybeSingle();
  if (venueError) throw new Error(`تعذر تحميل الصالة: ${venueError.message}`);
  if (!venue) return NextResponse.json({ error: "الصالة غير موجودة." }, { status: 404 });

  if (input.data.action === "suspend" || input.data.action === "reactivate") {
    const status = input.data.action === "suspend" ? "suspended" : "active";
    const { error } = await supabase.from("celebria_venues").update({ status }).eq("id", venueId);
    if (error) throw new Error(`تعذر تحديث حالة الصالة: ${error.message}`);
  } else {
    const { data: plan, error: planError } = await supabase
      .from("celebria_plans")
      .select("id, is_active")
      .eq("id", input.data.planId)
      .maybeSingle();
    if (planError) throw new Error(`تعذر تحميل الخطة: ${planError.message}`);
    if (!plan || !plan.is_active) {
      return NextResponse.json({ error: "الخطة غير موجودة أو غير مفعلة." }, { status: 400 });
    }
    const { data: subscription, error: subscriptionError } = await supabase
      .from("celebria_subscriptions")
      .select("id")
      .eq("venue_id", venueId)
      .is("archived_at", null)
      .in("status", ["trial", "active", "past_due"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (subscriptionError) throw new Error(`تعذر تحميل الاشتراك: ${subscriptionError.message}`);
    const periodEnd = new Date();
    periodEnd.setMonth(periodEnd.getMonth() + 1);
    const subscriptionPatch = {
      plan_id: plan.id,
      status: "active",
      current_period_start: new Date().toISOString().slice(0, 10),
      current_period_end: periodEnd.toISOString().slice(0, 10),
      trial_ends_at: null,
    };
    const { error } = subscription
      ? await supabase.from("celebria_subscriptions").update(subscriptionPatch).eq("id", subscription.id).eq("venue_id", venueId)
      : await supabase.from("celebria_subscriptions").insert({ venue_id: venueId, ...subscriptionPatch });
    if (error) throw new Error(`تعذر تغيير خطة الصالة: ${error.message}`);
  }

  revalidatePath("/admin");
  revalidatePath("/admin/venues");
  revalidatePath(`/admin/venues/${venueId}`);
  revalidatePath("/admin/subscriptions");
  revalidatePath("/admin/features");
  return NextResponse.json({ updated: true });
}
