import test from "node:test";
import assert from "node:assert/strict";
import { isEmailOtpType, safeNextPath } from "./auth-redirect.ts";

const origin = "http://localhost:3001";

test("preserves same-origin paths, query strings and fragments", () => {
  assert.equal(safeNextPath("/ideas?q=a%20b#saved", origin), "/ideas?q=a%20b#saved");
  assert.equal(safeNextPath("/ideas?q=https%3A%2F%2Fexample.com", origin), "/ideas?q=https%3A%2F%2Fexample.com");
});

test("rejects external and ambiguous callback destinations", () => {
  for (const value of [null, "https://example.com", "//example.com", "/\\example.com", "/%5cexample.com", "/%252fexample.com", "/a/..//example.com", "/\t/example.com", "/broken%"]) {
    assert.equal(safeNextPath(value, origin), "/", String(value));
  }
});

test("accepts supported email OTP types only", () => {
  for (const type of ["signup", "invite", "magiclink", "recovery", "email_change", "email"]) assert.equal(isEmailOtpType(type), true);
  for (const type of [null, "", "sms", "RECOVERY"]) assert.equal(isEmailOtpType(type), false);
});
