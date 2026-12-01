import {
  PaymentProvider as PaymentProviderName,
  PaymentStatus,
} from "../../generated/prisma/client";
import { parseMockProviderEventDto } from "./payment.dto";
import type {
  PaymentProvider,
  ProviderPaymentEvent,
  ProviderPaymentRequest,
  ProviderPaymentResult,
  ProviderWebhookContext,
} from "./payment.provider";
import type { MockPaymentOutcome } from "./payment.dto";

const outcomeStatuses: Record<
  MockPaymentOutcome,
  ProviderPaymentResult["status"]
> = {
  SUCCESS: PaymentStatus.SUCCEEDED,
  FAILURE: PaymentStatus.FAILED,
  REFUSED: PaymentStatus.REFUSED,
  DELAYED: PaymentStatus.PROCESSING,
  TIMEOUT: PaymentStatus.TIMED_OUT,
};

const outcomeMessages: Record<MockPaymentOutcome, string> = {
  SUCCESS: "The test payment succeeded.",
  FAILURE: "The test payment failed.",
  REFUSED: "The test payment provider refused the payment.",
  DELAYED: "The payment is processing. Wait for the provider confirmation event.",
  TIMEOUT: "The test payment timed out.",
};

export class MockPaymentGateway implements PaymentProvider {
  readonly name = PaymentProviderName.MOCK;

  constructor(private readonly outcome: MockPaymentOutcome = "SUCCESS") {}

  async initiatePayment(
    request: ProviderPaymentRequest,
  ): Promise<ProviderPaymentResult> {
    return {
      provider: this.name,
      providerReference: `mock_${request.paymentId}`,
      eventId: `mock_init_${request.paymentId}`,
      status: outcomeStatuses[this.outcome],
      message: outcomeMessages[this.outcome],
    };
  }

  async verifyAndParseEvent(
    payload: unknown,
    _context: ProviderWebhookContext,
  ): Promise<ProviderPaymentEvent> {
    const event = parseMockProviderEventDto(payload);
    return {
      provider: this.name,
      providerReference: event.providerReference,
      eventId: event.eventId,
      status: event.status,
      message: "A test payment event was received.",
    };
  }
}
