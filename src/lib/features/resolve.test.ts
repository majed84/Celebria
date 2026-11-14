import assert from "node:assert/strict";
import { test } from "node:test";
import { isFeatureEnabled, normalizeFeatureMap } from "./resolve";

test("venue overrides take precedence over plan feature defaults", () => {
  assert.equal(isFeatureEnabled("gifts", { gifts: true }, { gifts: false }), false);
  assert.equal(isFeatureEnabled("reports_export", { reports_export: false }, { reports_export: true }), true);
});

test("feature map normalization accepts only known boolean values", () => {
  assert.deepEqual(normalizeFeatureMap({
    gifts: true,
    sms: "true",
    unknown_feature: true,
  }), { gifts: true });
});
