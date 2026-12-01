import { ValidationError } from "../../shared/app-error";

export interface CreateBookingDto {
  availabilitySlotId: string;
  customerName: string;
  customerEmail: string;
  customerMessage?: string;
}

export interface CancelBookingDto {
  customerEmail: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ValidationError("Provide valid booking details.");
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
    throw new ValidationError("A required booking field is missing or exceeds the allowed limit.");
  }

  return value.trim();
}

function validateEmail(value: unknown): string {
  const email = requiredString(value, "email address", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ValidationError("Enter a valid email address.");
  }

  return email;
}

export function parseCreateBookingDto(value: unknown): CreateBookingDto {
  const input = asRecord(value);
  const customerName = requiredString(input.customerName, "name", 100);

  if (customerName.length < 2) {
    throw new ValidationError("The name must contain at least two characters.");
  }

  let customerMessage: string | undefined;
  if (input.customerMessage !== undefined && input.customerMessage !== "") {
    customerMessage = requiredString(input.customerMessage, "message", 1000);
  }

  return {
    availabilitySlotId: requiredString(
      input.availabilitySlotId,
      "appointment",
      64,
    ),
    customerName,
    customerEmail: validateEmail(input.customerEmail),
    ...(customerMessage ? { customerMessage } : {}),
  };
}

export function parseCancelBookingDto(value: unknown): CancelBookingDto {
  const input = asRecord(value);
  return { customerEmail: validateEmail(input.customerEmail) };
}
