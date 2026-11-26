"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"
).replace(/\/$/, "");

type ApiResponse<T> = {
  success: boolean;
  data?: T;
  message?: string;
};

type Service = {
  id: string;
  slug: string;
  name: string;
  description: string;
  durationMinutes: number;
  price: string;
  currency: string;
};

type AvailabilitySlot = {
  id: string;
  startsAt: string;
  endsAt: string;
};

type Booking = {
  bookingCode: string;
  status: "PENDING_PAYMENT" | "CONFIRMED" | "CANCELLED" | "EXPIRED";
  amount: string;
  currency: string;
  createdAt: string;
  expiresAt: string | null;
  cancelledAt: string | null;
  service: {
    name: string;
    durationMinutes: number;
  };
  slot: {
    id: string;
    startsAt: string;
    endsAt: string;
  };
};

type PaymentProviderName = "MOCK" | "STRIPE" | "PAYPAL";
type MockPaymentOutcome =
  | "SUCCESS"
  | "FAILURE"
  | "REFUSED"
  | "DELAYED"
  | "TIMEOUT";

type PaymentProviderOptions = {
  providers: PaymentProviderName[];
  defaultProvider: PaymentProviderName;
};

type Payment = {
  id: string;
  bookingCode: string;
  provider: PaymentProviderName;
  providerReference: string | null;
  checkoutUrl: string | null;
  status:
    | "INITIATED"
    | "PROCESSING"
    | "SUCCEEDED"
    | "FAILED"
    | "REFUSED"
    | "TIMED_OUT"
    | "CANCELLED"
    | "PARTIALLY_REFUNDED"
    | "REFUNDED";
  amount: string;
  currency: string;
};

const providerLabels: Record<PaymentProviderName, string> = {
  MOCK: "محاكاة محلية",
  STRIPE: "Stripe Sandbox",
  PAYPAL: "PayPal Sandbox",
};

const paymentStatusLabels: Record<Payment["status"], string> = {
  INITIATED: "جاري بدء الدفع",
  PROCESSING: "قيد التحقق من المزود",
  SUCCEEDED: "تم الدفع التجريبي",
  FAILED: "فشلت العملية",
  REFUSED: "تم رفض العملية",
  TIMED_OUT: "انتهت مهلة الدفع",
  CANCELLED: "أُلغيت العملية",
  PARTIALLY_REFUNDED: "تم استرداد جزء من المبلغ",
  REFUNDED: "تم الاسترداد",
};

async function requestApi<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });
  const payload = (await response.json()) as ApiResponse<T>;

  if (!response.ok || !payload.success || payload.data === undefined) {
    throw new Error(payload.message ?? "تعذّر إكمال الطلب. حاول مرة أخرى");
  }

  return payload.data;
}

