import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { FEATURE_KEYS } from "@/lib/features";
import { requireAdmin } from "@/lib/auth/requireAdmin";

const featureMap = z.record(z.string(), z.boolean()).refine(
  (features) => Object.keys(features).every((key) => FEATURE_KEYS.includes(key as (typeof FEATURE_KEYS)[number])),
);
const patchSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  price_monthly: z.number().min(0).max(10000000).optional(),
  price_yearly: z.number().min(0).max(100000000).optional(),
  max_guests_per_booking: z.number().int().min(1).max(1000000).optional(),
  features: featureMap.optional(),
  is_active: z.preprocess(
    (value) => value === "true" ? true : value === "false" ? false : value,
    z.boolean(),
  ).optional(),
});

type RouteContext = { params: Promise<{ planId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const { supabase } = await requireAdmin();
  const { planId } = await context.params;
  const input = patchSchema.safeParse(await request.json());
  if (!input.success || Object.keys(input.data ?? {}).length === 0) {
    return NextResponse.json({ error: "بيانات تعديل الخطة غير صالحة." }, { status: 400 });
  }
  const { data, error } = await supabase
    .from("celebria_plans")
    .update(input.data)
    .eq("id", planId)
    .select("id")
    .maybeSingle();
  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({ error: "يوجد بالفعل خطة بهذا الاسم." }, { status: 409 });
    }
    throw new Error(`تعذر تعديل الخطة: ${error.message}`);
  }
  if (!data) return NextResponse.json({ error: "الخطة غير موجودة." }, { status: 404 });
  revalidatePath("/admin/plans");
  revalidatePath("/admin/features");
  revalidatePath("/admin");
  return NextResponse.json({ updated: true });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { supabase } = await requireAdmin();
  const { planId } = await context.params;
  const { data, error } = await supabase
    .from("celebria_plans")
    .update({ is_active: false })
    .eq("id", planId)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(`تعذر إيقاف الخطة: ${error.message}`);
  if (!data) return NextResponse.json({ error: "الخطة غير موجودة." }, { status: 404 });
  revalidatePath("/admin/plans");
  revalidatePath("/admin/features");
  return NextResponse.json({ archived: true });
}
