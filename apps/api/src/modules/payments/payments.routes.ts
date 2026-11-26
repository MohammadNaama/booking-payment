import { Router } from "express";
import { MockPaymentGateway } from "./mock-payment.provider";
import {
  parseIdempotencyKey,
  parseStartPaymentDto,
} from "./payment.dto";
import { PaymentService } from "./payment.service";
import { PaymentRepository } from "./payment.repository";
import { NotFoundError } from "../../shared/app-error";

const router = Router();
const paymentRepository = new PaymentRepository();
const eventService = new PaymentService(
  paymentRepository,
  new MockPaymentGateway(),
);

router.post("/mock/events", async (request, response) => {
  if (process.env.NODE_ENV === "production") {
    throw new NotFoundError("المسار المطلوب غير موجود");
  }

  const event = await new MockPaymentGateway().verifyAndParseEvent(request.body);
  const payment = await eventService.handleProviderEvent(event);
  response.json({
    success: true,
    data: payment,
    message: "تم تسجيل حدث بوابة الدفع التجريبية",
  });
});

router.post("/", async (request, response) => {
  const input = parseStartPaymentDto(request.body);
  const idempotencyKey = parseIdempotencyKey(
    request.get("Idempotency-Key"),
  );
  const result = await new PaymentService(
    paymentRepository,
    new MockPaymentGateway(input.outcome),
  ).start(input, idempotencyKey);

  response.status(result.created ? 201 : 200).json({
    success: true,
    data: result.payment,
    message: "تمت معالجة محاولة الدفع التعليمية",
  });
});

router.get("/:paymentId", async (request, response) => {
  const payment = await eventService.getById(request.params.paymentId);
  response.json({ success: true, data: payment });
});

export { router as paymentsRouter };
