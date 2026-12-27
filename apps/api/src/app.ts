import cors from "cors";
import express from "express";
import { bookingsRouter } from "./modules/bookings/bookings.routes";
import { paymentsRouter } from "./modules/payments/payments.routes";
import { paymentWebhooksRouter } from "./modules/payments/payment-webhooks.routes";
import { adminRouter } from "./modules/admin/admin.routes";
import { servicesRouter } from "./modules/services/services.routes";
import { customerAuthRouter } from "./modules/customer-auth/customer-auth.routes";
import { httpErrorHandler } from "./shared/http-error-handler";

export const app = express();

app.use(
  cors({
    origin: process.env.WEB_URL ?? "http://localhost:3001",
    credentials: true,
  }),
);
app.use("/api/v1/payments/webhooks", paymentWebhooksRouter);
app.use(express.json({ limit: "16kb" }));

app.get("/health", (_request, response) => {
  response.json({ success: true, data: { status: "ok" } });
});

app.use("/api/v1/admin", adminRouter);
app.use("/api/v1/my-bookings", customerAuthRouter);
app.use("/api/v1/services", servicesRouter);
app.use("/api/v1/bookings", bookingsRouter);
app.use("/api/v1/payments", paymentsRouter);

app.use(httpErrorHandler);
export default app;