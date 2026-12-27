import { randomUUID } from "node:crypto";
import { t } from "@quickbook/translations";
import { AppError } from "../../shared/app-error";
import {
  OTP_DURATION_MINUTES,
  OTP_RESEND_DELAY_SECONDS,
  digestCustomerValue,
  generateOpaqueToken,
  generateOtpCode,
  hashOtpCode,
} from "./customer-auth.crypto";
import { CustomerAuthRepository } from "./customer-auth.repository";

const genericRequestMessage =
  "If this email has bookings, a verification code will be sent.";

function resendFromEmail(): string | undefined {
  return (
    process.env.RESEND_FROM_EMAIL?.trim() ||
    (process.env.NODE_ENV === "production"
      ? undefined
      : "QuickBook <onboarding@resend.dev>")
  );
}

export class CustomerAuthService {
  constructor(private readonly repository = new CustomerAuthRepository()) {}

  async requestOtp(email: string, ipAddress: string) {
    if (!process.env.RESEND_API_KEY?.trim() || !resendFromEmail()) {
      throw new AppError(
        503,
        "Email verification is unavailable. Configure RESEND_API_KEY and, in production, RESEND_FROM_EMAIL in the root .env, then restart the API.",
      );
    }

    const now = new Date();
    const challengeId = randomUUID();
    const code = generateOtpCode();
    const result = await this.repository.createOtpChallenge({
      id: challengeId,
      email,
      emailDigest: digestCustomerValue("email", email),
      ipDigest: digestCustomerValue("ip", ipAddress),
      codeHash: hashOtpCode(challengeId, email, code),
      now,
      expiresAt: new Date(now.getTime() + OTP_DURATION_MINUTES * 60 * 1000),
      resendAfter: new Date(
        now.getTime() + OTP_RESEND_DELAY_SECONDS * 1000,
      ),
    });

    if (result.status === "rate-limited") {
      throw new AppError(
        429,
        "Too many verification requests. Please try again later.",
      );
    }
    if (result.status === "created") {
      await this.sendOtpEmail(email, code);
    }

    return { requested: true, message: genericRequestMessage };
  }

  async verifyOtp(email: string, code: string) {
    const sessionToken = generateOpaqueToken();
    const result = await this.repository.verifyOtp(
      digestCustomerValue("email", email),
      email,
      code,
      sessionToken,
      new Date(),
    );

    if (result.status !== "verified") {
      const message =
        result.status === "attempts-exceeded"
          ? "Too many incorrect codes. Request a new verification code."
          : "The verification code is invalid, expired, or already used.";
      throw new AppError(400, message);
    }

    return {
      email: result.email,
      sessionToken,
      expiresInDays: 30,
    };
  }

  async getSession(token: string) {
    const session = await this.repository.findActiveSession(token, new Date());
    if (!session) {
      throw new AppError(401, "A verified email session is required.");
    }
    return { email: session.email, expiresAt: session.expiresAt.toISOString() };
  }

  async revokeSession(token: string | undefined) {
    if (token) {
      await this.repository.revokeSession(token, new Date());
    }
  }

  private async sendOtpEmail(email: string, code: string) {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from = resendFromEmail();
    if (!apiKey || !from) {
      throw new AppError(
        503,
        "Email verification is unavailable. Configure RESEND_API_KEY and, in production, RESEND_FROM_EMAIL in the root .env, then restart the API.",
      );
    }

    let response: Response;
    try {
      response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [email],
          subject: t("Your QuickBook verification code"),
          text: t(
            "Your QuickBook verification code is {code}. It expires in {minutes} minutes and can only be used once.",
          )
            .replace("{code}", code)
            .replace("{minutes}", String(OTP_DURATION_MINUTES)),
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      console.error("Resend request failed:", error);
      throw new AppError(
        502,
        "We could not send the verification email. Please try again later.",
      );
    }

    if (!response.ok) {
      console.error(`Resend rejected an OTP email with status ${response.status}.`);
      throw new AppError(
        502,
        "We could not send the verification email. Check the Resend sender configuration and try again later.",
      );
    }
  }
}
