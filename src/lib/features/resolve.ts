import { FEATURE_KEYS, type FeatureKey } from "@/lib/features";

export type FeatureMap = Partial<Record<FeatureKey, boolean>>;
export type FeatureOverrides = Partial<Record<FeatureKey, boolean | null>>;

export function isFeatureEnabled(
  key: FeatureKey,
  planFeatures: FeatureMap,
  venueOverrides: FeatureOverrides = {},
) {
  const override = venueOverrides[key];
  if (typeof override === "boolean") {
    return override;
  }
  return planFeatures[key] === true;
}

export function normalizeFeatureMap(value: unknown): FeatureMap {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const entries = Object.entries(value).filter(
    ([key, enabled]) =>
      FEATURE_KEYS.includes(key as FeatureKey) && typeof enabled === "boolean",
  );
  return Object.fromEntries(entries) as FeatureMap;
}

export async function resolveVenueFeature(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  venueId: string,
  key: FeatureKey,
) {
  const { data, error } = await supabase.rpc("celebria_is_feature_enabled", {
    p_venue_id: venueId,
    p_feature_key: key,
  });
  if (error) {
    throw new Error(`تعذر التحقق من الميزة ${key}: ${error.message}`);
  }
  return data === true;
}
