import type { Metadata } from "next";
import "@fontsource-variable/noto-kufi-arabic";
import "./globals.css";
import { t } from "@quickbook/translations";

export const metadata: Metadata = {
  title: t("QuickBook — A session. An idea. A step"),
  description: t("Book your next technology consultation with QuickBook"),
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ar" dir="rtl" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
