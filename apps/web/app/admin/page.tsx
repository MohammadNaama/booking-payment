"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { SiteHeader } from "../_components/site-header";
import { formatPrice, requestApi } from "../_lib/quickbook";
import { t } from "@quickbook/translations";

type AdminService = {
  id: string;
  slug: string;
  name: string;
  description: string;
  durationMinutes: number;
  price: string;
  currency: string;
  isActive: boolean;
  appointmentCount: number;
};

type AdminSlot = {
  id: string;
  serviceId: string;
  startsAt: string;
  endsAt: string;
  status: "AVAILABLE" | "BLOCKED";
  bookingCount: number;
};

type ServiceForm = {
  slug: string;
  name: string;
  description: string;
  durationMinutes: string;
  price: string;
  currency: string;
  isActive: boolean;
};

const EMPTY_SERVICE_FORM: ServiceForm = {
  slug: "",
  name: "",
  description: "",
  durationMinutes: "30",
  price: "",
  currency: "AED",
  isActive: true,
};

function dubaiDateInput(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function dubaiDateTimeInput(value: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

function toDubaiIso(value: string): string {
  return new Date(`${value}:00+04:00`).toISOString();
}

function formatAdminDate(value: string): string {
  return new Intl.DateTimeFormat("ar-AE", {
    timeZone: "Asia/Dubai",
    dateStyle: "full",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function AdminPage() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [services, setServices] = useState<AdminService[]>([]);
  const [selectedServiceId, setSelectedServiceId] = useState("");
  const [slots, setSlots] = useState<AdminSlot[]>([]);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [serviceForm, setServiceForm] =
    useState<ServiceForm>(EMPTY_SERVICE_FORM);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [serviceFormOpen, setServiceFormOpen] = useState(false);
  const [slotStart, setSlotStart] = useState("");
  const [slotStatus, setSlotStatus] =
    useState<AdminSlot["status"]>("AVAILABLE");
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [loginBusy, setLoginBusy] = useState(false);
  const [savingService, setSavingService] = useState(false);
  const [savingSlot, setSavingSlot] = useState(false);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const slotLoadSequenceRef = useRef(0);

  const selectedService =
    services.find((service) => service.id === selectedServiceId) ?? null;

  useEffect(() => {
    const today = dubaiDateInput(new Date());
    setFromDate(today);
    setToDate(addDays(today, 30));
  }, []);

  const loadServices = useCallback(async () => {
    const data = await requestApi<AdminService[]>("/api/v1/admin/services", {
      credentials: "include",
    });
    setServices(data);
    if (data.length === 0) {
      setSlots([]);
    }
    setSelectedServiceId((current) =>
      data.some((service) => service.id === current)
        ? current
        : (data[0]?.id ?? ""),
    );
  }, []);

  const loadSlots = useCallback(
    async (serviceId: string, from: string, to: string) => {
      if (!serviceId) {
        slotLoadSequenceRef.current += 1;
        setSlots([]);
        setLoadingSlots(false);
        return;
      }

      const fromIso = new Date(`${from}T00:00:00+04:00`).toISOString();
      const toIso = new Date(`${to}T23:59:59.999+04:00`).toISOString();
      const query = new URLSearchParams({ from: fromIso, to: toIso });
      const requestSequence = ++slotLoadSequenceRef.current;
      setLoadingSlots(true);
      try {
        const data = await requestApi<AdminSlot[]>(
          `/api/v1/admin/services/${encodeURIComponent(serviceId)}/slots?${query}`,
          { credentials: "include" },
        );
        if (requestSequence === slotLoadSequenceRef.current) {
          setSlots(data);
        }
      } finally {
        if (requestSequence === slotLoadSequenceRef.current) {
          setLoadingSlots(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        await requestApi<{ authenticated: boolean }>(
          "/api/v1/admin/auth/session",
          { credentials: "include" },
        );
        if (!active) return;
        setAuthenticated(true);
        await loadServices();
      } catch (requestError) {
        if (!active) return;
        setAuthenticated(false);
        if (
          requestError instanceof Error &&
          requestError.message !== t("Administrator sign-in is required.")
        ) {
          setError(requestError.message);
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    }

    void checkSession();

    return () => {
      active = false;
    };
  }, [loadServices]);

  useEffect(() => {
    if (!authenticated || !selectedServiceId || !fromDate || !toDate) return;
    loadSlots(selectedServiceId, fromDate, toDate).catch((requestError: unknown) => {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not load appointments."),
      );
    });
  }, [authenticated, fromDate, loadSlots, selectedServiceId, toDate]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginBusy(true);
    setError("");
    try {
      await requestApi<{ authenticated: boolean }>("/api/v1/admin/auth/login", {
        method: "POST",
        credentials: "include",
        body: JSON.stringify({ username, password }),
      });
      setAuthenticated(true);
      setPassword("");
      await loadServices();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not sign in."),
      );
    } finally {
      setLoginBusy(false);
    }
  }

  async function signOut() {
    setError("");
    try {
      await requestApi<{ authenticated: boolean }>("/api/v1/admin/auth/logout", {
        method: "POST",
        credentials: "include",
        body: "{}",
      });
      setAuthenticated(false);
      setServices([]);
      setSlots([]);
      setLoadingSlots(false);
      slotLoadSequenceRef.current += 1;
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not sign out."),
      );
    }
  }

  function startCreateService() {
    setEditingServiceId(null);
    setServiceForm(EMPTY_SERVICE_FORM);
    setServiceFormOpen(true);
    setError("");
  }

  function startEditService(service: AdminService) {
    setEditingServiceId(service.id);
    setServiceForm({
      slug: service.slug,
      name: service.name,
      description: service.description,
      durationMinutes: String(service.durationMinutes),
      price: service.price,
      currency: service.currency,
      isActive: service.isActive,
    });
    setServiceFormOpen(true);
    setError("");
  }

  async function saveService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingService(true);
    setError("");
    setNotice("");
    try {
      const payload = {
        ...serviceForm,
        durationMinutes: Number(serviceForm.durationMinutes),
        price: serviceForm.price,
      };
      const service = editingServiceId
        ? await requestApi<AdminService>(
            `/api/v1/admin/services/${encodeURIComponent(editingServiceId)}`,
            {
              method: "PATCH",
              credentials: "include",
              body: JSON.stringify(payload),
            },
          )
        : await requestApi<AdminService>("/api/v1/admin/services", {
            method: "POST",
            credentials: "include",
            body: JSON.stringify(payload),
          });
      await loadServices();
      setSelectedServiceId(service.id);
      setServiceFormOpen(false);
      setNotice(
        editingServiceId
          ? t("Service details updated.")
          : t("Service created."),
      );
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not save the service."),
      );
    } finally {
      setSavingService(false);
    }
  }

  async function toggleServiceActive(service: AdminService) {
    const action = service.isActive ? "archive" : "restore";
    setBusyAction(action);
    setError("");
    setNotice("");
    try {
      await requestApi<AdminService>(
        `/api/v1/admin/services/${encodeURIComponent(service.id)}`,
        {
          method: "PATCH",
          credentials: "include",
          body: JSON.stringify({
            slug: service.slug,
            name: service.name,
            description: service.description,
            durationMinutes: service.durationMinutes,
            price: service.price,
            currency: service.currency,
            isActive: !service.isActive,
          }),
        },
      );
      await loadServices();
      setNotice(
        service.isActive
          ? t("Service archived. Existing booking history was preserved.")
          : t("Service restored."),
      );
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not update the service status."),
      );
    } finally {
      setBusyAction("");
    }
  }

  function startCreateSlot() {
    const defaultStart = new Date();
    defaultStart.setMinutes(60, 0, 0);
    setSlotStart(dubaiDateTimeInput(defaultStart.toISOString()));
    setSlotStatus("AVAILABLE");
    setEditingSlotId(null);
    setError("");
  }

  function startEditSlot(slot: AdminSlot) {
    setSlotStart(dubaiDateTimeInput(slot.startsAt));
    setSlotStatus(slot.status);
    setEditingSlotId(slot.id);
    setError("");
  }

  async function saveSlot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedService) return;

    setSavingSlot(true);
    setError("");
    setNotice("");
    try {
      const payload = { startsAt: toDubaiIso(slotStart), status: slotStatus };
      if (editingSlotId) {
        await requestApi<AdminSlot>(
          `/api/v1/admin/services/${encodeURIComponent(selectedService.id)}/slots/${encodeURIComponent(editingSlotId)}`,
          {
            method: "PATCH",
            credentials: "include",
            body: JSON.stringify(payload),
          },
        );
      } else {
        await requestApi<AdminSlot>(
          `/api/v1/admin/services/${encodeURIComponent(selectedService.id)}/slots`,
          {
            method: "POST",
            credentials: "include",
            body: JSON.stringify(payload),
          },
        );
      }
      await loadSlots(selectedService.id, fromDate, toDate);
      setEditingSlotId(null);
      setSlotStart("");
      setNotice(
        editingSlotId
          ? t("Appointment updated.")
          : t("Appointment added."),
      );
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not save the appointment."),
      );
    } finally {
      setSavingSlot(false);
    }
  }

  async function deleteSlot(slot: AdminSlot) {
    if (!selectedService) return;
    setBusyAction(slot.id);
    setError("");
    setNotice("");
    try {
      await requestApi<{ deleted: boolean }>(
        `/api/v1/admin/services/${encodeURIComponent(selectedService.id)}/slots/${encodeURIComponent(slot.id)}`,
        {
          method: "DELETE",
          credentials: "include",
        },
      );
      await loadSlots(selectedService.id, fromDate, toDate);
      setNotice(t("Appointment deleted."));
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not delete the appointment."),
      );
    } finally {
      setBusyAction("");
    }
  }

  async function refreshSlots(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      await loadSlots(selectedServiceId, fromDate, toDate);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : t("Could not load appointments."),
      );
    }
  }

  return (
    <main>
      <SiteHeader />
      <section className="admin-page">
        {checkingSession ? (
          <div className="admin-panel admin-state" role="status">{t("Checking administrator access…")}</div>
        ) : !authenticated ? (
          <form className="admin-panel admin-login" onSubmit={signIn}>
            <span className="booking-label">{t("QUICKBOOK / ADMINISTRATION")}</span>
            <h2>{t("Administrator sign in")}</h2>
            <label>
              {t("Username")}
              <input
                autoComplete="username"
                onChange={(event) => setUsername(event.target.value)}
                required
                value={username}
              />
            </label>
            <label>
              {t("Password")}
              <input
                autoComplete="current-password"
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button button-yellow" disabled={loginBusy} type="submit">
              {loginBusy ? t("Signing in…") : t("Sign in")}
            </button>
          </form>
        ) : (
          <>
            {error && <p className="admin-alert form-error" role="alert">{error}</p>}
            {notice && <p className="admin-alert admin-notice" role="status">{notice}</p>}
            <div className="admin-workspace">
              <aside className="admin-panel admin-service-list">
                <div className="admin-panel-heading">
                  <div>
                    <span className="booking-label">{t("CATALOG")}</span>
                    <h2>{t("Services")}</h2>
                  </div>
                  <button
                    aria-label={t("Add service")}
                    className="admin-icon-button"
                    onClick={startCreateService}
                    type="button"
                  >
                    +
                  </button>
                </div>
                {services.length === 0 ? (
                  <p className="admin-muted">{t("No services have been created yet.")}</p>
                ) : (
                  <ul>
                    {services.map((service) => (
                      <li key={service.id}>
                        <button
                          aria-pressed={selectedServiceId === service.id}
                          className={`admin-service-option${selectedServiceId === service.id ? " is-selected" : ""}`}
                          onClick={() => {
                            setSelectedServiceId(service.id);
                            setSlots([]);
                            setServiceFormOpen(false);
                            setEditingSlotId(null);
                            setSlotStart("");
                            setError("");
                          }}
                          type="button"
                        >
                          <span className="admin-service-option-top">
                            <strong>{service.name}</strong>
                            <span className={`admin-status ${service.isActive ? "is-active" : "is-inactive"}`}>
                              {service.isActive ? t("Active") : t("Archived")}
                            </span>
                          </span>
                          <span>{formatPrice(service.price, service.currency)} · {service.appointmentCount} {t("appointments")}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </aside>

              <section className="admin-main-column">
                {serviceFormOpen ? (
                  <form className="admin-panel admin-editor" onSubmit={saveService}>
                    <div className="admin-panel-heading">
                      <div>
                        <span className="booking-label">{t("SERVICE DETAILS")}</span>
                        <h2>{editingServiceId ? t("Edit service") : t("Add a service")}</h2>
                      </div>
                      <button
                        className="admin-secondary-button"
                        onClick={() => setServiceFormOpen(false)}
                        type="button"
                      >
                        {t("Close")}
                      </button>
                    </div>
                    <div className="admin-form-grid">
                      <label>
                        {t("Service name")}
                        <input
                          maxLength={120}
                          onChange={(event) => setServiceForm({ ...serviceForm, name: event.target.value })}
                          required
                          value={serviceForm.name}
                        />
                      </label>
                      <label>
                        {t("Service slug")}
                        <input
                          maxLength={80}
                          onChange={(event) => setServiceForm({ ...serviceForm, slug: event.target.value })}
                          pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                          required
                          value={serviceForm.slug}
                        />
                      </label>
                      <label className="admin-form-wide">
                        {t("Description")}
                        <textarea
                          maxLength={1000}
                          onChange={(event) => setServiceForm({ ...serviceForm, description: event.target.value })}
                          required
                          rows={3}
                          value={serviceForm.description}
                        />
                      </label>
                      <label>
                        {t("Duration in minutes")}
                        <input
                          max={480}
                          min={1}
                          onChange={(event) => setServiceForm({ ...serviceForm, durationMinutes: event.target.value })}
                          required
                          type="number"
                          value={serviceForm.durationMinutes}
                        />
                      </label>
                      <label>
                        {t("Price")}
                        <input
                          max="99999999.99"
                          min="0.01"
                          onChange={(event) => setServiceForm({ ...serviceForm, price: event.target.value })}
                          required
                          step="0.01"
                          type="number"
                          value={serviceForm.price}
                        />
                      </label>
                      <label>
                        {t("Currency")}
                        <input
                          maxLength={3}
                          onChange={(event) => setServiceForm({ ...serviceForm, currency: event.target.value.toUpperCase() })}
                          pattern="[A-Z]{3}"
                          required
                          value={serviceForm.currency}
                        />
                      </label>
                      <label className="admin-checkbox-label">
                        <input
                          checked={serviceForm.isActive}
                          onChange={(event) => setServiceForm({ ...serviceForm, isActive: event.target.checked })}
                          type="checkbox"
                        />
                        {t("Service is active")}
                      </label>
                    </div>
                    <div className="admin-form-actions">
                      <button className="admin-secondary-button" onClick={() => setServiceFormOpen(false)} type="button">
                        {t("Cancel")}
                      </button>
                      <button className="button button-yellow" disabled={savingService} type="submit">
                        {savingService ? t("Saving…") : t("Save service")}
                      </button>
                    </div>
                  </form>
                ) : selectedService ? (
                  <>
                    <section className="admin-panel admin-selected-service">
                      <div>
                        <span className="booking-label">{t("SELECTED SERVICE")}</span>
                        <h2>{selectedService.name}</h2>
                        <p>{selectedService.description}</p>
                        <div className="admin-service-meta">
                          <span>{selectedService.durationMinutes} {t("minutes")}</span>
                          <strong>{formatPrice(selectedService.price, selectedService.currency)}</strong>
                          <span>{selectedService.slug}</span>
                        </div>
                      </div>
                      <div className="admin-service-actions">
                        <button className="admin-secondary-button" onClick={() => startEditService(selectedService)} type="button">
                          {t("Edit service")}
                        </button>
                        <button
                          className={selectedService.isActive ? "admin-danger-button" : "admin-secondary-button"}
                          disabled={busyAction !== ""}
                          onClick={() => void toggleServiceActive(selectedService)}
                          type="button"
                        >
                          {selectedService.isActive ? t("Archive service") : t("Restore service")}
                        </button>
                      </div>
                    </section>

                    <section className="admin-panel admin-appointments">
                      <div className="admin-panel-heading">
                        <div>
                          <span className="booking-label">{t("AVAILABILITY")}</span>
                          <h2>{t("Appointments")}</h2>
                        </div>
                        <button className="button button-yellow admin-add-button" onClick={startCreateSlot} type="button">
                          + {t("Add appointment")}
                        </button>
                      </div>
                      <form className="admin-date-filter" onSubmit={refreshSlots}>
                        <label>
                          {t("From")}
                          <input
                            onChange={(event) => setFromDate(event.target.value)}
                            required
                            type="date"
                            value={fromDate}
                          />
                        </label>
                        <label>
                          {t("To")}
                          <input
                            onChange={(event) => setToDate(event.target.value)}
                            required
                            type="date"
                            value={toDate}
                          />
                        </label>
                        <button className="admin-secondary-button" type="submit">
                          {t("Show appointments")}
                        </button>
                      </form>

                      {slotStart && (
                        <form className="admin-slot-editor" onSubmit={saveSlot}>
                          <strong>
                            {editingSlotId
                              ? t("Edit appointment")
                              : t("Add appointment")}
                          </strong>
                          <label>
                            {t("Date and time")} ({t("Dubai time")})
                            <input
                              onChange={(event) => setSlotStart(event.target.value)}
                              required
                              type="datetime-local"
                              value={slotStart}
                            />
                          </label>
                          <label>
                            {t("Status")}
                            <select
                              onChange={(event) => setSlotStatus(event.target.value as AdminSlot["status"])}
                              value={slotStatus}
                            >
                              <option value="AVAILABLE">{t("Available")}</option>
                              <option value="BLOCKED">{t("Blocked")}</option>
                            </select>
                          </label>
                          <div className="admin-form-actions">
                            <button
                              className="admin-secondary-button"
                              onClick={() => {
                                setEditingSlotId(null);
                                setSlotStart("");
                              }}
                              type="button"
                            >
                              {t("Cancel")}
                            </button>
                            <button className="button button-yellow" disabled={savingSlot} type="submit">
                              {savingSlot
                                ? t("Saving…")
                                : t("Save appointment")}
                            </button>
                          </div>
                        </form>
                      )}

                      {loadingSlots ? (
                        <div className="admin-empty-state" role="status">{t("Loading appointments…")}</div>
                      ) : slots.length === 0 ? (
                        <div className="admin-empty-state">{t("No appointments found in this date range.")}</div>
                      ) : (
                        <ul className="admin-slot-list">
                          {slots.map((slot) => (
                            <li key={slot.id}>
                              <div className="admin-slot-details">
                                <strong>{formatAdminDate(slot.startsAt)}</strong>
                                <span>
                                  {slot.status === "AVAILABLE" ? t("Available") : t("Blocked")}
                                  {" · "}
                                  {slot.bookingCount > 0
                                    ? `${slot.bookingCount} ${t("booking records")}`
                                    : t("No booking records")}
                                </span>
                              </div>
                              <div className="admin-slot-actions">
                                <button
                                  className="admin-secondary-button"
                                  disabled={slot.bookingCount > 0 || busyAction === slot.id}
                                  onClick={() => startEditSlot(slot)}
                                  type="button"
                                >
                                  {t("Edit")}
                                </button>
                                <button
                                  className="admin-danger-button"
                                  disabled={slot.bookingCount > 0 || busyAction === slot.id}
                                  onClick={() => void deleteSlot(slot)}
                                  type="button"
                                >
                                  {busyAction === slot.id ? t("Deleting…") : t("Delete")}
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="admin-footnote">
                        {t("Appointments with booking history cannot be edited or deleted. Service archiving preserves its existing bookings.")}
                      </p>
                    </section>
                  </>
                ) : (
                  <div className="admin-panel admin-empty-state">
                    {t("Create or select a service to manage its appointments.")}
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
