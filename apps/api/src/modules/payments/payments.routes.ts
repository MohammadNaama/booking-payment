import { Router } from "express";
import { PaymentProvider } from "../../generated/prisma/client";
import {
  NotFoundError,
  PaymentConflictError,
} from "../../shared/app-error";
import {
  parseIdempotencyKey,
  parseStartPaymentDto,
} from "./payment.dto";
import { createPaymentProvider, listEnabledPaymentProviders } from "./payment-provider.factory";
import { PaymentService } from "./payment.service";
import { PaymentRepository } from "./payment.repository";

const router = Router();
const paymentRepository = new PaymentRepository();

router.get("/providers", (_request, response) => {
  response.json({ success: true, data: listEnabledPaymentProviders() });
});

router.post("/mock/events", async (request, response) => {
  if (process.env.NODE_ENV === "production") {
    throw new NotFoundError("The requested route was not found.");
  }

  const provider = createPaymentProvider(PaymentProvider.MOCK);
  const event = await provider.verifyAndParseEvent(request.body, {
    headers: {},
  });
  if (!event) {
    response.json({ success: true, data: { received: true } });
    return;
  }

  const payment = await new PaymentService(
    paymentRepository,
    provider,
  ).handleProviderEvent(event);
  response.json({
    success: true,
    data: payment,
    message: "The test payment provider event has been recorded.",
  });
});

router.post("/", async (request, response) => {
  const input = parseStartPaymentDto(request.body);
  const idempotencyKey = parseIdempotencyKey(
    request.get("Idempotency-Key"),
  );
  const provider = createPaymentProvider(
    PaymentProvider[input.provider],
    input.provider === PaymentProvider.MOCK ? input.outcome : undefined,
  );
  const result = await new PaymentService(
    paymentRepository,
    provider,
  ).start(input, idempotencyKey);

  response.status(result.created ? 201 : 200).json({
    success: true,
    data: result.payment,
    message: "The educational payment attempt has been processed.",
  });
});

router.post("/:paymentId/capture", async (request, response) => {
  const payment = await paymentRepository.findById(request.params.paymentId);
  if (!payment) {
    throw new NotFoundError("The requested payment was not found.");
  }
  if (payment.provider !== PaymentProvider.PAYPAL) {
    throw new PaymentConflictError(
      "Browser payment capture is only available for PayPal orders.",
    );
  }

  const provider = createPaymentProvider(payment.provider);
  const updatedPayment = await new PaymentService(
    paymentRepository,
    provider,
  ).capture(payment.id);
  response.json({
    success: true,
    data: updatedPayment,
    message: "The PayPal capture result has been verified.",
  });
});

router.get("/by-booking/:bookingCode", async (request, response) => {
  const payment = await new PaymentService(
    paymentRepository,
    createPaymentProvider(PaymentProvider.MOCK),
  ).getLatestByBookingCode(request.params.bookingCode);
  response.json({ success: true, data: payment });
});

router.get("/:paymentId", async (request, response) => {
  const payment = await new PaymentService(
    paymentRepository,
    createPaymentProvider(PaymentProvider.MOCK),
  ).getById(request.params.paymentId);
  response.json({ success: true, data: payment });
});

export { router as paymentsRouter };
