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
    throw new ValidationError("Provide valid payment details.");
  }

  return value as Record<string, unknown>;
}

function requiredString(
  value: unknown,
  _fieldName: string,
  maxLength: number,
): string {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.trim().length > maxLength
  ) {
    throw new ValidationError("A required payment field is missing or exceeds the allowed limit.");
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
    throw new ValidationError("Choose a valid test payment provider.");
  }

  const bookingCode = requiredString(input.bookingCode, "booking code", 64);

  if (provider === "MOCK") {
    const outcome = input.outcome ?? "SUCCESS";
    if (!isMockPaymentOutcome(outcome)) {
      throw new ValidationError("Choose a valid test payment outcome.");
    }

    return { bookingCode, provider, outcome };
  }

  if (input.outcome !== undefined) {
    throw new ValidationError(
      "Do not provide a simulated outcome when using an external payment provider.",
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
      "Provide a valid Idempotency-Key between 8 and 128 characters.",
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
    throw new ValidationError("The test payment event status is invalid.");
  }

  return {
    eventId: requiredString(input.eventId, "event ID", 128),
    providerReference: requiredString(
      input.providerReference,
      "payment reference",
      160,
    ),
    status,
  };
}
