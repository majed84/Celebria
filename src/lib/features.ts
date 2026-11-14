export const FEATURE_KEYS = [
  "gifts",
  "sms",
  "reports_export",
  "qr_branding",
  "guest_management",
  "realtime_calendar",
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];
