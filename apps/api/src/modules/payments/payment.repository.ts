import {
  BookingStatus,
  PaymentEventType,
  PaymentProvider,
  PaymentStatus,
  Prisma,
} from "../../generated/prisma/client";
import { prisma } from "../../config/prisma";
import {
  NotFoundError,
  PaymentConflictError,
} from "../../shared/app-error";
import type {
  ProviderPaymentEvent,
  ProviderPaymentResult,
} from "./payment.provider";

const paymentInclude = {
  booking: {
    select: {
      bookingCode: true,
      customerName: true,
      customerEmail: true,
    },
  },
  events: { orderBy: { occurredAt: "asc" } },
} satisfies Prisma.PaymentInclude;

export type PaymentRecord = Prisma.PaymentGetPayload<{
  include: typeof paymentInclude;
}>;

export interface CreatePaymentInput {
  bookingCode: string;
  idempotencyKey: string;
  requestFingerprint: string;
  provider: PaymentProvider;
}

function isPrismaConflict(error: unknown): error is Prisma.PrismaClientKnownRequestError {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2002" || error.code === "P2034")
  );
}

function assertSameRequest(
  payment: PaymentRecord,
  input: CreatePaymentInput,
): void {
  if (
    payment.booking.bookingCode !== input.bookingCode ||
    payment.requestFingerprint !== input.requestFingerprint
  ) {
    throw new PaymentConflictError(
      "This Idempotency-Key was already used for a different payment request.",
    );
  }
}

export class PaymentRepository {
  async findBookingAmount(bookingCode: string) {
    const booking = await prisma.booking.findUnique({
      where: { bookingCode },
      select: { amount: true, currency: true },
    });

    if (!booking) {
      throw new NotFoundError("The requested booking was not found.");
    }

    return {
      amount: booking.amount.toString(),
      currency: booking.currency,
    };
  }

  async createOrGet(input: CreatePaymentInput) {
    try {
      const result = await prisma.$transaction(
        async (transaction) => {
          const existingPayment = await transaction.payment.findUnique({
            where: { idempotencyKey: input.idempotencyKey },
            include: paymentInclude,
          });

          if (existingPayment) {
            assertSameRequest(existingPayment, input);
            return {
              kind: "payment" as const,
              payment: existingPayment,
              created: false,
            };
          }

          const booking = await transaction.booking.findUnique({
            where: { bookingCode: input.bookingCode },
            include: { availabilitySlot: { select: { startsAt: true } } },
          });

          if (!booking) {
            throw new NotFoundError("The requested booking was not found.");
          }

          const now = new Date();
          const appointmentHasStarted = booking.availabilitySlot.startsAt <= now;
          if (
            booking.status !== BookingStatus.PENDING_PAYMENT ||
            (booking.expiresAt !== null && booking.expiresAt <= now) ||
            appointmentHasStarted
          ) {
            if (
              booking.status === BookingStatus.PENDING_PAYMENT &&
              ((booking.expiresAt !== null && booking.expiresAt <= now) ||
                appointmentHasStarted)
            ) {
              await transaction.booking.update({
                where: { id: booking.id },
                data: { status: BookingStatus.EXPIRED },
              });
              return { kind: "expired" as const };
            }

            throw new PaymentConflictError(
              "The booking is not available for a new payment attempt.",
            );
          }

          if (booking.amount.lessThanOrEqualTo(0)) {
            throw new PaymentConflictError(
              "A payment cannot be created for a booking that has no amount due.",
            );
          }

          const activePayment = await transaction.payment.findFirst({
            where: {
              bookingId: booking.id,
              status: {
                in: [PaymentStatus.INITIATED, PaymentStatus.PROCESSING],
              },
            },
            include: paymentInclude,
          });

          if (activePayment) {
            throw new PaymentConflictError(
              "A payment for this booking is already in progress.",
            );
          }

          const payment = await transaction.payment.create({
            data: {
              bookingId: booking.id,
              provider: input.provider,
              idempotencyKey: input.idempotencyKey,
              requestFingerprint: input.requestFingerprint,
              amount: booking.amount,
              currency: booking.currency,
              status: PaymentStatus.INITIATED,
              events: {
                create: {
                  provider: input.provider,
                  type: PaymentEventType.PAYMENT_CREATED,
                  message: "An educational payment attempt was created.",
                },
              },
            },
            include: paymentInclude,
          });

          return { kind: "payment" as const, payment, created: true };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      if (result.kind === "expired") {
        throw new PaymentConflictError("The booking has expired.");
      }

      return result;
    } catch (error) {
      if (!isPrismaConflict(error)) {
        throw error;
      }

      const existingPayment = await prisma.payment.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: paymentInclude,
      });

      if (existingPayment) {
        assertSameRequest(existingPayment, input);
        return { payment: existingPayment, created: false };
      }

      throw new PaymentConflictError(
        "Another payment is in progress or the attempt conflicted. Try again.",
      );
    }
  }

  async findById(paymentId: string): Promise<PaymentRecord | null> {
    return prisma.payment.findUnique({
      where: { id: paymentId },
      include: paymentInclude,
    });
  }

