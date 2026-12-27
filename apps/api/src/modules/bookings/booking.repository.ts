import {
  BookingStatus,
  PaymentStatus,
  Prisma,
  SlotStatus,
} from "../../generated/prisma/client";
import { prisma } from "../../config/prisma";
import {
  AppError,
  BookingConflictError,
  NotFoundError,
} from "../../shared/app-error";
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
        OR: [
          { expiresAt: { lte: now } },
          { availabilitySlot: { startsAt: { lte: now } } },
        ],
      },
      data: { status: BookingStatus.EXPIRED },
    });

    try {
      return await prisma.$transaction(
        async (transaction) => {
          const booking = await transaction.booking.findFirst({
            where: { bookingCode, customerEmail },
            include: {
              availabilitySlot: true,
              payments: {
                where: {
                  status: {
                    in: [PaymentStatus.INITIATED, PaymentStatus.PROCESSING],
                  },
                },
                select: { id: true },
                take: 1,
              },
            },
          });
          if (!booking) {
            throw new NotFoundError("The requested booking was not found.");
          }
          if (
            booking.status !== BookingStatus.PENDING_PAYMENT ||
            booking.availabilitySlot.startsAt <= now
          ) {
            throw new AppError(
              409,
              "Only upcoming bookings awaiting payment can be cancelled online.",
            );
          }
          if (booking.payments.length > 0) {
            throw new AppError(
              409,
              "This booking has a payment in progress and cannot be cancelled yet.",
            );
          }

          const result = await transaction.booking.updateMany({
            where: {
              id: booking.id,
              status: BookingStatus.PENDING_PAYMENT,
              OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
              availabilitySlot: { startsAt: { gt: now } },
              payments: {
                none: {
                  status: {
                    in: [PaymentStatus.INITIATED, PaymentStatus.PROCESSING],
                  },
                },
              },
            },
            data: { status: BookingStatus.CANCELLED, cancelledAt: now },
          });
          if (result.count !== 1) {
            throw new AppError(
              409,
              "The booking changed and can no longer be cancelled.",
            );
          }

          return transaction.booking.findUnique({
            where: { bookingCode },
            include: bookingWithService,
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034"
      ) {
        throw new BookingConflictError();
      }
      throw error;
    }
  }
}
