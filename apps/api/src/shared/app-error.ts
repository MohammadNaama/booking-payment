export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(400, message);
    this.name = "ValidationError";
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(404, message);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(409, message);
    this.name = "ConflictError";
  }
}

export class BookingConflictError extends AppError {
  constructor(message = "The selected time is no longer available. Choose another time.") {
    super(409, message);
    this.name = "BookingConflictError";
  }
}

export class PaymentConflictError extends AppError {
  constructor(message = "A payment cannot be started in the current state.") {
    super(409, message);
    this.name = "PaymentConflictError";
  }
}

export class PaymentProviderError extends AppError {
  constructor(message = "The test payment provider could not be reached.") {
    super(502, message);
    this.name = "PaymentProviderError";
  }
}

export class PaymentConfigurationError extends AppError {
  constructor(message = "Test payment provider configuration is incomplete.") {
    super(503, message);
    this.name = "PaymentConfigurationError";
  }
}

export class PaymentWebhookVerificationError extends AppError {
  constructor(message = "The payment event signature could not be verified.") {
    super(400, message);
    this.name = "PaymentWebhookVerificationError";
  }
}
