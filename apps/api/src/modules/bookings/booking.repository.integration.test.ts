import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  BookingStatus,
  Prisma,
  PrismaClient,
  SlotStatus,
} from "../../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { BookingConflictError } from "../../shared/app-error";
import { BookingRepository } from "./booking.repository";

const connectionString = process.env.DATABASE_URL;
const integrationEnabled = process.env.RUN_DB_INTEGRATION_TESTS === "1";
const prisma = connectionString
  ? new PrismaClient({ adapter: new PrismaPg({ connectionString }) })
  : null;

test(
  "only one concurrent request can reserve an availability slot",
  { skip: !integrationEnabled },
  async () => {
    assert.ok(prisma, "DATABASE_URL is required for the race-condition test.");

    const slug = `booking-race-test-${randomUUID()}`;
    const service = await prisma.service.create({
      data: {
        slug,
        name: "Booking race integration test",
        description: "Temporary fixture",
        durationMinutes: 30,
        price: new Prisma.Decimal("1.00"),
        currency: "AED",
      },
    });
    const startsAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const slot = await prisma.availabilitySlot.create({
      data: {
        serviceId: service.id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 30 * 60 * 1000),
        status: SlotStatus.AVAILABLE,
      },
    });

    try {
      const repository = new BookingRepository();
      const request = {
        availabilitySlotId: slot.id,
        customerName: "Race Test",
        customerEmail: "race-test@example.com",
      };

      const results = await Promise.allSettled([
        repository.createPending(request, new Date()),
        repository.createPending(request, new Date()),
      ]);

      assert.equal(
        results.filter((result) => result.status === "fulfilled").length,
        1,
      );
      const rejected = results.find(
        (result) => result.status === "rejected",
      );
      assert.ok(rejected && rejected.status === "rejected");
      assert.ok(rejected.reason instanceof BookingConflictError);

      const winner = results.find(
        (result) => result.status === "fulfilled",
      );
      assert.ok(winner && winner.status === "fulfilled");
      await prisma.booking.update({
        where: { id: winner.value.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });

      const replacement = await repository.createPending(request, new Date());
      assert.equal(replacement.status, BookingStatus.PENDING_PAYMENT);
      const expiredBooking = await prisma.booking.findUnique({
        where: { id: winner.value.id },
        select: { status: true },
      });
      assert.equal(expiredBooking?.status, BookingStatus.EXPIRED);

      const activeBookings = await prisma.booking.count({
        where: {
          availabilitySlotId: slot.id,
          status: {
            in: [BookingStatus.PENDING_PAYMENT, BookingStatus.CONFIRMED],
          },
        },
      });
      assert.equal(activeBookings, 1);
    } finally {
      await prisma.booking.deleteMany({
        where: { availabilitySlotId: slot.id },
      });
      await prisma.availabilitySlot.delete({ where: { id: slot.id } });
      await prisma.service.delete({ where: { id: service.id } });
    }
  },
);

test("closes the integration Prisma client", async () => {
  if (prisma && integrationEnabled) {
    await prisma.$disconnect();
  }
});
