import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/requireAdmin";

const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("extend"), days: z.number().int().min(1).max(3650) }),
  z.object({ action: z.literal("activate") }),
  z.object({ action: z.literal("cancel") }),
  z.object({ action: z.literal("past_due") }),
]);
type RouteContext = { params: Promise<{ subscriptionId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const { supabase } = await requireAdmin();
  const { subscriptionId } = await context.params;
  const input = requestSchema.safeParse(await request.json());
  if (!input.success) return NextResponse.json({ error: "إجراء الاشتراك غير صالح." }, { status: 400 });

  const { data: current, error: currentError } = await supabase
    .from("celebria_subscriptions")
    .select("id, venue_id, status, current_period_end")
    .eq("id", subscriptionId)
    .maybeSingle();
  if (currentError) throw new Error(`تعذر تحميل الاشتراك: ${currentError.message}`);
  if (!current) return NextResponse.json({ error: "الاشتراك غير موجود." }, { status: 404 });

  let patch: Record<string, string | null> = {};
  if (input.data.action === "extend") {
    const end = new Date(`${current.current_period_end}T00:00:00.000Z`);
    end.setUTCDate(end.getUTCDate() + input.data.days);
    patch = { current_period_end: end.toISOString().slice(0, 10) };
  } else if (input.data.action === "activate") {
    const end = new Date();
    end.setUTCMonth(end.getUTCMonth() + 1);
    patch = {
      status: "active",
      current_period_start: new Date().toISOString().slice(0, 10),
      current_period_end: end.toISOString().slice(0, 10),
      trial_ends_at: null,
      cancelled_at: null,
    };
  } else if (input.data.action === "cancel") {
    patch = { status: "cancelled", cancelled_at: new Date().toISOString() };
  } else {
    patch = { status: "past_due" };
  }
  const { error } = await supabase
    .from("celebria_subscriptions")
    .update(patch)
    .eq("id", subscriptionId)
    .eq("venue_id", current.venue_id);
  if (error) throw new Error(`تعذر تحديث الاشتراك: ${error.message}`);
  revalidatePath("/admin/subscriptions");
  revalidatePath("/admin");
  revalidatePath("/admin/venues");
  revalidatePath(`/admin/venues/${current.venue_id}`);
  return NextResponse.json({ updated: true });
}
