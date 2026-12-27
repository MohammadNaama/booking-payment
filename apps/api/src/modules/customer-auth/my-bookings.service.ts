import { BookingStatus, PaymentStatus } from "../../generated/prisma/client";
import { CustomerAuthRepository } from "./customer-auth.repository";
import type { CustomerBookingRecord } from "./customer-auth.repository";

function toCustomerBooking(booking: CustomerBookingRecord, now: Date) {
  const latestPayment = booking.payments[0] ?? null;
  const hasPaymentInProgress =
    latestPayment?.status === PaymentStatus.INITIATED ||
    latestPayment?.status === PaymentStatus.PROCESSING;
  const canCancel =
    booking.status === BookingStatus.PENDING_PAYMENT &&
    booking.availabilitySlot.startsAt > now &&
    (booking.expiresAt === null || booking.expiresAt > now) &&
    !hasPaymentInProgress;

  return {
    bookingCode: booking.bookingCode,
    status: booking.status,
    amount: booking.amount.toString(),
    currency: booking.currency,
    createdAt: booking.createdAt.toISOString(),
    expiresAt: booking.expiresAt?.toISOString() ?? null,
    cancelledAt: booking.cancelledAt?.toISOString() ?? null,
    service: {
      slug: booking.availabilitySlot.service.slug,
      name: booking.availabilitySlot.service.name,
      durationMinutes: booking.availabilitySlot.service.durationMinutes,
    },
    slot: {
      startsAt: booking.availabilitySlot.startsAt.toISOString(),
      endsAt: booking.availabilitySlot.endsAt.toISOString(),
    },
    appointmentStarted: booking.availabilitySlot.startsAt <= now,
    appointmentPassed: booking.availabilitySlot.endsAt <= now,
    payment: latestPayment
      ? {
          status: latestPayment.status,
          provider: latestPayment.provider,
          refundStatus: latestPayment.refunds[0]?.status ?? null,
        }
      : null,
    canCancel,
  };
}

export class MyBookingsService {
  constructor(private readonly repository = new CustomerAuthRepository()) {}

  async list(email: string) {
    const now = new Date();
    const bookings = await this.repository.listCustomerBookings(email, now);
    return bookings.map((booking) => toCustomerBooking(booking, now));
  }

  async cancel(bookingCode: string, email: string) {
    const booking = await this.repository.cancelCustomerBooking(
      bookingCode,
      email,
      new Date(),
    );
    return toCustomerBooking(booking, new Date());
  }
}