  async findLatestByBookingCode(
    bookingCode: string,
  ): Promise<PaymentRecord | null> {
    return prisma.payment.findFirst({
      where: { booking: { bookingCode } },
      orderBy: { createdAt: "desc" },
      include: paymentInclude,
    });
  }

  async findByProviderReference(
    provider: PaymentProvider,
    providerReference: string,
  ): Promise<PaymentRecord | null> {
    return prisma.payment.findUnique({
      where: {
        provider_providerReference: { provider, providerReference },
      },
      include: paymentInclude,
    });
  }

  async applyProviderResult(
    paymentId: string,
    event: ProviderPaymentResult | ProviderPaymentEvent,
  ): Promise<PaymentRecord> {
    try {
      return await prisma.$transaction(
        async (transaction) => {
          const payment = await transaction.payment.findUnique({
            where: { id: paymentId },
            include: paymentInclude,
          });

          if (!payment) {
            throw new NotFoundError("The requested payment was not found.");
          }

          if (payment.provider !== event.provider) {
            throw new PaymentConflictError(
              "The payment event provider does not match the payment provider.",
            );
          }

          const duplicateEvent = await transaction.paymentEvent.findUnique({
            where: {
              provider_providerEventId: {
                provider: event.provider,
                providerEventId: event.eventId,
              },
            },
          });

          if (duplicateEvent) {
            return payment;
          }

          if (
            payment.providerReference &&
            payment.providerReference !== event.providerReference
          ) {
            throw new PaymentConflictError(
              "The payment reference does not match the recorded payment.",
            );
          }

          if (
            payment.status !== PaymentStatus.INITIATED &&
            payment.status !== PaymentStatus.PROCESSING
          ) {
            return payment;
          }

          const eventType = paymentEventType(event.status);
          let message = event.message;

          if (event.status === PaymentStatus.SUCCEEDED) {
            const now = new Date();
            const confirmed = await transaction.booking.updateMany({
              where: {
                id: payment.bookingId,
                status: BookingStatus.PENDING_PAYMENT,
                OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
                availabilitySlot: { startsAt: { gt: now } },
              },
              data: {
                status: BookingStatus.CONFIRMED,
                expiresAt: null,
              },
            });

            if (confirmed.count === 0) {
              await transaction.booking.updateMany({
                where: {
                  id: payment.bookingId,
                  status: BookingStatus.PENDING_PAYMENT,
                  OR: [
                    { expiresAt: { lte: now } },
                    { availabilitySlot: { startsAt: { lte: now } } },
                  ],
                },
                data: { status: BookingStatus.EXPIRED },
              });
              const booking = await transaction.booking.findUnique({
                where: { id: payment.bookingId },
                select: { status: true },
              });

              if (booking?.status !== BookingStatus.CONFIRMED) {
                message =
                  "The test payment succeeded, but the booking is no longer active and requires review.";
              }
            }
          }

          await transaction.payment.update({
            where: { id: payment.id },
            data: {
              providerReference: event.providerReference,
              ...("checkoutUrl" in event && event.checkoutUrl !== undefined
                ? { checkoutUrl: event.checkoutUrl }
                : {}),
              status: event.status,
              ...(event.status === PaymentStatus.SUCCEEDED
                ? { paidAt: new Date() }
                : {}),
            },
          });

          await transaction.paymentEvent.create({
            data: {
              paymentId: payment.id,
              provider: event.provider,
              providerEventId: event.eventId,
              type: eventType,
              message,
            },
          });

          const updatedPayment = await transaction.payment.findUnique({
            where: { id: payment.id },
            include: paymentInclude,
          });

          if (!updatedPayment) {
            throw new NotFoundError("The requested payment was not found.");
          }

          return updatedPayment;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (!isPrismaConflict(error)) {
        throw error;
      }

      const currentPayment = await this.findById(paymentId);
      if (currentPayment) {
        const duplicateEvent = currentPayment.events.some(
          (paymentEvent) =>
            paymentEvent.provider === event.provider &&
            paymentEvent.providerEventId === event.eventId,
        );
        if (duplicateEvent) {
          return currentPayment;
        }
      }

      throw new PaymentConflictError(
        "The payment status update conflicted. Resend the provider event.",
      );
    }
  }
}

function paymentEventType(status: PaymentStatus): PaymentEventType {
  switch (status) {
    case PaymentStatus.PROCESSING:
      return PaymentEventType.PAYMENT_PROCESSING;
    case PaymentStatus.SUCCEEDED:
      return PaymentEventType.PAYMENT_SUCCEEDED;
    case PaymentStatus.FAILED:
      return PaymentEventType.PAYMENT_FAILED;
    case PaymentStatus.REFUSED:
      return PaymentEventType.PAYMENT_REFUSED;
    case PaymentStatus.TIMED_OUT:
      return PaymentEventType.PAYMENT_TIMED_OUT;
    default:
      throw new PaymentConflictError("The payment status cannot be updated.");
  }
}
