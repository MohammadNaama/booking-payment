import { Router } from "express";
import { ServicesService } from "./services.service";

const router = Router();
const servicesService = new ServicesService();

router.get("/", async (_request, response) => {
  const services = await servicesService.list();
  response.json({ success: true, data: services });
});

router.get("/:serviceId/slots", async (request, response) => {
  const slots = await servicesService.listAvailableSlots(
    request.params.serviceId,
    request.query,
  );
  response.json({ success: true, data: slots });
});

export { router as servicesRouter };
