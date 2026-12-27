import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { AppError } from "../../shared/app-error";

export const OTP_DURATION_MINUTES = 10;
export const OTP_RESEND_DELAY_SECONDS = 60;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_EMAIL_LIMIT_PER_HOUR = 5;
export const OTP_IP_LIMIT_PER_HOUR = 20;
export const CUSTOMER_SESSION_DURATION_DAYS = 30;

function customerAuthSecret(): string {
  const secret = process.env.CUSTOMER_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new AppError(
      503,
      "Customer verification is unavailable. Set CUSTOMER_AUTH_SECRET to a random value of at least 32 characters in the root .env, then restart the API.",
    );
  }

  return secret;
}

export function generateOtpCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function generateOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export function digestCustomerValue(context: string, value: string): string {
  return createHmac("sha256", customerAuthSecret())
    .update(`${context}:${value}`)
    .digest("hex");
}

export function hashOtpCode(
  challengeId: string,
  email: string,
  code: string,
): string {
  return digestCustomerValue("otp", `${challengeId}:${email}:${code}`);
}

export function hashSessionToken(token: string): string {
  return digestCustomerValue("session", token);
}

export function constantTimeDigestEqual(
  actual: string,
  expected: string,
): boolean {
  const actualDigest = createHash("sha256").update(actual).digest();
  const expectedDigest = createHash("sha256").update(expected).digest();
  return timingSafeEqual(actualDigest, expectedDigest);
}
