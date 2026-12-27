import {
  BookingStatus,
  PaymentStatus,
  Prisma,
} from "../../generated/prisma/client";
import { prisma } from "../../config/prisma";
import { AppError, NotFoundError } from "../../shared/app-error";
import {
  CUSTOMER_SESSION_DURATION_DAYS,
  OTP_EMAIL_LIMIT_PER_HOUR,
  OTP_IP_LIMIT_PER_HOUR,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_DELAY_SECONDS,
  constantTimeDigestEqual,
  hashOtpCode,
  hashSessionToken,
} from "./customer-auth.crypto";

export type CreateOtpChallengeInput = {
  id: string;
  email: string;
  emailDigest: string;
  ipDigest: string;
  codeHash: string;
  now: Date;
  expiresAt: Date;
  resendAfter: Date;
};

export type CreateOtpChallengeResult =
  | { status: "created" }
  | { status: "no-bookings" }
  | { status: "cooldown"; retryAfterSeconds: number }
  | { status: "rate-limited" };

export type VerifyOtpResult =
  | { status: "verified"; email: string }
  | { status: "invalid" }
  | { status: "expired" }
  | { status: "attempts-exceeded" };

const adminBookingInclude = {
  availabilitySlot: { include: { service: true } },
  payments: {
    orderBy: { createdAt: "desc" as const },
    take: 1,
    select: {
      status: true,
      provider: true,
      refunds: {
        orderBy: { createdAt: "desc" as const },
        take: 1,
        select: { status: true },
      },
    },
  },
} satisfies Prisma.BookingInclude;

export type CustomerBookingRecord = Prisma.BookingGetPayload<{
  include: typeof adminBookingInclude;
}>;

function mapTransactionConflict(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2034"
  ) {
    throw new AppError(
      409,
      "The verification request changed while processing. Please try again.",
    );
  }

  throw error;
}

