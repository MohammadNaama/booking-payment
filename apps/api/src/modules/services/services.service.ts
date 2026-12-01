import { NotFoundError, ValidationError } from "../../shared/app-error";
import { ServicesRepository } from "./services.repository";

const MAX_RANGE_DAYS = 31;

function parseDate(value: unknown, _fieldName: string): Date | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "string" || value.trim() === "") {
    throw new ValidationError("The requested date is invalid.");
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new ValidationError("The requested date is invalid.");
  }

  return parsed;
}

export class ServicesService {
  constructor(private readonly repository = new ServicesRepository()) {}

  async list() {
    const services = await this.repository.findActiveServices();

    return services.map((service) => ({
      ...service,
      price: service.price.toString(),
    }));
  }

  async listAvailableSlots(
    serviceId: string,
    query: Record<string, unknown>,
  ) {
    const service = await this.repository.findActiveService(serviceId);
    if (!service) {
      throw new NotFoundError("The requested service was not found.");
    }

    const now = new Date();
    const from = parseDate(query.from, "from") ?? now;
    const to =
      parseDate(query.to, "to") ??
      new Date(from.getTime() + MAX_RANGE_DAYS * 24 * 60 * 60 * 1000);

    if (
      to <= from ||
      to.getTime() - from.getTime() > MAX_RANGE_DAYS * 24 * 60 * 60 * 1000
    ) {
      throw new ValidationError("The requested date range must not exceed 31 days.");
    }

    const slots = await this.repository.findAvailableSlots(
      serviceId,
      from,
      to,
      now,
    );

    return slots.map((slot) => ({
      id: slot.id,
      startsAt: slot.startsAt.toISOString(),
      endsAt: slot.endsAt.toISOString(),
    }));
  }
}