function formatSlot(date: string) {
  return new Intl.DateTimeFormat("ar-AE", {
    timeZone: "Asia/Dubai",
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(date));
}

function formatPrice(price: string, currency: string) {
  return new Intl.NumberFormat("ar-AE", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number(price));
}

function bookingStatus(status: Booking["status"]) {
  switch (status) {
    case "CONFIRMED":
      return "مؤكد";
    case "CANCELLED":
      return "ملغي";
    case "EXPIRED":
      return "انتهت المهلة";
    default:
      return "بانتظار المتابعة";
  }
}

export default function Home() {
  const [services, setServices] = useState<Service[]>([]);
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [selectedServiceId, setSelectedServiceId] = useState("");
  const [selectedSlotId, setSelectedSlotId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerMessage, setCustomerMessage] = useState("");
  const [booking, setBooking] = useState<Booking | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [paymentProviders, setPaymentProviders] = useState<PaymentProviderOptions>({
    providers: ["MOCK"],
    defaultProvider: "MOCK",
  });
  const [selectedProvider, setSelectedProvider] =
    useState<PaymentProviderName>("MOCK");
  const [mockOutcome, setMockOutcome] =
    useState<MockPaymentOutcome>("SUCCESS");
  const [loadingServices, setLoadingServices] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [startingPayment, setStartingPayment] = useState(false);
  const [simulatingEvent, setSimulatingEvent] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");
  const paymentIdempotencyKey = useRef<string | null>(null);

  const selectedService = services.find(
    (service) => service.id === selectedServiceId,
  );
  const selectedSlot = slots.find((slot) => slot.id === selectedSlotId);

  useEffect(() => {
    const controller = new AbortController();

    requestApi<Service[]>("/api/v1/services", {
      signal: controller.signal,
    })
      .then((items) => {
        setServices(items);
        const firstServiceId = items[0]?.id ?? "";
        if (firstServiceId) {
          setLoadingSlots(true);
          setSelectedServiceId(firstServiceId);
        }
      })
      .catch((requestError: unknown) => {
        if (requestError instanceof Error && requestError.name === "AbortError") {
          return;
        }
        setError(
          requestError instanceof Error
            ? requestError.message
            : "تعذّر تحميل الخدمات",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingServices(false);
        }
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    requestApi<PaymentProviderOptions>("/api/v1/payments/providers", {
      signal: controller.signal,
    })
      .then((options) => {
        setPaymentProviders(options);
        setSelectedProvider(options.defaultProvider);
      })
      .catch((requestError: unknown) => {
        if (requestError instanceof Error && requestError.name === "AbortError") {
          return;
        }
        setError(
          requestError instanceof Error
            ? requestError.message
            : "تعذّر تحميل مزودي الدفع",
        );
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!selectedServiceId) {
      return;
    }

    const controller = new AbortController();

    requestApi<AvailabilitySlot[]>(
      `/api/v1/services/${encodeURIComponent(selectedServiceId)}/slots`,
      { signal: controller.signal },
    )
      .then(setSlots)
      .catch((requestError: unknown) => {
        if (requestError instanceof Error && requestError.name === "AbortError") {
          return;
        }
        setError(
          requestError instanceof Error
            ? requestError.message
            : "تعذّر تحميل المواعيد",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingSlots(false);
        }
      });

    return () => controller.abort();
  }, [selectedServiceId]);

  async function createBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedSlotId) {
      setError("اختر موعدًا متاحًا أولًا");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const created = await requestApi<Booking>("/api/v1/bookings", {
        method: "POST",
        body: JSON.stringify({
          availabilitySlotId: selectedSlotId,
          customerName,
          customerEmail,
          customerMessage,
        }),
      });
      setBooking(created);
      setPayment(null);
      paymentIdempotencyKey.current = null;
      setSlots((currentSlots) =>
        currentSlots.filter((slot) => slot.id !== selectedSlotId),
      );
      setSelectedSlotId("");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "تعذّر إنشاء الحجز",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function startPayment() {
    if (!booking || booking.status !== "PENDING_PAYMENT") {
      return;
    }

    setStartingPayment(true);
    setError("");

    try {
      paymentIdempotencyKey.current ??= crypto.randomUUID();
      const requestBody = {
        bookingCode: booking.bookingCode,
        provider: selectedProvider,
        ...(selectedProvider === "MOCK" ? { outcome: mockOutcome } : {}),
      };
      const result = await requestApi<Payment>("/api/v1/payments", {
        method: "POST",
        headers: { "Idempotency-Key": paymentIdempotencyKey.current },
        body: JSON.stringify(requestBody),
      });

      setPayment(result);
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }

      if (
        result.status === "FAILED" ||
        result.status === "REFUSED" ||
        result.status === "TIMED_OUT" ||
        result.status === "SUCCEEDED"
      ) {
        paymentIdempotencyKey.current = null;
      }

      if (result.status === "SUCCEEDED") {
        setBooking(
          await requestApi<Booking>(
            `/api/v1/bookings/${encodeURIComponent(booking.bookingCode)}`,
          ),
        );
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "تعذّر بدء الدفع التجريبي",
      );
    } finally {
      setStartingPayment(false);
    }
  }

  async function simulateMockCompletion() {
    if (!payment || !payment.providerReference) {
      return;
    }

    setSimulatingEvent(true);
    setError("");
    try {
      const updated = await requestApi<Payment>(
        "/api/v1/payments/mock/events",
        {
          method: "POST",
          body: JSON.stringify({
            eventId: `mock_event_${crypto.randomUUID()}`,
            providerReference: payment.providerReference,
            status: "SUCCEEDED",
          }),
        },
      );
      setPayment(updated);
      if (updated.status === "SUCCEEDED") {
        setBooking(
          await requestApi<Booking>(
            `/api/v1/bookings/${encodeURIComponent(updated.bookingCode)}`,
          ),
        );
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "تعذّر تسجيل نتيجة المحاكاة",
      );
    } finally {
      setSimulatingEvent(false);
    }
  }

  async function cancelBooking() {
    if (!booking) {
      return;
    }

    setCancelling(true);
    setError("");

    try {
      const updated = await requestApi<Booking>(
        `/api/v1/bookings/${encodeURIComponent(booking.bookingCode)}/cancel`,
        {
          method: "POST",
          body: JSON.stringify({ customerEmail }),
        },
      );
      setBooking(updated);
      if (new Date(updated.slot.startsAt) > new Date()) {
        setSlots((currentSlots) =>
          [
            ...currentSlots.filter((slot) => slot.id !== updated.slot.id),
            {
              id: updated.slot.id,
              startsAt: updated.slot.startsAt,
              endsAt: updated.slot.endsAt,
            },
          ].sort(
            (first, second) =>
              new Date(first.startsAt).getTime() -
              new Date(second.startsAt).getTime(),
          ),
        );
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "تعذّر إلغاء الحجز",
      );
    } finally {
      setCancelling(false);
    }
  }

  return (
    <main>
      <header className="site-header">
        <a className="brand" href="#" aria-label="QuickBook الصفحة الرئيسية">
          <span className="brand-mark">Q<span></span></span>
          <span className="brand-copy">
            <strong>QUICKBOOK</strong>
            <small>جلسة. فكرة. خطوة</small>
          </span>
        </a>
        <nav className="desktop-nav" aria-label="التنقل الرئيسي">
          <a href="#services">الخدمات</a>
          <a href="#booking">كيف يعمل</a>
          <a href="#booking" className="nav-cta">احجز جلستك <span>↗</span></a>
        </nav>
        <a className="mobile-book-link" href="#booking" aria-label="احجز موعدًا">
          ↗
        </a>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-dot" /> استشارات تقنية، على وقتك</div>
          <h1>
            لا تؤجل
            <br />
            <span>الخطوة</span> القادمة
          </h1>
          <p className="hero-description">
            فكرة تحتاج رأيًا؟ منتج يحتاج وضوحًا؟
            <br />
            احجز جلسة مركّزة مع خبير تقني، وابدأ من هنا
          </p>
          <div className="hero-actions">
            <a className="button button-yellow" href="#booking">
              اختر موعدك <span aria-hidden="true">↗</span>
            </a>
            <a className="text-link" href="#services">استكشف الجلسات <span>↓</span></a>
          </div>
          <div className="hero-proof">
            <span className="proof-star">✳</span>
            <span>بسيطة، واضحة، ومصممة حولك</span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="art-orbit orbit-outer" />
          <div className="art-orbit orbit-inner" />
          <div className="art-core">
            <span className="core-cross">+</span>
            <span className="core-label">YOUR NEXT<br />GOOD IDEA</span>
            <span className="core-arrow">↗</span>
          </div>
          <span className="art-index">QB / 01</span>
          <span className="art-caption">THOUGHTFUL<br />TECH SESSIONS</span>
          <span className="art-star art-star-one">✳</span>
          <span className="art-star art-star-two">✳</span>
        </div>
        <div className="hero-bottom">
          <span>محادثة واحدة قد تغيّر المسار</span>
          <a href="#services"><span className="scroll-line" /> مرّر للاستكشاف</a>
          <span className="hero-count">01 <i>/</i> 03</span>
        </div>
      </section>

      <section className="promise-strip" aria-label="مزايا الحجز">
        <span><b>01</b> وقتك محفوظ</span>
        <span><b>02</b> سعر واضح قبل الحجز</span>
        <span><b>03</b> تجربة تعليمية بلا دفع حقيقي</span>
      </section>

      <section className="services-section" id="services">
        <div className="section-heading">
          <div>
            <p className="section-kicker">01 / اختر نوع الجلسة</p>
            <h2>كل فكرة لها<br /><span>بداية مناسبة</span></h2>
          </div>
          <p className="section-aside">
            نبدأ بسؤال واضح، وننهي بخطوة عملية
            <br />
            اختر موضوعك، ثم دعنا نرتّب الوقت
          </p>
        </div>

        {loadingServices ? (
          <div className="state-panel">نحمّل الجلسات المتاحة…</div>
        ) : services.length === 0 ? (
          <div className="state-panel">
            لا توجد خدمات متاحة الآن. شغّل بيانات QuickBook التعليمية ثم أعد المحاولة
          </div>
        ) : (
          <div className="service-grid">
            {services.map((service, index) => (
              <button
                className={`service-card${selectedServiceId === service.id ? " is-selected" : ""}`}
                key={service.id}
                onClick={() => {
                  setSelectedServiceId(service.id);
                  setLoadingSlots(true);
                  setSlots([]);
                  setSelectedSlotId("");
                  setError("");
                  setBooking(null);
                  setPayment(null);
                  paymentIdempotencyKey.current = null;
                }}
                type="button"
                aria-pressed={selectedServiceId === service.id}
              >
                <span className="service-card-top">
                  <span className="service-number">0{index + 1}</span>
                  <span className="service-arrow">↗</span>
                </span>
                <span className="service-name">{service.name}</span>
                <span className="service-description">{service.description}</span>
                <span className="service-card-bottom">
                  <span>{service.durationMinutes} دقيقة</span>
                  <strong>{formatPrice(service.price, service.currency)}</strong>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="booking-section" id="booking">
        <div className="booking-intro">
          <p className="section-kicker">02 / احجز ببساطة</p>
          <h2>موعدك<br /><span>يبدأ هنا</span></h2>
          <p className="booking-note">
            اختر وقتًا يناسبك، ثم تابع حالة الحجز والدفع عبر بيئات الاختبار
            لا تُستخدم بيانات بطاقة حقيقية
          </p>
          <div className="booking-steps">
            <div><span>01</span><p>اختر جلسة وموعدًا</p></div>
            <div><span>02</span><p>أدخل بيانات التواصل</p></div>
            <div><span>03</span><p>راجع رقم الحجز وحالته</p></div>
          </div>
        </div>

        <div className="booking-card">
          <div className="booking-card-heading">
            <div>
              <span className="booking-label">جلسة جديدة</span>
              <h3>{selectedService?.name ?? "اختر خدمة للبدء"}</h3>
            </div>
            <span className="booking-symbol">↗</span>
          </div>

          <div className="slot-heading">
            <span>المواعيد المتاحة</span>
            <span className="availability-dot">● مباشر</span>
          </div>
          {loadingSlots ? (
            <div className="slot-state">نبحث عن أوقات مناسبة…</div>
          ) : slots.length === 0 ? (
            <div className="slot-state">
              {selectedService
                ? "لا توجد مواعيد متاحة لهذه الخدمة حاليًا"
                : "اختر خدمة لعرض مواعيدها"}
            </div>
          ) : (
            <div className="slot-list">
              {slots.map((slot) => (
                <button
                  className={`slot-option${selectedSlotId === slot.id ? " is-selected" : ""}`}
                  key={slot.id}
                  onClick={() => setSelectedSlotId(slot.id)}
                  type="button"
                  aria-pressed={selectedSlotId === slot.id}
                >
                  <span>{formatSlot(slot.startsAt)}</span>
                  <span className="slot-check">
                    {selectedSlotId === slot.id ? "✓" : "+"}
                  </span>
                </button>
              ))}
            </div>
          )}

          <form className="booking-form" onSubmit={createBooking}>
            <label>
              الاسم
              <input
                autoComplete="name"
                maxLength={100}
                onChange={(event) => setCustomerName(event.target.value)}
                placeholder="كيف نناديك؟"
                required
                value={customerName}
              />
            </label>
            <label>
              البريد الإلكتروني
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
              ما الذي تود مناقشته؟ <span className="optional">(اختياري)</span>
              <textarea
                maxLength={1000}
                onChange={(event) => setCustomerMessage(event.target.value)}
                placeholder="سطر أو سطران يساعداننا على الاستعداد…"
                rows={3}
                value={customerMessage}
              />
            </label>
            {selectedService && selectedSlot && (
              <div className="selection-summary">
                <span>{formatSlot(selectedSlot.startsAt)}</span>
                <strong>{formatPrice(selectedService.price, selectedService.currency)}</strong>
              </div>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
            <button
              className="button button-yellow submit-button"
              disabled={
                submitting ||
                loadingServices ||
                loadingSlots ||
                !selectedService ||
                !selectedSlotId
              }
              type="submit"
            >
              {submitting ? "جارٍ حفظ الحجز…" : "تأكيد الحجز"}
              <span aria-hidden="true">↗</span>
            </button>
            <p className="demo-disclaimer">
              الدفع محاكاة محلية أو Sandbox — لا تستخدم بيانات بطاقة حقيقية
            </p>
          </form>

          {booking && (
            <div className="booking-result" aria-live="polite">
              <div className="result-topline">
                <span className="result-check">✓</span>
                <span>تم حفظ حجزك</span>
                <span className={`status-pill status-${booking.status.toLowerCase()}`}>
                  {bookingStatus(booking.status)}
                </span>
              </div>
              <p className="booking-code-label">رقم الحجز</p>
              <strong className="booking-code">{booking.bookingCode}</strong>
              <p className="result-details">
                {booking.service.name} · {formatSlot(booking.slot.startsAt)}
              </p>
              {booking.status === "PENDING_PAYMENT" && (
                <>
                  <p className="pending-note">
                    الحجز مؤقت لمدة 15 دقيقة؛ أكمل الدفع التجريبي لتأكيده
                  </p>
                  {payment?.status !== "PROCESSING" && (
                    <div className="payment-controls">
                      <label>
                        مزود الدفع
                        <select
                          onChange={(event) => {
                            setSelectedProvider(
                              event.target.value as PaymentProviderName,
                            );
                            setPayment(null);
                            paymentIdempotencyKey.current = null;
                          }}
                          value={selectedProvider}
                        >
                          {paymentProviders.providers.map((provider) => (
                            <option key={provider} value={provider}>
                              {providerLabels[provider]}
                            </option>
                          ))}
                        </select>
                      </label>
                      {selectedProvider === "MOCK" && (
                        <label>
                          نتيجة المحاكاة
                          <select
                            onChange={(event) =>
                              setMockOutcome(
                                event.target.value as MockPaymentOutcome,
                              )
                            }
                            value={mockOutcome}
                          >
                            <option value="SUCCESS">نجاح</option>
                            <option value="FAILURE">فشل</option>
                            <option value="REFUSED">رفض</option>
                            <option value="DELAYED">معالجة متأخرة</option>
                            <option value="TIMEOUT">انتهاء المهلة</option>
                          </select>
                        </label>
                      )}
                      <button
                        className="button button-yellow submit-button"
                        disabled={startingPayment}
                        onClick={startPayment}
                        type="button"
                      >
                        {startingPayment
                          ? "جارٍ بدء الدفع…"
                          : selectedProvider === "MOCK"
                            ? "ابدأ المحاكاة"
                            : "انتقل إلى صفحة الاختبار"}
                        <span aria-hidden="true">↗</span>
                      </button>
                    </div>
                  )}
                  {payment && (
                    <div className="payment-status" aria-live="polite">
                      <strong>{providerLabels[payment.provider]}</strong>
                      <span>{paymentStatusLabels[payment.status]}</span>
                      {payment.status === "PROCESSING" &&
                        payment.provider === "MOCK" && (
                          <button
                            className="cancel-booking"
                            disabled={simulatingEvent}
                            onClick={simulateMockCompletion}
                            type="button"
                          >
                            {simulatingEvent
                              ? "جارٍ تسجيل الحدث…"
                              : "محاكاة وصول Webhook"}
                          </button>
                        )}
                    </div>
                  )}
                  {payment?.status !== "PROCESSING" && (
                    <button
                      className="cancel-booking"
                      disabled={cancelling}
                      onClick={cancelBooking}
                      type="button"
                    >
                      {cancelling ? "جارٍ الإلغاء…" : "إلغاء الحجز"}
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </section>

      <footer className="site-footer">
        <a className="brand" href="#" aria-label="QuickBook الصفحة الرئيسية">
          <span className="brand-mark">Q<span></span></span>
          <span className="brand-copy">
            <strong>QUICKBOOK</strong>
            <small>جلسة. فكرة. خطوة</small>
          </span>
        </a>
        <span>تعلّم الحجز خطوة بخطوة — لا مدفوعات حقيقية</span>
        <a href="#booking">احجز موعدًا <span>↗</span></a>
      </footer>
    </main>
  );
}
