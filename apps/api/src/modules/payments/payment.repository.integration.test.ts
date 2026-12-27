import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { config as loadEnv } from "dotenv";
import {
  BookingStatus,
  PaymentStatus,
  SlotStatus,
} from "../../generated/prisma/client";
import { PaymentConflictError } from "../../shared/app-error";
import { MockPaymentGateway } from "./mock-payment.provider";

const integrationEnabled = process.env.RUN_DB_INTEGRATION_TESTS === "1";

test(
  "payment attempts are idempotent, event-driven, and independent from booking failures",
  { skip: !integrationEnabled },
  async () => {
    loadEnv();

    const [{ PaymentRepository }, { PaymentService }, { prisma }] =
      await Promise.all([
        import("./payment.repository"),
        import("./payment.service"),
        import("../../config/prisma"),
      ]);
    const repository = new PaymentRepository();
    const fixtures: Array<{ serviceId: string; slotId: string; bookingId: string }> =
      [];

    async function createBooking(
      label: string,
      startsAt = new Date(Date.now() + 24 * 60 * 60 * 1000),
    ) {
      const suffix = randomUUID();
      const service = await prisma.service.create({
        data: {
          slug: `payment-${label}-${suffix}`,
          name: `Payment ${label} integration test`,
          description: "Temporary fixture",
          durationMinutes: 30,
          price: "12.00",
          currency: "AED",
        },
      });
      const slot = await prisma.availabilitySlot.create({
        data: {
          serviceId: service.id,
          startsAt,
          endsAt: new Date(startsAt.getTime() + 30 * 60 * 1000),
          status: SlotStatus.AVAILABLE,
        },
      });
      const booking = await prisma.booking.create({
        data: {
          availabilitySlotId: slot.id,
          customerName: "Payment Test",
          customerEmail: `payment-${suffix}@example.com`,
          amount: "12.00",
          currency: "AED",
          status: BookingStatus.PENDING_PAYMENT,
          expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        },
      });

      fixtures.push({
        serviceId: service.id,
        slotId: slot.id,
        bookingId: booking.id,
      });
      return booking;
    }

    try {
      const successBooking = await createBooking("success");
      const successService = new PaymentService(
        repository,
        new MockPaymentGateway("SUCCESS"),
      );
      const successInput = {
        bookingCode: successBooking.bookingCode,
        provider: "MOCK" as const,
        outcome: "SUCCESS" as const,
      };
      const firstAttempt = await successService.start(
        successInput,
        "success-request-001",
      );
      const replay = await successService.start(
        successInput,
        "success-request-001",
      );

      assert.equal(firstAttempt.payment.status, PaymentStatus.SUCCEEDED);
      assert.equal(replay.payment.id, firstAttempt.payment.id);
      assert.equal(replay.created, false);
      assert.equal(
        (
          await successService.getLatestByBookingCode(
            successBooking.bookingCode,
          )
        )?.id,
        firstAttempt.payment.id,
      );
      await assert.rejects(
        successService.start(
          { ...successInput, outcome: "FAILURE" },
          "success-request-001",
        ),
        PaymentConflictError,
      );
      assert.equal(
        (
          await prisma.booking.findUniqueOrThrow({
            where: { id: successBooking.id },
          })
        ).status,
        BookingStatus.CONFIRMED,
      );

      const delayedBooking = await createBooking("delayed");
      const delayedService = new PaymentService(
        repository,
        new MockPaymentGateway("DELAYED"),
      );
      const delayed = await delayedService.start(
        {
          bookingCode: delayedBooking.bookingCode,
          provider: "MOCK",
          outcome: "DELAYED",
        },
        "delayed-request-001",
      );
      assert.equal(delayed.payment.status, PaymentStatus.PROCESSING);

      const event = await new MockPaymentGateway().verifyAndParseEvent({
        eventId: `event_${delayed.payment.id}`,
        providerReference: `mock_${delayed.payment.id}`,
        status: "SUCCEEDED",
      }, { headers: {} });
      const delayedSlot = await prisma.booking.findUniqueOrThrow({
        where: { id: delayedBooking.id },
        select: { availabilitySlotId: true },
      });
      await prisma.availabilitySlot.update({
        where: { id: delayedSlot.availabilitySlotId },
        data: { startsAt: new Date(Date.now() - 60 * 1000) },
      });
      const completed = await delayedService.handleProviderEvent(event);
      const duplicate = await delayedService.handleProviderEvent(event);

      assert.equal(completed.status, PaymentStatus.SUCCEEDED);
      assert.equal(duplicate.status, PaymentStatus.SUCCEEDED);
      assert.equal(
        (
          await prisma.booking.findUniqueOrThrow({
            where: { id: delayedBooking.id },
          })
        ).status,
        BookingStatus.EXPIRED,
      );
      assert.equal(
        await prisma.paymentEvent.count({
          where: { paymentId: delayed.payment.id },
        }),
        3,
      );

      const startedBooking = await createBooking(
        "started",
        new Date(Date.now() - 60 * 1000),
      );
      await assert.rejects(
        new PaymentService(
          repository,
          new MockPaymentGateway("DELAYED"),
        ).start(
          {
            bookingCode: startedBooking.bookingCode,
            provider: "MOCK",
            outcome: "DELAYED",
          },
          "started-request-001",
        ),
        PaymentConflictError,
      );
      assert.equal(
        (
          await prisma.booking.findUniqueOrThrow({
            where: { id: startedBooking.id },
          })
        ).status,
        BookingStatus.EXPIRED,
      );

      const failedBooking = await createBooking("retry");
      const failed = await new PaymentService(
        repository,
        new MockPaymentGateway("FAILURE"),
      ).start(
        {
          bookingCode: failedBooking.bookingCode,
          provider: "MOCK",
          outcome: "FAILURE",
        },
        "failure-request-001",
      );
      assert.equal(failed.payment.status, PaymentStatus.FAILED);
      assert.equal(
        (
          await prisma.booking.findUniqueOrThrow({
            where: { id: failedBooking.id },
          })
        ).status,
        BookingStatus.PENDING_PAYMENT,
      );

      const terminalScenarios = [
        ["refused", "REFUSED", PaymentStatus.REFUSED],
        ["timeout", "TIMEOUT", PaymentStatus.TIMED_OUT],
      ] as const;
      for (const [label, outcome, expectedStatus] of terminalScenarios) {
        const booking = await createBooking(label);
        const attempt = await new PaymentService(
          repository,
          new MockPaymentGateway(outcome),
        ).start(
          { bookingCode: booking.bookingCode, provider: "MOCK", outcome },
          `${label}-request-001`,
        );
        assert.equal(attempt.payment.status, expectedStatus);
        assert.equal(
          (
            await prisma.booking.findUniqueOrThrow({
              where: { id: booking.id },
            })
          ).status,
          BookingStatus.PENDING_PAYMENT,
        );
      }

      const retry = await new PaymentService(
        repository,
        new MockPaymentGateway("SUCCESS"),
      ).start(
        {
          bookingCode: failedBooking.bookingCode,
          provider: "MOCK",
          outcome: "SUCCESS",
        },
        "retry-request-001",
      );
      assert.equal(retry.payment.status, PaymentStatus.SUCCEEDED);

      const concurrentBooking = await createBooking("concurrent");
      const concurrentAttempts = await Promise.allSettled([
        new PaymentService(repository, new MockPaymentGateway("DELAYED")).start(
          {
            bookingCode: concurrentBooking.bookingCode,
            provider: "MOCK",
            outcome: "DELAYED",
          },
          "concurrent-request-001",
        ),
        new PaymentService(repository, new MockPaymentGateway("DELAYED")).start(
          {
            bookingCode: concurrentBooking.bookingCode,
            provider: "MOCK",
            outcome: "DELAYED",
          },
          "concurrent-request-002",
        ),
      ]);

      assert.equal(
        concurrentAttempts.filter((attempt) => attempt.status === "fulfilled")
          .length,
        1,
      );
      const rejected = concurrentAttempts.find(
        (attempt) => attempt.status === "rejected",
      );
      assert.ok(rejected && rejected.status === "rejected");
      assert.ok(rejected.reason instanceof PaymentConflictError);
    } finally {
      for (const fixture of fixtures) {
        const payments = await prisma.payment.findMany({
          where: { bookingId: fixture.bookingId },
          select: { id: true },
        });
        const paymentIds = payments.map((payment) => payment.id);
        await prisma.paymentEvent.deleteMany({
          where: { paymentId: { in: paymentIds } },
        });
        await prisma.payment.deleteMany({
          where: { bookingId: fixture.bookingId },
        });
        await prisma.booking.delete({ where: { id: fixture.bookingId } });
        await prisma.availabilitySlot.delete({ where: { id: fixture.slotId } });
        await prisma.service.delete({ where: { id: fixture.serviceId } });
      }

      await prisma.$disconnect();
    }
  },
);
