import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/requireAdmin";

const createPaymentSchema = z.object({
  subscriptionId: z.string().uuid(),
  amount: z.number().min(0).max(10000000),
  currency: z.string().trim().length(3).default("SAR"),
});

export async function POST(request: Request) {
  const { supabase } = await requireAdmin();
  const input = createPaymentSchema.safeParse(await request.json());
  if (!input.success) {
    return NextResponse.json({ error: "بيانات الدفعة غير صالحة." }, { status: 400 });
  }
  const { data: subscription, error: subscriptionError } = await supabase
    .from("celebria_subscriptions")
    .select("id, venue_id")
    .eq("id", input.data.subscriptionId)
    .maybeSingle();
  if (subscriptionError) throw new Error(`تعذر التحقق من الاشتراك: ${subscriptionError.message}`);
  if (!subscription) return NextResponse.json({ error: "الاشتراك غير موجود." }, { status: 404 });

  const { error } = await supabase.from("celebria_payments").insert({
    subscription_id: subscription.id,
    venue_id: subscription.venue_id,
    amount: input.data.amount,
    currency: input.data.currency.toUpperCase(),
    gateway: "manual",
    status: "pending",
  });
  if (error) throw new Error(`تعذر إنشاء سجل الدفعة: ${error.message}`);
  revalidatePath("/admin/payments");
  return NextResponse.json({ created: true }, { status: 201 });
}
