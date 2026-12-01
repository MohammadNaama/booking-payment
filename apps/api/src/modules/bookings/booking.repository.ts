import {
  BookingStatus,
  Prisma,
  SlotStatus,
} from "../../generated/prisma/client";
import { prisma } from "../../config/prisma";
import { BookingConflictError, NotFoundError } from "../../shared/app-error";
import type { CreateBookingDto } from "./booking.dto";

const bookingWithService = {
  availabilitySlot: { include: { service: true } },
} satisfies Prisma.BookingInclude;

export class BookingRepository {
  async createPending(input: CreateBookingDto, now: Date) {
    try {
      return await prisma.$transaction(
        async (transaction) => {
          await transaction.booking.updateMany({
            where: {
              availabilitySlotId: input.availabilitySlotId,
              status: BookingStatus.PENDING_PAYMENT,
              expiresAt: { lte: now },
            },
            data: { status: BookingStatus.EXPIRED },
          });

          const slot = await transaction.availabilitySlot.findUnique({
            where: { id: input.availabilitySlotId },
            include: { service: true },
          });

          if (
            !slot ||
            slot.status !== SlotStatus.AVAILABLE ||
            !slot.service.isActive ||
            slot.startsAt <= now
          ) {
            throw new BookingConflictError();
          }

          const existingBooking = await transaction.booking.findFirst({
            where: {
              availabilitySlotId: slot.id,
              status: {
                in: [BookingStatus.PENDING_PAYMENT, BookingStatus.CONFIRMED],
              },
            },
            select: { id: true },
          });

          if (existingBooking) {
            throw new BookingConflictError();
          }

          return transaction.booking.create({
            data: {
              availabilitySlotId: slot.id,
              customerName: input.customerName,
              customerEmail: input.customerEmail,
              customerMessage: input.customerMessage,
              amount: slot.service.price,
              currency: slot.service.currency,
              status: BookingStatus.PENDING_PAYMENT,
              expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
            },
            include: bookingWithService,
          });
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2002" || error.code === "P2034")
      ) {
        throw new BookingConflictError();
      }

      throw error;
    }
  }

  async findByCode(bookingCode: string) {
    const now = new Date();
    await prisma.booking.updateMany({
      where: {
        bookingCode,
        status: BookingStatus.PENDING_PAYMENT,
        expiresAt: { lte: now },
      },
      data: { status: BookingStatus.EXPIRED },
    });

    return prisma.booking.findUnique({
      where: { bookingCode },
      include: bookingWithService,
    });
  }

  async cancelPending(bookingCode: string, customerEmail: string, now: Date) {
    await prisma.booking.updateMany({
      where: {
        bookingCode,
        customerEmail,
        status: BookingStatus.PENDING_PAYMENT,
        expiresAt: { lte: now },
      },
      data: { status: BookingStatus.EXPIRED },
    });

    const result = await prisma.booking.updateMany({
      where: {
        bookingCode,
        customerEmail,
        status: BookingStatus.PENDING_PAYMENT,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      data: {
        status: BookingStatus.CANCELLED,
        cancelledAt: now,
      },
    });

    if (result.count === 0) {
      throw new NotFoundError(
        "No cancellable booking was found for the provided details.",
      );
    }

    return this.findByCode(bookingCode);
  }
}
