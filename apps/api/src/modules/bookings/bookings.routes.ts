import { Router } from "express";
import {
  parseCancelBookingDto,
  parseCreateBookingDto,
} from "./booking.dto";
import { BookingService } from "./booking.service";

const router = Router();
const bookingService = new BookingService();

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

router.post("/:bookingCode/cancel", async (request, response) => {
  const input = parseCancelBookingDto(request.body);
  const booking = await bookingService.cancel(
    request.params.bookingCode,
    input,
  );
  response.json({
    success: true,
    data: booking,
    message: "The booking has been cancelled.",
  });
});

export { router as bookingsRouter };
