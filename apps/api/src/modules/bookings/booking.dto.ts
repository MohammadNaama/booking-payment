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
    throw new ValidationError("أرسل بيانات الحجز بصيغة صحيحة.");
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
    throw new ValidationError(`قيمة ${fieldName} مطلوبة أو تجاوزت الحد المسموح.`);
  }

  return value.trim();
}

function validateEmail(value: unknown): string {
  const email = requiredString(value, "البريد الإلكتروني", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ValidationError("أدخل بريدًا إلكترونيًا صالحًا.");
  }

  return email;
}

export function parseCreateBookingDto(value: unknown): CreateBookingDto {
  const input = asRecord(value);
  const customerName = requiredString(input.customerName, "الاسم", 100);

  if (customerName.length < 2) {
    throw new ValidationError("يجب أن يتكون الاسم من حرفين على الأقل.");
  }

  let customerMessage: string | undefined;
  if (input.customerMessage !== undefined && input.customerMessage !== "") {
    customerMessage = requiredString(input.customerMessage, "الرسالة", 1000);
  }

  return {
    availabilitySlotId: requiredString(
      input.availabilitySlotId,
      "الموعد",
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
