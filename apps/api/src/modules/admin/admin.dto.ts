import { SlotStatus } from "../../generated/prisma/client";
import { ValidationError } from "../../shared/app-error";

export type ServiceInput = {
  slug: string;
  name: string;
  description: string;
  durationMinutes: number;
  price: string;
  currency: string;
  isActive: boolean;
};

export type SlotInput = {
  startsAt: Date;
  status: SlotStatus;
};

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ValidationError("Provide valid administration details.");
  }

  return value as Record<string, unknown>;
}

function requiredString(
  value: unknown,
  maxLength: number,
  fieldMessage: string,
): string {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.trim().length > maxLength
  ) {
    throw new ValidationError(fieldMessage);
  }

  return value.trim();
}

function parseServiceFields(value: unknown): ServiceInput {
  const input = asRecord(value);
  const slug = requiredString(input.slug, 80, "Enter a valid service slug.");
  const name = requiredString(input.name, 120, "Enter a valid service name.");
  const description = requiredString(
    input.description,
    1000,
    "Enter a valid service description.",
  );
  const durationMinutes = input.durationMinutes;
  const isActive = input.isActive;
  const currency = requiredString(
    input.currency,
    3,
    "Enter a valid three-letter currency code.",
  ).toUpperCase();
  const priceValue = input.price;
  const price =
    typeof priceValue === "string" || typeof priceValue === "number"
      ? String(priceValue).trim()
      : "";

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new ValidationError(
      "Use lowercase letters, numbers, and hyphens for the service slug.",
    );
  }
  if (!Number.isInteger(durationMinutes) || Number(durationMinutes) < 1 || Number(durationMinutes) > 480) {
    throw new ValidationError("Service duration must be between 1 and 480 minutes.");
  }
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new ValidationError("Enter a valid three-letter currency code.");
  }
  if (
    !/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/.test(price) ||
    Number(price) <= 0
  ) {
    throw new ValidationError("Enter a positive price with up to two decimals.");
  }
  if (typeof isActive !== "boolean") {
    throw new ValidationError("Choose whether the service is active.");
  }

  return {
    slug,
    name,
    description,
    durationMinutes: Number(durationMinutes),
    price: Number(price).toFixed(2),
    currency,
    isActive,
  };
}

export function parseCreateServiceDto(value: unknown): ServiceInput {
  return parseServiceFields(value);
}

export function parseUpdateServiceDto(value: unknown): ServiceInput {
  return parseServiceFields(value);
}

function parseStartsAt(value: unknown): Date {
  if (
    typeof value !== "string" ||
    !/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)
  ) {
    throw new ValidationError(
      "Provide the appointment start time with a timezone offset.",
    );
  }

  const startsAt = new Date(value);
  if (Number.isNaN(startsAt.getTime()) || startsAt <= new Date()) {
    throw new ValidationError("Appointments must start in the future.");
  }

  return startsAt;
}

function parseSlotStatus(value: unknown): SlotStatus {
  if (value === undefined) {
    return SlotStatus.AVAILABLE;
  }
  if (value === SlotStatus.AVAILABLE || value === SlotStatus.BLOCKED) {
    return value;
  }

  throw new ValidationError("Choose a valid appointment status.");
}

export function parseCreateSlotDto(value: unknown): SlotInput {
  const input = asRecord(value);
  return {
    startsAt: parseStartsAt(input.startsAt),
    status: parseSlotStatus(input.status),
  };
}

export function parseUpdateSlotDto(value: unknown): SlotInput {
  const input = asRecord(value);
  return {
    startsAt: parseStartsAt(input.startsAt),
    status: parseSlotStatus(input.status),
  };
}

export function parseSlotRangeQuery(query: Record<string, unknown>) {
  const now = new Date();
  const from = query.from === undefined ? now : new Date(String(query.from));
  const to =
    query.to === undefined
      ? new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000)
      : new Date(String(query.to));

  if (
    Number.isNaN(from.getTime()) ||
    Number.isNaN(to.getTime()) ||
    to <= from ||
    to.getTime() - from.getTime() > 366 * 24 * 60 * 60 * 1000
  ) {
    throw new ValidationError(
      "Choose a valid appointment date range of up to 366 days.",
    );
  }

  return { from, to };
}
