import { ValidationError } from "../../shared/app-error";

export interface RequestOtpDto {
  email: string;
}

export interface VerifyOtpDto {
  email: string;
  code: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ValidationError("Provide valid email verification details.");
  }

  return value as Record<string, unknown>;
}

function parseEmail(value: unknown): string {
  if (typeof value !== "string") {
    throw new ValidationError("Enter a valid email address.");
  }

  const email = value.trim().toLowerCase();
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new ValidationError("Enter a valid email address.");
  }

  return email;
}

export function parseRequestOtpDto(value: unknown): RequestOtpDto {
  const input = asRecord(value);
  return { email: parseEmail(input.email) };
}

export function parseVerifyOtpDto(value: unknown): VerifyOtpDto {
  const input = asRecord(value);
  if (typeof input.code !== "string" || !/^\d{6}$/.test(input.code)) {
    throw new ValidationError("Enter the six-digit verification code.");
  }

  return {
    email: parseEmail(input.email),
    code: input.code,
  };
}
