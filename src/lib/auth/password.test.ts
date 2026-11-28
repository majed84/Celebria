import assert from "node:assert/strict";
import test from "node:test";
import { hashPassword, verifyPassword } from "./password";

test("password hashes verify only the original password", async () => {
  const hash = await hashPassword("test-password-for-celebria");
  assert.notEqual(hash, "test-password-for-celebria");
  assert.equal(await verifyPassword("test-password-for-celebria", hash), true);
  assert.equal(await verifyPassword("another-password", hash), false);
});

test("malformed password hashes are rejected", async () => {
  assert.equal(await verifyPassword("password", "invalid-hash"), false);
});

test("passwords shorter than the minimum are rejected", async () => {
  await assert.rejects(hashPassword("short-pass"));
});
