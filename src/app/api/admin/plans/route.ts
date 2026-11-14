import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { FEATURE_KEYS } from "@/lib/features";
import { requireAdmin } from "@/lib/auth/requireAdmin";

const featuresSchema = z.record(z.string(), z.boolean()).refine(
  (features) => Object.keys(features).every((key) => FEATURE_KEYS.includes(key as (typeof FEATURE_KEYS)[number])),
  "تتضمن المزايا مفتاحًا غير معروف.",
);

const planSchema = z.object({
  name: z.string().trim().min(2).max(80),
  price_monthly: z.number().min(0).max(10000000),
  price_yearly: z.number().min(0).max(100000000),
  max_guests_per_booking: z.number().int().min(1).max(1000000),
  features: featuresSchema,
  is_active: z.preprocess(
    (value) => value === "true" ? true : value === "false" ? false : value,
    z.boolean(),
  ).optional(),
});

export async function POST(request: Request) {
  const { supabase } = await requireAdmin();
  const input = planSchema.safeParse(await request.json());
  if (!input.success) {
    return NextResponse.json({ error: "تحقق من بيانات الخطة ومزاياها." }, { status: 400 });
  }
  const { error } = await supabase.from("celebria_plans").insert({
    ...input.data,
    is_active: input.data.is_active ?? true,
  });
  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({ error: "يوجد بالفعل خطة بهذا الاسم." }, { status: 409 });
    }
    throw new Error(`تعذر إنشاء الخطة: ${error.message}`);
  }
  revalidatePath("/admin/plans");
  revalidatePath("/admin/features");
  return NextResponse.json({ created: true }, { status: 201 });
}
