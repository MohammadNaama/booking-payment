import {
  createHmac,
  createHash,
  timingSafeEqual,
} from "node:crypto";
import type { Request, RequestHandler } from "express";
import {
  AppError,
  ValidationError,
} from "../../shared/app-error";

export const ADMIN_SESSION_COOKIE = "quickbook_admin_session";
const SESSION_DURATION_SECONDS = 8 * 60 * 60;

type AdminAuthConfig = {
  username: string;
  password: string;
  sessionSecret: string;
};

function adminAuthConfig(): AdminAuthConfig {
  const username = process.env.ADMIN_USERNAME?.trim();
  const password = process.env.ADMIN_PASSWORD;
  const sessionSecret = process.env.ADMIN_SESSION_SECRET;

  if (
    !username ||
    !password ||
    password.length < 12 ||
    !sessionSecret ||
    sessionSecret.length < 32
  ) {
    throw new AppError(
      503,
      "Admin sign-in is unavailable. Configure ADMIN_USERNAME, ADMIN_PASSWORD (at least 12 characters), and ADMIN_SESSION_SECRET (at least 32 random characters) in the root .env, then restart the API.",
    );
  }

  return { username, password, sessionSecret };
}

function constantTimeEqual(left: string, right: string): boolean {
  const leftHash = createHash("sha256").update(left).digest();
  const rightHash = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftHash, rightHash);
}

function signature(expiresAt: string, secret: string): string {
  return createHmac("sha256", secret).update(expiresAt).digest("base64url");
}

function sessionCookie(value: string, maxAge: number): string {
  const isProduction = process.env.NODE_ENV === "production";
  const sameSite = isProduction ? "None" : "Strict";
  const secure = isProduction ? "; Secure" : "";
  return `${ADMIN_SESSION_COOKIE}=${value}; HttpOnly; SameSite=${sameSite}; Path=/api/v1/admin; Max-Age=${maxAge}${secure}`;
}

function readSessionCookie(request: Request): string | undefined {
  const cookieHeader = request.headers.cookie;
  if (!cookieHeader) {
    return undefined;
  }

  const prefix = `${ADMIN_SESSION_COOKIE}=`;
  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return cookie?.slice(prefix.length);
}

export function verifyAdminCredentials(username: string, password: string) {
  const config = adminAuthConfig();
  const usernameMatches = constantTimeEqual(username, config.username);
  const passwordMatches = constantTimeEqual(password, config.password);
  return usernameMatches && passwordMatches;
}

export function setAdminSessionCookie(response: {
  setHeader: (name: string, value: string) => void;
}) {
  const { sessionSecret } = adminAuthConfig();
  const expiresAt = String(
    Math.floor(Date.now() / 1000) + SESSION_DURATION_SECONDS,
  );
  response.setHeader(
    "Set-Cookie",
    sessionCookie(
      `${expiresAt}.${signature(expiresAt, sessionSecret)}`,
      SESSION_DURATION_SECONDS,
    ),
  );
}

export function clearAdminSessionCookie(response: {
  setHeader: (name: string, value: string) => void;
}) {
  response.setHeader("Set-Cookie", sessionCookie("", 0));
}

export function verifyAdminSessionToken(
  token: string | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  const { sessionSecret } = adminAuthConfig();
  const [expiresAt, providedSignature, ...extraParts] = token?.split(".") ?? [];

  if (
    !expiresAt ||
    !providedSignature ||
    extraParts.length > 0 ||
    !/^\d+$/.test(expiresAt) ||
    Number(expiresAt) <= nowSeconds
  ) {
    return false;
  }

  return constantTimeEqual(
    providedSignature,
    signature(expiresAt, sessionSecret),
  );
}

export const requireAdminSession: RequestHandler = (
  request,
  _response,
  next,
) => {
  if (!verifyAdminSessionToken(readSessionCookie(request))) {
    next(new AppError(401, "Administrator sign-in is required."));
    return;
  }

  next();
};

export const requireTrustedAdminOrigin: RequestHandler = (
  request,
  _response,
  next,
) => {
  const configuredOrigin = process.env.WEB_URL ?? "http://localhost:3001";
  const requestOrigin = request.get("origin");

  if (!requestOrigin) {
    next(new AppError(403, "The administration request origin is not allowed."));
    return;
  }

  try {
    if (new URL(requestOrigin).origin !== new URL(configuredOrigin).origin) {
      next(new AppError(403, "The administration request origin is not allowed."));
      return;
    }
  } catch {
    next(new ValidationError("The administration request origin is invalid."));
    return;
  }

  next();
};
