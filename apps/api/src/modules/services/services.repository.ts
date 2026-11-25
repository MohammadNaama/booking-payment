import {
  BookingStatus,
  SlotStatus,
} from "../../generated/prisma/client";
import { prisma } from "../../config/prisma";

export class ServicesRepository {
  findActiveServices() {
    return prisma.service.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        durationMinutes: true,
        price: true,
        currency: true,
      },
    });
  }

  findActiveService(id: string) {
    return prisma.service.findFirst({
      where: { id, isActive: true },
      select: { id: true },
    });
  }

  findAvailableSlots(serviceId: string, from: Date, to: Date, now: Date) {
    return prisma.availabilitySlot.findMany({
      where: {
        serviceId,
        status: SlotStatus.AVAILABLE,
        startsAt: { gt: now, gte: from, lte: to },
        bookings: {
          none: {
            OR: [
              { status: BookingStatus.CONFIRMED },
              {
                status: BookingStatus.PENDING_PAYMENT,
                OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
              },
            ],
          },
        },
      },
      orderBy: { startsAt: "asc" },
      select: { id: true, startsAt: true, endsAt: true },
    });
  }
}
