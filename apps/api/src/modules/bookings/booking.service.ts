import { BookingStatus } from "../../generated/prisma/client";
import { NotFoundError } from "../../shared/app-error";
import type { CancelBookingDto, CreateBookingDto } from "./booking.dto";
import { BookingRepository } from "./booking.repository";

type BookingRecord = NonNullable<
  Awaited<ReturnType<BookingRepository["findByCode"]>>
>;

function toBookingView(booking: BookingRecord) {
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
      id: booking.availabilitySlot.id,
      startsAt: booking.availabilitySlot.startsAt.toISOString(),
      endsAt: booking.availabilitySlot.endsAt.toISOString(),
    },
  };
}

export class BookingService {
  constructor(private readonly repository = new BookingRepository()) {}

  async create(input: CreateBookingDto) {
    const booking = await this.repository.createPending(input, new Date());
    return toBookingView(booking);
  }

  async getByCode(bookingCode: string) {
    const booking = await this.repository.findByCode(bookingCode);
    if (!booking) {
      throw new NotFoundError("The requested booking was not found.");
    }

    return toBookingView(booking);
  }

  async cancel(bookingCode: string, input: CancelBookingDto) {
    const booking = await this.repository.cancelPending(
      bookingCode,
      input.customerEmail,
      new Date(),
    );

    if (!booking || booking.status !== BookingStatus.CANCELLED) {
      throw new NotFoundError("The requested booking was not found.");
    }

    return toBookingView(booking);
  }
}
