import express, { Router } from "express";
import { PaymentProvider } from "../../generated/prisma/client";
import { PaymentRepository } from "./payment.repository";
import { PaymentService } from "./payment.service";
import { createPaymentProvider } from "./payment-provider.factory";

const router = Router();
const paymentRepository = new PaymentRepository();

router.post(
  "/stripe",
  express.raw({ type: "application/json", limit: "1mb" }),
  async (request, response) => {
    const provider = createPaymentProvider(PaymentProvider.STRIPE);
    const event = await provider.verifyAndParseEvent(request.body, {
      rawBody: Buffer.isBuffer(request.body) ? request.body : undefined,
      headers: {
        "stripe-signature": request.get("Stripe-Signature") ?? undefined,
      },
    });

    if (event) {
      await new PaymentService(
        paymentRepository,
        provider,
      ).handleProviderEvent(event);
    }

    response.json({ received: true });
  },
);

router.post(
  "/paypal",
  express.json({ limit: "1mb" }),
  async (request, response) => {
    const provider = createPaymentProvider(PaymentProvider.PAYPAL);
    const event = await provider.verifyAndParseEvent(request.body, {
      headers: {
        "paypal-auth-algo": request.get("paypal-auth-algo") ?? undefined,
        "paypal-cert-url": request.get("paypal-cert-url") ?? undefined,
        "paypal-transmission-id":
          request.get("paypal-transmission-id") ?? undefined,
        "paypal-transmission-sig":
          request.get("paypal-transmission-sig") ?? undefined,
        "paypal-transmission-time":
          request.get("paypal-transmission-time") ?? undefined,
      },
    });

    if (event) {
      await new PaymentService(
        paymentRepository,
        provider,
      ).handleProviderEvent(event);
    }

    response.json({ received: true });
  },
);

export { router as paymentWebhooksRouter };
