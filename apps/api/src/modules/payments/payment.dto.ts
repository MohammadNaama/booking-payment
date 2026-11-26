import { ValidationError } from "../../shared/app-error";

export const mockPaymentOutcomes = [
  "SUCCESS",
  "FAILURE",
  "REFUSED",
  "DELAYED",
  "TIMEOUT",
] as const;

export type MockPaymentOutcome = (typeof mockPaymentOutcomes)[number];

export interface StartPaymentDto {
  bookingCode: string;
  outcome: MockPaymentOutcome;
}

export interface MockProviderEventDto {
  eventId: string;
  providerReference: string;
  status: "SUCCEEDED" | "FAILED" | "REFUSED" | "TIMED_OUT";
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ValidationError("أرسل بيانات الدفع بصيغة صحيحة");
  }

  return value as Record<string, unknown>;
}

function requiredString(
  value: unknown,
  fieldName: string,
  maxLength: number,
): string {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.trim().length > maxLength
  ) {
    throw new ValidationError(`قيمة ${fieldName} مطلوبة أو تجاوزت الحد المسموح`);
  }

  return value.trim();
}

function isMockPaymentOutcome(value: unknown): value is MockPaymentOutcome {
  return (
    value === "SUCCESS" ||
    value === "FAILURE" ||
    value === "REFUSED" ||
    value === "DELAYED" ||
    value === "TIMEOUT"
  );
}

export function parseStartPaymentDto(value: unknown): StartPaymentDto {
  const input = asRecord(value);
  const outcome = input.outcome;

  if (!isMockPaymentOutcome(outcome)) {
    throw new ValidationError("اختر نتيجة دفع تجريبية صالحة");
  }

  return {
    bookingCode: requiredString(input.bookingCode, "رقم الحجز", 64),
    outcome,
  };
}

export function parseIdempotencyKey(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length < 8 ||
    value.length > 128 ||
    !/^[\x21-\x7e]+$/.test(value)
  ) {
    throw new ValidationError(
      "أرسل مفتاح Idempotency-Key صالحًا بطول من 8 إلى 128 حرفًا",
    );
  }

  return value;
}

export function parseMockProviderEventDto(
  value: unknown,
): MockProviderEventDto {
  const input = asRecord(value);
  const status = input.status;

  if (
    status !== "SUCCEEDED" &&
    status !== "FAILED" &&
    status !== "REFUSED" &&
    status !== "TIMED_OUT"
  ) {
    throw new ValidationError("حالة حدث الدفع التجريبي غير صالحة");
  }

  return {
    eventId: requiredString(input.eventId, "معرّف الحدث", 128),
    providerReference: requiredString(
      input.providerReference,
      "مرجع الدفع",
      160,
    ),
    status,
  };
}
