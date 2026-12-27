import { Router } from "express";
import { AppError, ValidationError } from "../../shared/app-error";
import {
  clearCustomerSessionCookie,
  customerEmailFromResponse,
  customerTokenFromRequest,
  requireCustomerSession,
  requireTrustedCustomerOrigin,
  setCustomerSessionCookie,
} from "./customer-auth";
import {
  parseRequestOtpDto,
  parseVerifyOtpDto,
} from "./customer-auth.dto";
import { CustomerAuthService } from "./customer-auth.service";
import { MyBookingsService } from "./my-bookings.service";

const router = Router();
const customerAuthService = new CustomerAuthService();
const myBookingsService = new MyBookingsService();

function bookingCodeFromRequest(value: string | string[]): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ValidationError("The booking code is invalid.");
  }
  return value;
}

router.use((_request, response, next) => {
  response.setHeader("Cache-Control", "no-store");
  next();
});

router.post(
  "/auth/request-code",
  requireTrustedCustomerOrigin,
  async (request, response) => {
    const { email } = parseRequestOtpDto(request.body);
    const ipAddress = request.ip ?? request.socket.remoteAddress ?? "unknown";
    const result = await customerAuthService.requestOtp(email, ipAddress);
    response.json({ success: true, data: result });
  },
);

router.post(
  "/auth/verify-code",
  requireTrustedCustomerOrigin,
  async (request, response) => {
    const { email, code } = parseVerifyOtpDto(request.body);
    const result = await customerAuthService.verifyOtp(email, code);
    setCustomerSessionCookie(response, result.sessionToken);
    response.json({
      success: true,
      data: { email: result.email, expiresInDays: result.expiresInDays },
    });
  },
);

router.get(
  "/auth/session",
  requireCustomerSession,
  async (request, response) => {
    const token = customerTokenFromRequest(request);
    if (!token) {
      throw new AppError(401, "A verified email session is required.");
    }
    const session = await customerAuthService.getSession(token);
    response.json({
      success: true,
      data: {
        authenticated: true,
        email: customerEmailFromResponse(response),
        expiresAt: session.expiresAt,
      },
    });
  },
);

router.post(
  "/auth/logout",
  requireTrustedCustomerOrigin,
  async (request, response) => {
    await customerAuthService.revokeSession(
      customerTokenFromRequest(request),
    );
    clearCustomerSessionCookie(response);
    response.json({
      success: true,
      data: { authenticated: false },
    });
  },
);

router.use(requireCustomerSession);

router.get("/", async (_request, response) => {
  const bookings = await myBookingsService.list(
    customerEmailFromResponse(response),
  );
  response.json({ success: true, data: bookings });
});

router.post(
  "/:bookingCode/cancel",
  requireTrustedCustomerOrigin,
  async (request, response) => {
    const booking = await myBookingsService.cancel(
      bookingCodeFromRequest(request.params.bookingCode),
      customerEmailFromResponse(response),
    );
    response.json({
      success: true,
      data: booking,
      message: "The booking has been cancelled.",
    });
  },
);

export { router as customerAuthRouter };
