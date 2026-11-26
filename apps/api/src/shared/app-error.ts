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

export class BookingConflictError extends AppError {
  constructor(message = "الموعد لم يعد متاحًا. اختر موعدًا آخر") {
    super(409, message);
    this.name = "BookingConflictError";
  }
}

export class PaymentConflictError extends AppError {
  constructor(message = "لا يمكن بدء عملية الدفع بهذه الحالة") {
    super(409, message);
    this.name = "PaymentConflictError";
  }
}

export class PaymentProviderError extends AppError {
  constructor(message = "تعذّر الوصول إلى بوابة الدفع التجريبية") {
    super(502, message);
    this.name = "PaymentProviderError";
  }
}
