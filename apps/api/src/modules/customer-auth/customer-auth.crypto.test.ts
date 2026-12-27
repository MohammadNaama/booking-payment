import assert from "node:assert/strict";
import test from "node:test";
import {
  constantTimeDigestEqual,
  generateOpaqueToken,
  generateOtpCode,
  hashOtpCode,
  hashSessionToken,
} from "./customer-auth.crypto";

test("customer OTPs and session tokens are generated and hashed safely", () => {
  const previousSecret = process.env.CUSTOMER_AUTH_SECRET;
  process.env.CUSTOMER_AUTH_SECRET = "test-secret-with-at-least-32-characters";

  try {
    const code = generateOtpCode();
    const sessionToken = generateOpaqueToken();
    const otpHash = hashOtpCode("challenge-id", "customer@example.com", code);

    assert.match(code, /^\d{6}$/);
    assert.notEqual(otpHash, code);
    assert.equal(
      constantTimeDigestEqual(
        otpHash,
        hashOtpCode("challenge-id", "customer@example.com", code),
      ),
      true,
    );
    assert.equal(
      constantTimeDigestEqual(
        otpHash,
        hashOtpCode("another-challenge", "customer@example.com", code),
      ),
      false,
    );
    assert.notEqual(hashSessionToken(sessionToken), sessionToken);
  } finally {
    if (previousSecret === undefined) {
      delete process.env.CUSTOMER_AUTH_SECRET;
    } else {
      process.env.CUSTOMER_AUTH_SECRET = previousSecret;
    }
  }
});
