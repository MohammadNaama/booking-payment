import type { Request, RequestHandler } from "express";
import { AppError, ValidationError } from "../../shared/app-error";
import { CustomerAuthRepository } from "./customer-auth.repository";

export const CUSTOMER_SESSION_COOKIE = "quickbook_customer_session";

const repository = new CustomerAuthRepository();

function readSessionToken(request: Request): string | undefined {
  const cookieHeader = request.headers.cookie;
  if (!cookieHeader) {
    return undefined;
  }

  const prefix = `${CUSTOMER_SESSION_COOKIE}=`;
  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return cookie?.slice(prefix.length);
}

export function setCustomerSessionCookie(
  response: { setHeader: (name: string, value: string) => void },
  token: string,
) {
  const maxAge = 30 * 24 * 60 * 60;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.setHeader(
    "Set-Cookie",
    `${CUSTOMER_SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/api/v1/my-bookings; Max-Age=${maxAge}${secure}`,
  );
}

export function clearCustomerSessionCookie(
  response: { setHeader: (name: string, value: string) => void },
) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.setHeader(
    "Set-Cookie",
    `${CUSTOMER_SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/v1/my-bookings; Max-Age=0${secure}`,
  );
}

export const requireCustomerSession: RequestHandler = async (
  request,
  response,
  next,
) => {
  const token = readSessionToken(request);
  if (!token) {
    next(new AppError(401, "A verified email session is required."));
    return;
  }

  const session = await repository.findActiveSession(token, new Date());
  if (!session) {
    next(new AppError(401, "A verified email session is required."));
    return;
  }

  response.locals.customerEmail = session.email;
  response.locals.customerSessionToken = token;
  next();
};

export const requireTrustedCustomerOrigin: RequestHandler = (
  request,
  _response,
  next,
) => {
  const configuredOrigin = process.env.WEB_URL ?? "http://localhost:3001";
  const requestOrigin = request.get("origin");
  if (!requestOrigin) {
    next(new AppError(403, "The request origin is not allowed."));
    return;
  }

  try {
    if (new URL(requestOrigin).origin !== new URL(configuredOrigin).origin) {
      next(new AppError(403, "The request origin is not allowed."));
      return;
    }
  } catch {
    next(new ValidationError("The request origin is invalid."));
    return;
  }

  next();
};

export function customerEmailFromResponse(response: {
  locals: Record<string, unknown>;
}): string {
  const email = response.locals.customerEmail;
  if (typeof email !== "string") {
    throw new AppError(401, "A verified email session is required.");
  }
  return email;
}

export function customerTokenFromRequest(request: Request): string | undefined {
  return readSessionToken(request);
}
