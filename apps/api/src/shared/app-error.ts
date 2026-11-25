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
  constructor(message = "الموعد لم يعد متاحًا. اختر موعدًا آخر.") {
    super(409, message);
    this.name = "BookingConflictError";
  }
}
