import assert from "node:assert/strict";
import test from "node:test";
import { ValidationError } from "../../shared/app-error";
import {
  parseCancelBookingDto,
  parseCreateBookingDto,
} from "./booking.dto";

test("normalizes booking fields and optional message", () => {
  assert.deepEqual(
    parseCreateBookingDto({
      availabilitySlotId: "slot_123",
      customerName: "  Alex Doe  ",
      customerEmail: "  ALEX@example.com ",
      customerMessage: "  Please review my app. ",
    }),
    {
      availabilitySlotId: "slot_123",
      customerName: "Alex Doe",
      customerEmail: "alex@example.com",
      customerMessage: "Please review my app.",
    },
  );
});

test("rejects malformed or incomplete booking DTOs", () => {
  assert.throws(
    () =>
      parseCreateBookingDto({
        availabilitySlotId: "slot_123",
        customerName: "A",
        customerEmail: "invalid",
      }),
    ValidationError,
  );
});

test("requires a valid email address when cancelling a booking", () => {
  assert.throws(
    () => parseCancelBookingDto({ customerEmail: "not-an-email" }),
    ValidationError,
  );
});
