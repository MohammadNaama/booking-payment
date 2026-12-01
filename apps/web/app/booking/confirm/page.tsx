"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { FlowSteps } from "../../_components/flow-steps";
import { SiteHeader } from "../../_components/site-header";
import { t } from "@quickbook/translations";
import {
  formatPrice,
  formatSlot,
  getService,
  getServiceSlots,
  requestApi,
  type AvailabilitySlot,
  type Booking,
  type Service,
} from "../../_lib/quickbook";

function ConfirmBookingContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const serviceId = searchParams.get("serviceId");
  const slotId = searchParams.get("slotId");
  const [service, setService] = useState<Service | null>(null);
  const [slot, setSlot] = useState<AvailabilitySlot | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerMessage, setCustomerMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadSelection() {
      if (!serviceId || !slotId) {
        setLoading(false);
        return;
      }

      try {
        const [selectedService, availableSlots] = await Promise.all([
          getService(serviceId),
          getServiceSlots(serviceId),
        ]);
        if (active) {
          setService(selectedService);
          setSlot(availableSlots.find((item) => item.id === slotId) ?? null);
        }
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : t("Could not verify the selected time."),
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadSelection();
    return () => {
      active = false;
    };
  }, [serviceId, slotId]);

  async function confirmBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!slot) {
      setError(t("This time is no longer available. Choose another time."));
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const booking = await requestApi<Booking>("/api/v1/bookings", {
        method: "POST",
        body: JSON.stringify({
          availabilitySlotId: slot.id,
          customerName,
          customerEmail,
          customerMessage,
        }),
      });
      router.push(`/booking/${encodeURIComponent(booking.bookingCode)}`);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not create the booking."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  const backHref = serviceId
    ? `/booking/new?serviceId=${encodeURIComponent(serviceId)}`
    : "/";

  return (
    <main>
      <SiteHeader />
      <section className="flow-page">
        <FlowSteps current={3} />
        <div className="flow-heading">
          <p className="section-kicker">{t("Step 3")} / {t("Confirmation")}</p>
          <h1>{t("Review the details")}<br /><span>{t("before confirming your booking")}</span></h1>
          <p>{t("Enter your contact details only. Do not enter any payment information.")}</p>
        </div>

        {loading ? (
          <div className="flow-card slot-state" role="status">{t("Verifying the selected time…")}</div>
        ) : !serviceId || !slotId ? (
          <div className="flow-card state-panel">
            {t("No service or time has been selected.")}
            <Link className="button button-yellow" href="/">{t("Start with services")}</Link>
          </div>
        ) : !service || !slot ? (
          <div className="flow-card state-panel">
            <p className="form-error" role="alert">
              {error || t("This time is no longer available. Choose another time.")}
            </p>
            <Link className="button button-yellow" href={backHref}>
              {t("Choose another time")}
            </Link>
          </div>
        ) : (
          <form className="flow-card booking-form" onSubmit={confirmBooking}>
            <div className="selection-summary service-summary">
              <div>
                <span className="booking-label">{t("Booking summary")}</span>
                <h2>{t(service.slug)}</h2>
                <p>{formatSlot(slot.startsAt)}</p>
                <p>{service.durationMinutes} {t("minutes")}</p>
              </div>
              <strong>{formatPrice(service.price, service.currency)}</strong>
            </div>
            <label>
              {t("Name")}
              <input
                autoComplete="name"
                maxLength={100}
                onChange={(event) => setCustomerName(event.target.value)}
                placeholder={t("How should we address you?")}
                required
                value={customerName}
              />
            </label>
            <label>
              {t("Email address")}
              <input
                autoComplete="email"
                maxLength={254}
                onChange={(event) => setCustomerEmail(event.target.value)}
                placeholder="name@example.com"
                required
                type="email"
                value={customerEmail}
              />
            </label>
            <label>
              {t("What would you like to discuss?")} <span className="optional">({t("optional")})</span>
              <textarea
                maxLength={1000}
                onChange={(event) => setCustomerMessage(event.target.value)}
                placeholder={t("A sentence or two will help us prepare.")}
                rows={3}
                value={customerMessage}
              />
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="flow-actions">
              <Link className="text-link" href={backHref}>{t("Change time")}</Link>
              <button
                className="button button-yellow"
                disabled={submitting}
                type="submit"
              >
                {submitting ? t("Confirming your booking…") : t("Confirm booking")}
                <span aria-hidden="true">↗</span>
              </button>
            </div>
            <p className="demo-disclaimer">
              {t("Your booking will be marked as awaiting payment. You can check its status or cancel it later.")}
            </p>
          </form>
        )}
      </section>
    </main>
  );
}

export default function ConfirmBookingPage() {
  return (
    <Suspense fallback={<main className="flow-page"><p>{t("Loading booking summary…")}</p></main>}>
      <ConfirmBookingContent />
    </Suspense>
  );
}
