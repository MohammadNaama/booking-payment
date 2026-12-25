import assert from "node:assert/strict";
import test from "node:test";
import { ValidationError } from "../../shared/app-error";
import {
  parseCreateServiceDto,
  parseCreateSlotDto,
  parseSlotRangeQuery,
} from "./admin.dto";

test("service input normalizes currency and decimal price", () => {
  const service = parseCreateServiceDto({
    slug: "architecture-review",
    name: "Architecture review",
    description: "Review the current system.",
    durationMinutes: 45,
    price: "199.5",
    currency: "aed",
    isActive: true,
  });

  assert.equal(service.currency, "AED");
  assert.equal(service.price, "199.50");
});

test("service input rejects invalid slugs and non-positive prices", () => {
  const input = {
    slug: "Invalid Slug",
    name: "Architecture review",
    description: "Review the current system.",
    durationMinutes: 45,
    price: "0",
    currency: "AED",
    isActive: true,
  };

  assert.throws(() => parseCreateServiceDto(input), ValidationError);
  assert.throws(
    () => parseCreateServiceDto({ ...input, slug: "valid-slug" }),
    ValidationError,
  );
});

test("appointment input requires an offset and a future date", () => {
  assert.throws(
    () => parseCreateSlotDto({ startsAt: "2030-01-01T10:00:00" }),
    ValidationError,
  );
  assert.throws(
    () => parseCreateSlotDto({ startsAt: "2000-01-01T10:00:00+04:00" }),
    ValidationError,
  );
});

test("appointment range is validated and capped", () => {
  const now = new Date();
  const from = now.toISOString();
  const withinRange = new Date(
    now.getTime() + 30 * 24 * 60 * 60 * 1000,
  ).toISOString();
  const beyondRange = new Date(
    now.getTime() + 367 * 24 * 60 * 60 * 1000,
  ).toISOString();

  assert.deepEqual(parseSlotRangeQuery({ from, to: withinRange }), {
    from: new Date(from),
    to: new Date(withinRange),
  });
  assert.throws(
    () => parseSlotRangeQuery({ from, to: beyondRange }),
    ValidationError,
  );
});
