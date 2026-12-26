import { createHash } from "node:crypto";
import {
  PaymentProvider as PaymentProviderName,
  PaymentStatus,
} from "../../generated/prisma/client";
import {
  NotFoundError,
  PaymentConflictError,
  PaymentProviderError,
} from "../../shared/app-error";
import type { StartPaymentDto } from "./payment.dto";
import type {
  PaymentProvider as PaymentProviderContract,
  ProviderPaymentEvent,
  ProviderPaymentResult,
} from "./payment.provider";
import { PaymentRepository, type PaymentRecord } from "./payment.repository";

function toPaymentView(payment: PaymentRecord) {
  return {
    id: payment.id,
    bookingCode: payment.booking.bookingCode,
    provider: payment.provider,
    providerReference: payment.providerReference,
    checkoutUrl: payment.checkoutUrl,
    status: payment.status,
    amount: payment.amount.toString(),
    currency: payment.currency,
    paidAt: payment.paidAt?.toISOString() ?? null,
    createdAt: payment.createdAt.toISOString(),
    updatedAt: payment.updatedAt.toISOString(),
    events: payment.events.map((event) => ({
      type: event.type,
      message: event.message,
      occurredAt: event.occurredAt.toISOString(),
    })),
  };
}

function isTerminal(status: PaymentStatus): boolean {
  return (
    status === PaymentStatus.SUCCEEDED ||
    status === PaymentStatus.FAILED ||
    status === PaymentStatus.REFUSED ||
    status === PaymentStatus.TIMED_OUT ||
    status === PaymentStatus.CANCELLED ||
    status === PaymentStatus.PARTIALLY_REFUNDED ||
    status === PaymentStatus.REFUNDED
  );
}

export class PaymentService {
  constructor(
    private readonly repository = new PaymentRepository(),
    private readonly provider: PaymentProviderContract,
  ) {}

  async start(
    input: StartPaymentDto,
    idempotencyKey: string,
  ): Promise<{ payment: ReturnType<typeof toPaymentView>; created: boolean }> {
    if (this.provider.validatePaymentAmount) {
      const bookingAmount = await this.repository.findBookingAmount(
        input.bookingCode,
      );
      this.provider.validatePaymentAmount(
        bookingAmount.amount,
        bookingAmount.currency,
      );
    }

    const requestFingerprint = createHash("sha256")
      .update(
        JSON.stringify({
          bookingCode: input.bookingCode,
          provider: this.provider.name,
          mockOutcome:
            input.provider === PaymentProviderName.MOCK
              ? input.outcome
              : null,
        }),
      )
      .digest("hex");

    const result = await this.repository.createOrGet({
      bookingCode: input.bookingCode,
      idempotencyKey,
      requestFingerprint,
      provider: this.provider.name,
    });

    if (isTerminal(result.payment.status)) {
      return { payment: toPaymentView(result.payment), created: result.created };
    }

    if (result.payment.status === PaymentStatus.PROCESSING) {
      return { payment: toPaymentView(result.payment), created: result.created };
    }

    let providerResult: ProviderPaymentResult;
    try {
      providerResult = await this.provider.initiatePayment({
        paymentId: result.payment.id,
        idempotencyKey,
        bookingCode: result.payment.booking.bookingCode,
        customerName: result.payment.booking.customerName,
        customerEmail: result.payment.booking.customerEmail,
        amount: result.payment.amount.toString(),
        currency: result.payment.currency,
      });
    } catch (error) {
      console.error(
        `Payment provider initiation failed for ${result.payment.id}:`,
        error,
      );
      throw new PaymentProviderError();
    }

    const updatedPayment = await this.repository.applyProviderResult(
      result.payment.id,
      providerResult,
    );

    return {
      payment: toPaymentView(updatedPayment),
      created: result.created,
    };
  }

  async getById(paymentId: string) {
    const payment = await this.repository.findById(paymentId);
    if (!payment) {
      throw new NotFoundError("The requested payment was not found.");
    }

    return toPaymentView(payment);
  }

  async getLatestByBookingCode(bookingCode: string) {
    const payment = await this.repository.findLatestByBookingCode(bookingCode);
    return payment ? toPaymentView(payment) : null;
  }

  async capture(paymentId: string) {
    const payment = await this.repository.findById(paymentId);
    if (!payment) {
      throw new NotFoundError("The requested payment was not found.");
    }

    if (payment.provider !== this.provider.name) {
      throw new PaymentConflictError("The payment provider does not match this payment.");
    }

    if (isTerminal(payment.status)) {
      return toPaymentView(payment);
    }

    if (payment.status !== PaymentStatus.PROCESSING) {
      throw new PaymentConflictError(
        "A payment cannot be captured before it enters the processing state.",
      );
    }

    if (!this.provider.capturePayment) {
      throw new PaymentConflictError(
        "The payment provider does not support capture through this route.",
      );
    }

    if (!payment.providerReference) {
      throw new PaymentConflictError(
        "There is no provider reference for this capture operation.",
      );
    }

    let providerResult: ProviderPaymentResult;
    try {
      providerResult = await this.provider.capturePayment({
        paymentId: payment.id,
        providerReference: payment.providerReference,
        idempotencyKey: payment.id,
      });
    } catch (error) {
      console.error(
        `Payment capture failed for ${payment.id}:`,
        error,
      );
      throw new PaymentProviderError(
        "The test payment provider could not complete the capture.",
      );
    }

    return toPaymentView(
      await this.repository.applyProviderResult(payment.id, providerResult),
    );
  }

  async handleProviderEvent(event: ProviderPaymentEvent) {
    const payment = await this.repository.findByProviderReference(
      event.provider,
      event.providerReference,
    );

    if (!payment) {
      throw new NotFoundError("The payment associated with this event was not found.");
    }

    return toPaymentView(
      await this.repository.applyProviderResult(payment.id, event),
    );
  }
}
