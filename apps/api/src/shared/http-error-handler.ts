import type { ErrorRequestHandler } from "express";
import { AppError } from "./app-error";

export const httpErrorHandler: ErrorRequestHandler = (
  error,
  _request,
  response,
  next,
) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  if (error instanceof AppError) {
    response.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
    return;
  }

  console.error("Unhandled API error:", error);
  response.status(500).json({
    success: false,
    message: "An unexpected error occurred. Please try again later.",
  });
};
