import assert from "node:assert/strict";
import test from "node:test";
import {
  clearCustomerSessionCookie,
  setCustomerSessionCookie,
} from "./customer-auth";

function readCookieHeader(action: (response: {
  setHeader: (name: string, value: string) => void;
}) => void): string {
  let cookieHeader = "";
  action({
    setHeader: (_name, value) => {
      cookieHeader = value;
    },
  });
  return cookieHeader;
}

test("customer session cookies allow cross-site requests in production", () => {
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";

  try {
    const cookie = readCookieHeader((response) =>
      setCustomerSessionCookie(response, "opaque-token"),
    );
    assert.match(cookie, /^quickbook_customer_session=opaque-token;/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=None/);
    assert.match(cookie, /; Secure/);
    assert.match(cookie, /Path=\/api\/v1\/my-bookings/);

    const clearedCookie = readCookieHeader(clearCustomerSessionCookie);
    assert.match(clearedCookie, /SameSite=None/);
    assert.match(clearedCookie, /; Secure/);
    assert.match(clearedCookie, /Path=\/api\/v1\/my-bookings/);
    assert.match(clearedCookie, /Max-Age=0/);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});

test("customer session cookies keep the local development policy", () => {
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "development";

  try {
    const cookie = readCookieHeader((response) =>
      setCustomerSessionCookie(response, "opaque-token"),
    );
    assert.match(cookie, /SameSite=Lax/);
    assert.doesNotMatch(cookie, /; Secure/);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});
