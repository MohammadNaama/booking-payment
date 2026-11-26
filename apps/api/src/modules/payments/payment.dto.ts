import { ValidationError } from "../../shared/app-error";

export const mockPaymentOutcomes = [
  "SUCCESS",
  "FAILURE",
  "REFUSED",
  "DELAYED",
  "TIMEOUT",
] as const;

export type MockPaymentOutcome = (typeof mockPaymentOutcomes)[number];

export type PaymentProviderChoice = "MOCK" | "STRIPE" | "PAYPAL";

export type StartPaymentDto =
  | {
      bookingCode: string;
      provider: "MOCK";
      outcome: MockPaymentOutcome;
    }
  | {
      bookingCode: string;
      provider: "STRIPE" | "PAYPAL";
    };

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

function isPaymentProviderChoice(
  value: string,
): value is PaymentProviderChoice {
  return value === "MOCK" || value === "STRIPE" || value === "PAYPAL";
}

export function parseStartPaymentDto(value: unknown): StartPaymentDto {
  const input = asRecord(value);
  const rawProvider =
    input.provider ?? process.env.PAYMENT_PROVIDER ?? "MOCK";
  const provider =
    typeof rawProvider === "string" ? rawProvider.toUpperCase() : "";

  if (!isPaymentProviderChoice(provider)) {
    throw new ValidationError("اختر مزود دفع تجريبيًا صالحًا");
  }

  const bookingCode = requiredString(input.bookingCode, "رقم الحجز", 64);

  if (provider === "MOCK") {
    const outcome = input.outcome ?? "SUCCESS";
    if (!isMockPaymentOutcome(outcome)) {
      throw new ValidationError("اختر نتيجة دفع تجريبية صالحة");
    }

    return { bookingCode, provider, outcome };
  }

  if (input.outcome !== undefined) {
    throw new ValidationError(
      "لا تحدد نتيجة محاكاة عند استخدام مزود دفع خارجي",
    );
  }

  return { bookingCode, provider };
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
