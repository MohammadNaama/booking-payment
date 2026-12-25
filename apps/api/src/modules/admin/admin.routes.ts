import { Router } from "express";
import {
  clearAdminSessionCookie,
  requireAdminSession,
  requireTrustedAdminOrigin,
  setAdminSessionCookie,
  verifyAdminCredentials,
} from "./admin-auth";
import { parseAdminLoginDto } from "./admin-auth.dto";
import {
  parseCreateServiceDto,
  parseCreateSlotDto,
  parseUpdateServiceDto,
  parseUpdateSlotDto,
} from "./admin.dto";
import { AdminService } from "./admin.service";
import { AppError } from "../../shared/app-error";

const router = Router();
const adminService = new AdminService();

router.use((_request, response, next) => {
  response.setHeader("Cache-Control", "no-store");
  next();
});

router.post("/auth/login", requireTrustedAdminOrigin, (request, response) => {
  const credentials = parseAdminLoginDto(request.body);
  if (!verifyAdminCredentials(credentials.username, credentials.password)) {
    throw new AppError(401, "The administrator credentials are incorrect.");
  }

  setAdminSessionCookie(response);
  response.setHeader("Cache-Control", "no-store");
  response.json({ success: true, data: { authenticated: true } });
});

router.get("/auth/session", requireAdminSession, (_request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.json({ success: true, data: { authenticated: true } });
});

router.post("/auth/logout", requireTrustedAdminOrigin, (_request, response) => {
  clearAdminSessionCookie(response);
  response.json({ success: true, data: { authenticated: false } });
});

router.use(requireAdminSession);
router.use((request, _response, next) => {
  if (["POST", "PATCH", "PUT", "DELETE"].includes(request.method)) {
    requireTrustedAdminOrigin(request, _response, next);
    return;
  }
  next();
});

router.get("/services", async (_request, response) => {
  const services = await adminService.listServices();
  response.json({ success: true, data: services });
});

router.post("/services", async (request, response) => {
  const service = await adminService.createService(
    parseCreateServiceDto(request.body),
  );
  response.status(201).json({ success: true, data: service });
});

router.patch("/services/:serviceId", async (request, response) => {
  const service = await adminService.updateService(
    request.params.serviceId,
    parseUpdateServiceDto(request.body),
  );
  response.json({ success: true, data: service });
});

router.delete("/services/:serviceId", async (request, response) => {
  const service = await adminService.archiveService(request.params.serviceId);
  response.json({ success: true, data: service });
});

router.get("/services/:serviceId/slots", async (request, response) => {
  const slots = await adminService.listSlots(
    request.params.serviceId,
    request.query,
  );
  response.json({ success: true, data: slots });
});

router.post("/services/:serviceId/slots", async (request, response) => {
  const slot = await adminService.createSlot(
    request.params.serviceId,
    parseCreateSlotDto(request.body),
  );
  response.status(201).json({ success: true, data: slot });
});

router.patch(
  "/services/:serviceId/slots/:slotId",
  async (request, response) => {
    const slot = await adminService.updateSlot(
      request.params.serviceId,
      request.params.slotId,
      parseUpdateSlotDto(request.body),
    );
    response.json({ success: true, data: slot });
  },
);

router.delete(
  "/services/:serviceId/slots/:slotId",
  async (request, response) => {
    await adminService.deleteSlot(
      request.params.serviceId,
      request.params.slotId,
    );
    response.json({ success: true, data: { deleted: true } });
  },
);

export { router as adminRouter };