export class CustomerAuthRepository {
  async createOtpChallenge(
    input: CreateOtpChallengeInput,
  ): Promise<CreateOtpChallengeResult> {
    try {
      return await prisma.$transaction(
        async (transaction) => {
          const windowStart = new Date(
            input.now.getTime() - 60 * 60 * 1000,
          );
          await transaction.customerAuthRequest.deleteMany({
            where: { createdAt: { lt: windowStart } },
          });
          await transaction.customerOtpChallenge.deleteMany({
            where: {
              createdAt: {
                lt: new Date(input.now.getTime() - 24 * 60 * 60 * 1000),
              },
            },
          });

          const [emailRequests, ipRequests] = await Promise.all([
            transaction.customerAuthRequest.count({
              where: {
                emailDigest: input.emailDigest,
                createdAt: { gte: windowStart },
              },
            }),
            transaction.customerAuthRequest.count({
              where: {
                ipDigest: input.ipDigest,
                createdAt: { gte: windowStart },
              },
            }),
          ]);

          if (ipRequests >= OTP_IP_LIMIT_PER_HOUR) {
            return { status: "rate-limited" as const };
          }
          if (emailRequests >= OTP_EMAIL_LIMIT_PER_HOUR) {
            return { status: "no-bookings" as const };
          }

          await transaction.customerAuthRequest.create({
            data: {
              emailDigest: input.emailDigest,
              ipDigest: input.ipDigest,
              createdAt: input.now,
            },
          });

          const latestChallenge =
            await transaction.customerOtpChallenge.findFirst({
              where: { emailDigest: input.emailDigest },
              orderBy: { createdAt: "desc" },
              select: { resendAfter: true },
            });
          if (latestChallenge && latestChallenge.resendAfter > input.now) {
            return {
              status: "cooldown" as const,
              retryAfterSeconds: Math.ceil(
                (latestChallenge.resendAfter.getTime() - input.now.getTime()) /
                  1000,
              ),
            };
          }

          const booking = await transaction.booking.findFirst({
            where: { customerEmail: input.email },
            select: { id: true },
          });
          if (!booking) {
            return { status: "no-bookings" as const };
          }

          await transaction.customerOtpChallenge.updateMany({
            where: {
              emailDigest: input.emailDigest,
              consumedAt: null,
              invalidatedAt: null,
            },
            data: { invalidatedAt: input.now },
          });
          await transaction.customerOtpChallenge.create({
            data: {
              id: input.id,
              email: input.email,
              emailDigest: input.emailDigest,
              ipDigest: input.ipDigest,
              codeHash: input.codeHash,
              expiresAt: input.expiresAt,
              resendAfter: input.resendAfter,
              createdAt: input.now,
            },
          });
          return { status: "created" as const };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      mapTransactionConflict(error);
    }
  }

  async verifyOtp(
    emailDigest: string,
    email: string,
    code: string,
    sessionToken: string,
    now: Date,
  ): Promise<VerifyOtpResult> {
    try {
      return await prisma.$transaction(
        async (transaction) => {
          const challenge =
            await transaction.customerOtpChallenge.findFirst({
              where: { emailDigest },
              orderBy: { createdAt: "desc" },
            });
          if (
            !challenge ||
            challenge.consumedAt ||
            challenge.invalidatedAt
          ) {
            return { status: "invalid" as const };
          }

          if (challenge.expiresAt <= now) {
            await transaction.customerOtpChallenge.update({
              where: { id: challenge.id },
              data: { invalidatedAt: now },
            });
            return { status: "expired" as const };
          }

          if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
            return { status: "attempts-exceeded" as const };
          }

          const expectedHash = hashOtpCode(challenge.id, email, code);
          if (!constantTimeDigestEqual(challenge.codeHash, expectedHash)) {
            const attempts = challenge.attempts + 1;
            await transaction.customerOtpChallenge.updateMany({
              where: {
                id: challenge.id,
                attempts: challenge.attempts,
                consumedAt: null,
                invalidatedAt: null,
              },
              data: {
                attempts,
                ...(attempts >= OTP_MAX_ATTEMPTS
                  ? { invalidatedAt: now }
                  : {}),
              },
            });
            return {
              status:
                attempts >= OTP_MAX_ATTEMPTS
                  ? ("attempts-exceeded" as const)
                  : ("invalid" as const),
            };
          }

          const consumed = await transaction.customerOtpChallenge.updateMany({
            where: {
              id: challenge.id,
              attempts: challenge.attempts,
              consumedAt: null,
              invalidatedAt: null,
              expiresAt: { gt: now },
            },
            data: { consumedAt: now },
          });
          if (consumed.count !== 1) {
            return { status: "invalid" as const };
          }

          await transaction.customerSession.create({
            data: {
              email: challenge.email,
              tokenHash: hashSessionToken(sessionToken),
              expiresAt: new Date(
                now.getTime() +
                  CUSTOMER_SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000,
              ),
            },
          });
          return { status: "verified" as const, email: challenge.email };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      mapTransactionConflict(error);
    }
  }

  async findActiveSession(token: string, now: Date) {
    const session = await prisma.customerSession.findUnique({
      where: { tokenHash: hashSessionToken(token) },
      select: { email: true, expiresAt: true, revokedAt: true },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= now
    ) {
      return null;
    }

    return { email: session.email, expiresAt: session.expiresAt };
  }

  async revokeSession(token: string, now: Date) {
    await prisma.customerSession.updateMany({
      where: {
        tokenHash: hashSessionToken(token),
        revokedAt: null,
      },
      data: { revokedAt: now },
    });
  }

  async listCustomerBookings(email: string, now: Date) {
    await prisma.booking.updateMany({
      where: {
        customerEmail: email,
        status: BookingStatus.PENDING_PAYMENT,
        OR: [
          { expiresAt: { lte: now } },
          { availabilitySlot: { startsAt: { lte: now } } },
        ],
      },
      data: { status: BookingStatus.EXPIRED },
    });

    return prisma.booking.findMany({
      where: { customerEmail: email },
      include: adminBookingInclude,
      orderBy: [
        { availabilitySlot: { startsAt: "desc" } },
        { createdAt: "desc" },
      ],
    });
  }

  async cancelCustomerBooking(bookingCode: string, email: string, now: Date) {
    try {
      return await prisma.$transaction(
        async (transaction) => {
          const booking = await transaction.booking.findFirst({
            where: { bookingCode, customerEmail: email },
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
            booking.status === BookingStatus.PENDING_PAYMENT &&
            (booking.expiresAt !== null && booking.expiresAt <= now ||
              booking.availabilitySlot.startsAt <= now)
          ) {
            throw new AppError(
              409,
              "This booking has expired and can no longer be cancelled.",
            );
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

          const updated = await transaction.booking.updateMany({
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
          if (updated.count !== 1) {
            throw new AppError(
              409,
              "The booking changed and can no longer be cancelled.",
            );
          }

          return transaction.booking.findUniqueOrThrow({
            where: { id: booking.id },
            include: adminBookingInclude,
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      mapTransactionConflict(error);
    }
  }
}
