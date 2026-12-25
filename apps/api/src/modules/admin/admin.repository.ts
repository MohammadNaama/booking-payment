import {
  Prisma,
  SlotStatus,
} from "../../generated/prisma/client";
import { prisma } from "../../config/prisma";
import { ConflictError, NotFoundError } from "../../shared/app-error";
import type { ServiceInput, SlotInput } from "./admin.dto";

const serviceConflict = () =>
  new ConflictError("A service with this slug already exists.");
const slotConflict = () =>
  new ConflictError("An appointment already exists at this start time.");
const linkedSlotConflict = () =>
  new ConflictError(
    "This appointment has booking history and cannot be changed or deleted.",
  );

function prismaConflictCode(error: unknown): string | undefined {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    !["P2002", "P2034"].includes(error.code)
  ) {
    return undefined;
  }

  return error.code;
}

function mapServiceError(error: unknown): never {
  const conflictCode = prismaConflictCode(error);
  if (conflictCode === "P2002") {
    throw serviceConflict();
  }
  if (conflictCode === "P2034") {
    throw new ConflictError(
      "The service changed concurrently. Refresh and retry.",
    );
  }
  throw error;
}

function mapSlotError(error: unknown): never {
  const conflictCode = prismaConflictCode(error);
  if (conflictCode === "P2002") {
    throw slotConflict();
  }
  if (conflictCode === "P2034") {
    throw new ConflictError(
      "The appointment changed concurrently. Refresh and retry.",
    );
  }
  throw error;
}

export class AdminRepository {
  listServices() {
    return prisma.service.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      include: { _count: { select: { slots: true } } },
    });
  }

  async createService(input: ServiceInput) {
    try {
      return await prisma.service.create({
        data: {
          ...input,
          price: new Prisma.Decimal(input.price),
        },
        include: { _count: { select: { slots: true } } },
      });
    } catch (error) {
      mapServiceError(error);
    }
  }

  async updateService(id: string, input: ServiceInput) {
    try {
      return await prisma.service.update({
        where: { id },
        data: {
          ...input,
          price: new Prisma.Decimal(input.price),
        },
        include: { _count: { select: { slots: true } } },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2025"
      ) {
        throw new NotFoundError("The requested service was not found.");
      }
      mapServiceError(error);
    }
  }

  async archiveService(id: string) {
    const result = await prisma.service.updateMany({
      where: { id },
      data: { isActive: false },
    });
    if (result.count === 0) {
      throw new NotFoundError("The requested service was not found.");
    }
    return prisma.service.findUniqueOrThrow({
      where: { id },
      include: { _count: { select: { slots: true } } },
    });
  }

  async listSlots(serviceId: string, from: Date, to: Date) {
    const service = await prisma.service.findUnique({
      where: { id: serviceId },
      select: { id: true },
    });
    if (!service) {
      throw new NotFoundError("The requested service was not found.");
    }

    return prisma.availabilitySlot.findMany({
      where: {
        serviceId,
        startsAt: { gte: from, lte: to },
      },
      orderBy: { startsAt: "asc" },
      include: { _count: { select: { bookings: true } } },
    });
  }

  async createSlot(serviceId: string, input: SlotInput) {
    const service = await prisma.service.findUnique({
      where: { id: serviceId },
      select: { id: true, durationMinutes: true },
    });
    if (!service) {
      throw new NotFoundError("The requested service was not found.");
    }

    try {
      return await prisma.availabilitySlot.create({
        data: {
          serviceId,
          startsAt: input.startsAt,
          endsAt: new Date(
            input.startsAt.getTime() + service.durationMinutes * 60 * 1000,
          ),
          status: input.status,
        },
        include: { _count: { select: { bookings: true } } },
      });
    } catch (error) {
      mapSlotError(error);
    }
  }

  async updateSlot(serviceId: string, slotId: string, input: SlotInput) {
    try {
      return await prisma.$transaction(
        async (transaction) => {
          const slot = await transaction.availabilitySlot.findFirst({
            where: { id: slotId, serviceId },
            include: { _count: { select: { bookings: true } } },
          });
          if (!slot) {
            throw new NotFoundError("The requested appointment was not found.");
          }
          if (slot._count.bookings > 0) {
            throw linkedSlotConflict();
          }

          const service = await transaction.service.findUnique({
            where: { id: serviceId },
            select: { durationMinutes: true },
          });
          if (!service) {
            throw new NotFoundError("The requested service was not found.");
          }

          return transaction.availabilitySlot.update({
            where: { id: slotId },
            data: {
              startsAt: input.startsAt,
              endsAt: new Date(
                input.startsAt.getTime() + service.durationMinutes * 60 * 1000,
              ),
              status: input.status,
            },
            include: { _count: { select: { bookings: true } } },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      mapSlotError(error);
    }
  }

  async deleteSlot(serviceId: string, slotId: string) {
    try {
      return await prisma.$transaction(
        async (transaction) => {
          const slot = await transaction.availabilitySlot.findFirst({
            where: { id: slotId, serviceId },
            select: { id: true, bookings: { select: { id: true }, take: 1 } },
          });
          if (!slot) {
            throw new NotFoundError("The requested appointment was not found.");
          }
          if (slot.bookings.length > 0) {
            throw linkedSlotConflict();
          }

          return transaction.availabilitySlot.delete({ where: { id: slotId } });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      mapSlotError(error);
    }
  }
}

export function toAdminService(
  service: Awaited<ReturnType<AdminRepository["listServices"]>>[number],
) {
  return {
    id: service.id,
    slug: service.slug,
    name: service.name,
    description: service.description,
    durationMinutes: service.durationMinutes,
    price: service.price.toString(),
    currency: service.currency,
    isActive: service.isActive,
    appointmentCount: service._count.slots,
  };
}

export function toAdminSlot(
  slot: {
    id: string;
    serviceId: string;
    startsAt: Date;
    endsAt: Date;
    status: SlotStatus;
    _count: { bookings: number };
  },
) {
  return {
    id: slot.id,
    serviceId: slot.serviceId,
    startsAt: slot.startsAt.toISOString(),
    endsAt: slot.endsAt.toISOString(),
    status: slot.status,
    bookingCount: slot._count.bookings,
  };
}
