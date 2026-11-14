import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { FEATURE_KEYS } from "@/lib/features";
import { requireAdmin } from "@/lib/auth/requireAdmin";

const inputSchema = z.object({
  featureKey: z.enum(FEATURE_KEYS),
  enabled: z.preprocess(
    (value) => value === "true" ? true : value === "false" ? false : value,
    z.boolean(),
  ),
  reason: z.string().trim().max(500).optional(),
});

type RouteContext = { params: Promise<{ venueId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const { supabase, admin } = await requireAdmin();
  const { venueId } = await context.params;
  const input = inputSchema.safeParse(await request.json());
  if (!input.success) {
    return NextResponse.json({ error: "بيانات الميزة غير صالحة." }, { status: 400 });
  }
  const { data: venue, error: venueError } = await supabase
    .from("celebria_venues")
    .select("id")
    .eq("id", venueId)
    .maybeSingle();
  if (venueError) throw new Error(`تعذر التحقق من الصالة: ${venueError.message}`);
  if (!venue) return NextResponse.json({ error: "الصالة غير موجودة." }, { status: 404 });

  const { error } = await supabase.from("celebria_venue_features").upsert(
    {
      venue_id: venueId,
      feature_key: input.data.featureKey,
      enabled: input.data.enabled,
      override_reason: input.data.reason ?? null,
      created_by: admin.id,
    },
    { onConflict: "venue_id,feature_key" },
  );
  if (error) throw new Error(`تعذر حفظ تجاوز الميزة: ${error.message}`);
  revalidatePath(`/admin/venues/${venueId}`);
  revalidatePath("/admin/features");
  revalidatePath("/admin");
  return NextResponse.json({ updated: true });
}
