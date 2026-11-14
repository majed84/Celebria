import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { FEATURE_KEYS } from "@/lib/features";
import { normalizeFeatureMap } from "@/lib/features/resolve";
import { requireAdmin } from "@/lib/auth/requireAdmin";

const inputSchema = z.object({
  planId: z.string().uuid(),
  featureKey: z.enum(FEATURE_KEYS),
  enabled: z.preprocess(
    (value) => value === "true" ? true : value === "false" ? false : value,
    z.boolean(),
  ),
});

export async function POST(request: Request) {
  const { supabase } = await requireAdmin();
  const input = inputSchema.safeParse(await request.json());
  if (!input.success) return NextResponse.json({ error: "بيانات تفعيل الميزة غير صالحة." }, { status: 400 });
  const { data: plan, error: planError } = await supabase
    .from("celebria_plans")
    .select("id, features")
    .eq("id", input.data.planId)
    .maybeSingle();
  if (planError) throw new Error(`تعذر تحميل الخطة: ${planError.message}`);
  if (!plan) return NextResponse.json({ error: "الخطة غير موجودة." }, { status: 404 });
  const features = normalizeFeatureMap(plan.features);
  features[input.data.featureKey] = input.data.enabled;
  const { error } = await supabase.from("celebria_plans").update({ features }).eq("id", plan.id);
  if (error) throw new Error(`تعذر تحديث مزايا الخطة: ${error.message}`);
  revalidatePath("/admin/features");
  revalidatePath("/admin/plans");
  revalidatePath("/admin/venues");
  return NextResponse.json({ updated: true });
}
