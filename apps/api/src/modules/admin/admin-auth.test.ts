import assert from "node:assert/strict";
import test from "node:test";
import {
  setAdminSessionCookie,
  verifyAdminCredentials,
  verifyAdminSessionToken,
} from "./admin-auth";

test("admin credentials and signed session token are verified", () => {
  const previousUsername = process.env.ADMIN_USERNAME;
  const previousPassword = process.env.ADMIN_PASSWORD;
  const previousSecret = process.env.ADMIN_SESSION_SECRET;
  process.env.ADMIN_USERNAME = "demo-admin";
  process.env.ADMIN_PASSWORD = "not-a-production-password";
  process.env.ADMIN_SESSION_SECRET = "test-secret-with-at-least-32-characters";

  try {
    assert.equal(
      verifyAdminCredentials("demo-admin", "not-a-production-password"),
      true,
    );
    assert.equal(verifyAdminCredentials("demo-admin", "incorrect"), false);

    let cookieHeader = "";
    setAdminSessionCookie({
      setHeader: (_name, value) => {
        cookieHeader = value;
      },
    });
    const cookieValue = cookieHeader.match(
      /^quickbook_admin_session=([^;]+)/,
    )?.[1];
    const [expiresAt, signature] = cookieValue?.split(".") ?? [];
    const tamperedToken =
      expiresAt && signature
        ? `${expiresAt}.${signature.startsWith("a") ? "b" : "a"}${signature.slice(1)}`
        : undefined;

    assert.equal(verifyAdminSessionToken(cookieValue), true);
    assert.equal(
      verifyAdminSessionToken(cookieValue, Number(expiresAt) + 1),
      false,
    );
    assert.equal(verifyAdminSessionToken(tamperedToken), false);
    assert.equal(verifyAdminSessionToken(undefined), false);
  } finally {
    if (previousUsername === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = previousUsername;
    if (previousPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = previousPassword;
    if (previousSecret === undefined) delete process.env.ADMIN_SESSION_SECRET;
    else process.env.ADMIN_SESSION_SECRET = previousSecret;
  }
});

test("admin authentication reports when the session secret is not configured", () => {
  const previousUsername = process.env.ADMIN_USERNAME;
  const previousPassword = process.env.ADMIN_PASSWORD;
  const previousSecret = process.env.ADMIN_SESSION_SECRET;
  process.env.ADMIN_USERNAME = "demo-admin";
  process.env.ADMIN_PASSWORD = "not-a-production-password";
  delete process.env.ADMIN_SESSION_SECRET;

  try {
    assert.throws(
      () => verifyAdminCredentials("demo-admin", "not-a-production-password"),
      /ADMIN_SESSION_SECRET/,
    );
  } finally {
    if (previousUsername === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = previousUsername;
    if (previousPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = previousPassword;
    if (previousSecret === undefined) delete process.env.ADMIN_SESSION_SECRET;
    else process.env.ADMIN_SESSION_SECRET = previousSecret;
  }
});
