import { Router } from "express";
import { ValidationError } from "../../shared/app-error";
import { parseCreateBookingDto } from "./booking.dto";
import { BookingService } from "./booking.service";
import {
  customerEmailFromResponse,
  requireCustomerSession,
  requireTrustedCustomerOrigin,
} from "../customer-auth/customer-auth";

const router = Router();
const bookingService = new BookingService();

function bookingCodeFromRequest(value: string | string[]): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ValidationError("The booking code is invalid.");
  }
  return value;
}

router.post("/", async (request, response) => {
  const input = parseCreateBookingDto(request.body);
  const booking = await bookingService.create(input);
  response.status(201).json({
    success: true,
    data: booking,
    message: "Your educational booking has been created. No real payment was made.",
  });
});

router.get("/:bookingCode", async (request, response) => {
  const booking = await bookingService.getByCode(request.params.bookingCode);
  response.json({ success: true, data: booking });
});

router.post(
  "/:bookingCode/cancel",
  requireTrustedCustomerOrigin,
  requireCustomerSession,
  async (request, response) => {
    const booking = await bookingService.cancel(
      bookingCodeFromRequest(request.params.bookingCode),
      { customerEmail: customerEmailFromResponse(response) },
    );
    response.json({
      success: true,
      data: booking,
      message: "The booking has been cancelled.",
    });
  },
);

export { router as bookingsRouter };
