ALTER TYPE "PaymentProvider" ADD VALUE 'STRIPE';
ALTER TYPE "PaymentProvider" ADD VALUE 'PAYPAL';

ALTER TABLE "Payment" ADD COLUMN "checkoutUrl" TEXT;
