import { AdminRepository, toAdminService, toAdminSlot } from "./admin.repository";
import { parseSlotRangeQuery, type ServiceInput, type SlotInput } from "./admin.dto";

export class AdminService {
  constructor(private readonly repository = new AdminRepository()) {}

  async listServices() {
    const services = await this.repository.listServices();
    return services.map(toAdminService);
  }

  async createService(input: ServiceInput) {
    const service = await this.repository.createService(input);
    return toAdminService(service);
  }

  async updateService(id: string, input: ServiceInput) {
    const service = await this.repository.updateService(id, input);
    return toAdminService(service);
  }

  async archiveService(id: string) {
    const service = await this.repository.archiveService(id);
    return toAdminService(service);
  }

  async listSlots(serviceId: string, query: Record<string, unknown>) {
    const { from, to } = parseSlotRangeQuery(query);
    const slots = await this.repository.listSlots(serviceId, from, to);
    return slots.map(toAdminSlot);
  }

  async createSlot(serviceId: string, input: SlotInput) {
    return toAdminSlot(await this.repository.createSlot(serviceId, input));
  }

  async updateSlot(serviceId: string, slotId: string, input: SlotInput) {
    return toAdminSlot(
      await this.repository.updateSlot(serviceId, slotId, input),
    );
  }

  async deleteSlot(serviceId: string, slotId: string) {
    await this.repository.deleteSlot(serviceId, slotId);
  }
}
