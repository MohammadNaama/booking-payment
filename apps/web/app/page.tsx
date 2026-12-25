"use client";

import Link from "next/link";
import Image from "next/image";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BookingModal } from "./_components/booking-modal";
import { SiteHeader } from "./_components/site-header";
import {
  formatPrice,
  requestApi,
  serviceDescription,
  serviceName,
  type Booking,
  type Payment,
  type Service,
} from "./_lib/quickbook";
import { t } from "@quickbook/translations";

function HomeContent() {
  const searchParams = useSearchParams();
  const paymentId = searchParams.get("paymentId");
  const serviceId = searchParams.get("serviceId");
  const initialSlotQuery = searchParams.get("slotId") ?? undefined;
  const paypalToken = searchParams.get("token");
  const paymentCancelled = searchParams.get("cancelled") === "1";
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [bookingService, setBookingService] = useState<Service | null>(null);
  const [initialSlotId, setInitialSlotId] = useState<string | undefined>();
  const [resumedBooking, setResumedBooking] = useState<Booking | undefined>();
  const [resumedPayment, setResumedPayment] = useState<Payment | undefined>();
  const [paypalReturnToken, setPaypalReturnToken] = useState<string | null>(null);
  const [paymentWasCancelled, setPaymentWasCancelled] = useState(false);
  const serviceTriggerRef = useRef<HTMLButtonElement | null>(null);
  const handledPaymentIdRef = useRef<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    requestApi<Service[]>("/api/v1/services", {
      signal: controller.signal,
    })
      .then(setServices)
      .catch((requestError: unknown) => {
        if (requestError instanceof Error && requestError.name === "AbortError") {
          return;
        }
        setError(
          requestError instanceof Error
            ? requestError.message
            : t("Unable to load services"),
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (
      !services.length ||
      !paymentId ||
      handledPaymentIdRef.current === paymentId
    ) {
      return;
    }

    const validPaymentId = paymentId;
    handledPaymentIdRef.current = validPaymentId;
    let active = true;
    async function resumePayment() {
      try {
        const payment = await requestApi<Payment>(
          `/api/v1/payments/${encodeURIComponent(validPaymentId)}`,
        );
        const booking = await requestApi<Booking>(
          `/api/v1/bookings/${encodeURIComponent(payment.bookingCode)}`,
        );
        const service =
          services.find((item) => item.slug === booking.service.slug) ?? {
            id: "",
            slug: booking.service.slug,
            name: booking.service.name,
            description: "",
            durationMinutes: booking.service.durationMinutes,
            price: booking.amount,
            currency: booking.currency,
          };
        if (active) {
          setResumedBooking(booking);
          setResumedPayment(payment);
          setPaypalReturnToken(paypalToken);
          setPaymentWasCancelled(paymentCancelled);
          setBookingService(service);
          window.history.replaceState(null, "", window.location.pathname);
        }
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : t("Could not load payment details."),
          );
          window.history.replaceState(null, "", window.location.pathname);
        }
      }
    }

    void resumePayment();
    return () => {
      active = false;
    };
  }, [paymentCancelled, paymentId, paypalToken, services]);

  const linkedService =
    services.find((service) => service.id === serviceId) ?? null;
  const modalService = bookingService ?? linkedService;

  function closeBookingModal() {
    setBookingService(null);
    setInitialSlotId(undefined);
    setResumedBooking(undefined);
    setResumedPayment(undefined);
    setPaypalReturnToken(null);
    setPaymentWasCancelled(false);
    if (serviceId || paymentId) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    window.requestAnimationFrame(() => serviceTriggerRef.current?.focus());
  }

  return (
    <main>
      <SiteHeader />

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <span className="eyebrow-dot" /> {t("Technical consultations, on your own schedule")}
          </div>
          <h1>
            {t("Do not delay")}
            <br />
            <span>{t("step")}</span> {t("the next")}
          </h1>
          <p className="hero-description">
            {t("An idea that needs perspective? A product that needs clarity?")}
            <br />
            {t("Book a focused session with a technology expert and start here.")}
          </p>
          <div className="hero-actions">
            <a className="button button-yellow" href="#services">
              {t("Explore services")} <span aria-hidden="true">↗</span>
            </a>
            <a className="text-link" href="#how-it-works">
              {t("How booking works")} <span>↓</span>
            </a>
          </div>
          <div className="hero-proof">
            <span className="proof-star">✳</span>
            <span>{t("Simple, clear, and designed around you")}</span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="art-orbit orbit-outer" />
          <div className="art-orbit orbit-inner" />
          <div className="art-core">
            <span className="core-cross">+</span>
            <span className="core-label">{t("Your next good idea")}</span>
            <span className="core-arrow">↗</span>
          </div>
          <span className="art-index">QB / 01</span>
          <span className="art-caption">{t("Thoughtful technology sessions")}</span>
          <span className="art-star art-star-one">✳</span>
          <span className="art-star art-star-two">✳</span>
        </div>
        <div className="hero-bottom">
          <span>{t("One conversation can change your direction")}</span>
          <a href="#services"><span className="scroll-line" /> {t("Scroll to explore")}</a>
          <span className="hero-count">01 <i>/</i> 03</span>
        </div>
      </section>

      <section className="promise-strip" aria-label={t("Booking benefits")}>
        <span><b>01</b> {t("Your time is reserved")}</span>
        <span><b>02</b> {t("Clear pricing before booking")}</span>
        <span><b>03</b> {t("An educational experience with no real payments")}</span>
      </section>

      <section className="services-section" id="services">
        <div className="section-heading">
          <div>
            <p className="section-kicker">01 / {t("Choose a session type")}</p>
            <h2>{t("Every idea has")}<br /><span>{t("a fitting beginning")}</span></h2>
          </div>
          <p className="section-aside">
            {t("We start with a clear question and finish with a practical next step.")}
            <br />
            {t("Choose your topic, then let us find a time.")}
          </p>
        </div>

        {loading ? (
          <div className="state-panel" role="status">{t("Loading available sessions…")}</div>
        ) : error ? (
          <div className="state-panel form-error" role="alert">{error}</div>
        ) : services.length === 0 ? (
          <div className="state-panel">
            {t("No services are available right now. Seed the QuickBook demo data and try again.")}
          </div>
        ) : (
          <div className="service-grid">
            {services.map((service, index) => (
              <button
                className="service-card"
                onClick={(event) => {
                  serviceTriggerRef.current = event.currentTarget;
                  setInitialSlotId(undefined);
                  setResumedBooking(undefined);
                  setResumedPayment(undefined);
                  setPaypalReturnToken(null);
                  setPaymentWasCancelled(false);
                  setBookingService(service);
                }}
                key={service.id}
                type="button"
              >
                <span className="service-card-top">
                  <span className="service-number">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="service-arrow">↗</span>
                </span>
                <span className="service-name">
                  {serviceName(service.slug, service.name)}
                </span>
                <span className="service-description">
                  {serviceDescription(service.slug, service.description)}
                </span>
                <span className="service-card-bottom">
                  <span>{service.durationMinutes} {t("minutes")}</span>
                  <strong>{formatPrice(service.price, service.currency)}</strong>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="journey-section" id="how-it-works">
        <div>
          <p className="section-kicker">02 / {t("Clear steps")}</p>
          <h2>{t("From selection")}<br /><span>{t("to confirmation")}</span></h2>
        </div>
        <ol className="journey-list">
          <li><span>01</span><p><strong>{t("Choose a service and time")}</strong>{t("See the price and duration before continuing.")}</p></li>
          <li><span>02</span><p><strong>{t("Review your booking")}</strong>{t("We will not ask for card details here.")}</p></li>
          <li><span>03</span><p><strong>{t("Try a virtual payment")}</strong>{t("Local mock or Sandbox environment only.")}</p></li>
        </ol>
      </section>

      <footer className="site-footer">
        <Link className="brand" href="/" aria-label={t("QuickBook home page")}>
          <Image
            src="/icon.png"
            alt="QuickBook"
            width={40}
            height={40}
            className="brand-icon"
          />
          <span className="brand-copy">
            <strong>QUICKBOOK</strong>
            <small>{t("A session. An idea. A step")}</small>
          </span>
        </Link>
        <span>{t("Learn booking step by step — no real payments")}</span>
        <a href="#services">{t("Explore services")} <span>↗</span></a>
      </footer>
      {modalService && (
        <BookingModal
          initialSlotId={initialSlotId ?? initialSlotQuery}
          initialBooking={resumedBooking}
          initialPayment={resumedPayment}
          paypalToken={paypalReturnToken}
          paymentCancelled={paymentWasCancelled}
          onClose={closeBookingModal}
          service={modalService}
        />
      )}
    </main>
  );
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <main className="state-panel">
          <p>{t("Loading available sessions…")}</p>
        </main>
      }
    >
      <HomeContent />
    </Suspense>
  );
}
