import { t } from "@quickbook/translations";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"
).replace(/\/$/, "");

export type ApiResponse<T> = {
  success: boolean;
  data?: T;
  message?: string;
};

export type Service = {
  id: string;
  slug: string;
  name: string;
  description: string;
  durationMinutes: number;
  price: string;
  currency: string;
};

export function serviceName(slug: string, name: string): string {
  const translated = t(slug);
  return translated === slug ? name : translated;
}

export function serviceDescription(slug: string, description: string): string {
  const key = `${slug}.description`;
  const translated = t(key);
  return translated === key ? description : translated;
}

export type AvailabilitySlot = {
  id: string;
  startsAt: string;
  endsAt: string;
};

export type BookingStatus =
  | "PENDING_PAYMENT"
  | "CONFIRMED"
  | "CANCELLED"
  | "EXPIRED";

export type Booking = {
  bookingCode: string;
  status: BookingStatus;
  amount: string;
  currency: string;
  createdAt: string;
  expiresAt: string | null;
  cancelledAt: string | null;
  service: {
    slug: string;
    name: string;
    durationMinutes: number;
  };
  slot: AvailabilitySlot;
};

export type PaymentProviderName = "MOCK" | "STRIPE" | "PAYPAL";

export type PaymentStatus =
  | "INITIATED"
  | "PROCESSING"
  | "SUCCEEDED"
  | "FAILED"
  | "REFUSED"
  | "TIMED_OUT"
  | "CANCELLED"
  | "PARTIALLY_REFUNDED"
  | "REFUNDED";

export type Payment = {
  id: string;
  bookingCode: string;
  provider: PaymentProviderName;
  providerReference: string | null;
  checkoutUrl: string | null;
  status: PaymentStatus;
  amount: string;
  currency: string;
  events?: Array<{
    type: string;
    message: string | null;
    occurredAt: string;
  }>;
};

export type PaymentProviderOptions = {
  providers: PaymentProviderName[];
  defaultProvider: PaymentProviderName;
};

export async function requestApi<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }
    throw new Error(t("Unable to reach the server. Please try again."));
  }

  let payload: ApiResponse<T>;
  try {
    payload = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new Error(t("The server returned an invalid response."));
  }

  if (!response.ok || !payload.success || payload.data === undefined) {
    throw new Error(
      t(payload.message ?? "The request could not be completed. Please try again."),
    );
  }

  return payload.data;
}

export async function getService(serviceId: string): Promise<Service> {
  const services = await requestApi<Service[]>("/api/v1/services");
  const service = services.find((item) => item.id === serviceId);
  if (!service) {
    throw new Error(t("The requested service is unavailable."));
  }
  return service;
}

export function getServiceSlots(serviceId: string): Promise<AvailabilitySlot[]> {
  return requestApi<AvailabilitySlot[]>(
    `/api/v1/services/${encodeURIComponent(serviceId)}/slots`,
  );
}

export function formatSlot(date: string): string {
  return new Intl.DateTimeFormat("ar-AE", {
    timeZone: "Asia/Dubai",
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(date));
}

export function slotDayKey(date: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(date));
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

export function formatSlotDay(date: string): string {
  return new Intl.DateTimeFormat("ar-AE", {
    timeZone: "Asia/Dubai",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(date));
}

export function getSlotDayParts(date: string): {
  weekday: string;
  day: string;
} {
  const parts = new Intl.DateTimeFormat("ar-AE", {
    timeZone: "Asia/Dubai",
    weekday: "short",
    day: "numeric",
  }).formatToParts(new Date(date));
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return {
    weekday: values.weekday ?? "",
    day: values.day ?? "",
  };
}

export function formatSlotTime(date: string): string {
  return new Intl.DateTimeFormat("ar-AE", {
    timeZone: "Asia/Dubai",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(date));
}

export function formatPrice(price: string, currency: string): string {
  return new Intl.NumberFormat("ar-AE", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(price));
}

export function bookingStatusLabel(status: BookingStatus): string {
  switch (status) {
    case "CONFIRMED":
      return t("Confirmed");
    case "CANCELLED":
      return t("Cancelled");
    case "EXPIRED":
      return t("Expired");
    default:
      return t("Awaiting payment");
  }
}

export function paymentStatusLabel(status: PaymentStatus): string {
  switch (status) {
    case "INITIATED":
      return t("Starting payment");
    case "PROCESSING":
      return t("Awaiting server confirmation");
    case "SUCCEEDED":
      return t("Test payment completed");
    case "FAILED":
      return t("Payment failed");
    case "REFUSED":
      return t("Payment was declined");
    case "TIMED_OUT":
      return t("Payment timed out");
    case "CANCELLED":
      return t("Payment cancelled");
    case "PARTIALLY_REFUNDED":
      return t("Partially refunded");
    case "REFUNDED":
      return t("Refunded");
  }
}

export function providerLabel(provider: PaymentProviderName): string {
  switch (provider) {
    case "STRIPE":
      return t("Stripe Sandbox");
    case "PAYPAL":
      return t("PayPal Sandbox");
    default:
      return t("Local simulation");
  }
}
