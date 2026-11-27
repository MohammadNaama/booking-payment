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
      "مفتاح Idempotency-Key مستخدم لطلب دفع مختلف",
    );
  }
}

export class PaymentRepository {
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
          });

          if (!booking) {
            throw new NotFoundError("الحجز المطلوب غير موجود");
          }

          const now = new Date();
          if (
            booking.status !== BookingStatus.PENDING_PAYMENT ||
            (booking.expiresAt !== null && booking.expiresAt <= now)
          ) {
            if (
              booking.status === BookingStatus.PENDING_PAYMENT &&
              booking.expiresAt !== null &&
              booking.expiresAt <= now
            ) {
              await transaction.booking.update({
                where: { id: booking.id },
                data: { status: BookingStatus.EXPIRED },
              });
              return { kind: "expired" as const };
            }

            throw new PaymentConflictError(
              "الحجز غير متاح لبدء عملية دفع جديدة",
            );
          }

          if (booking.amount.lessThanOrEqualTo(0)) {
            throw new PaymentConflictError(
              "لا يمكن إنشاء دفعة لحجز لا يتطلب مبلغًا",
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
              "توجد عملية دفع قيد التنفيذ لهذا الحجز",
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
                  message: "تم إنشاء محاولة دفع تعليمية",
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
        throw new PaymentConflictError("انتهت صلاحية الحجز");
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
        "توجد عملية دفع أخرى قيد التنفيذ أو تعارضت المحاولة. أعد المحاولة",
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
            throw new NotFoundError("عملية الدفع المطلوبة غير موجودة");
          }

          if (payment.provider !== event.provider) {
            throw new PaymentConflictError(
              "مزود حدث الدفع لا يطابق مزود العملية",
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
              "مرجع الدفع لا يطابق العملية المسجلة",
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
                  expiresAt: { lte: now },
                },
                data: { status: BookingStatus.EXPIRED },
              });
              const booking = await transaction.booking.findUnique({
                where: { id: payment.bookingId },
                select: { status: true },
              });

              if (booking?.status !== BookingStatus.CONFIRMED) {
                message =
                  "نجح الدفع التجريبي لكن الحجز لم يعد نشطًا؛ يلزم التعامل مع الحالة";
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
            throw new NotFoundError("عملية الدفع المطلوبة غير موجودة");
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
        "تعارض تحديث حالة الدفع. أعد إرسال حدث المزود",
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
      throw new PaymentConflictError("حالة الدفع غير قابلة للتحديث");
  }
}
