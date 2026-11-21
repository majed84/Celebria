import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/requireAdmin";

type RouteContext = { params: Promise<{ paymentId: string }> };

export async function PATCH(_request: Request, context: RouteContext) {
  const { supabase } = await requireAdmin();
  const { paymentId } = await context.params;
  const { data, error } = await supabase
    .from("celebria_payments")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("id", paymentId)
    .eq("status", "pending")
    .select("id, venue_id")
    .maybeSingle();
  if (error) throw new Error(`تعذر تسجيل الدفعة: ${error.message}`);
  if (!data) return NextResponse.json({ error: "الدفعة غير موجودة أو ليست معلقة." }, { status: 404 });
  revalidatePath("/admin/payments");
  revalidatePath("/admin");
  revalidatePath("/owner");
  revalidatePath("/owner/settings");
  return NextResponse.json({ updated: true });
}
