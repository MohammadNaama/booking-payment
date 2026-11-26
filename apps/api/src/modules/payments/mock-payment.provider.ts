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
  SUCCESS: "نجحت عملية الدفع التجريبية",
  FAILURE: "فشلت عملية الدفع التجريبية",
  REFUSED: "رفضت بوابة الدفع التجريبية العملية",
  DELAYED: "الدفع قيد المعالجة. انتظر حدث تأكيد البوابة",
  TIMEOUT: "انتهت مهلة الدفع التجريبي",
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
      message: `تم استلام حدث الدفع التجريبي: ${event.status}`,
    };
  }
}
