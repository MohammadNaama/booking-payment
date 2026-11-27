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
    throw new NotFoundError("المسار المطلوب غير موجود");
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
    message: "تم تسجيل حدث بوابة الدفع التجريبية",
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
    message: "تمت معالجة محاولة الدفع التعليمية",
  });
});

router.post("/:paymentId/capture", async (request, response) => {
  const payment = await paymentRepository.findById(request.params.paymentId);
  if (!payment) {
    throw new NotFoundError("عملية الدفع المطلوبة غير موجودة");
  }
  if (payment.provider !== PaymentProvider.PAYPAL) {
    throw new PaymentConflictError(
      "التقاط الدفع من المتصفح متاح فقط لطلب PayPal",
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
    message: "تم التحقق من نتيجة الالتقاط من PayPal",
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
