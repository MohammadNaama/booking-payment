import type { Metadata } from "next";
import "@fontsource-variable/noto-kufi-arabic";
import "./globals.css";

export const metadata: Metadata = {
  title: "QuickBook — جلسة. فكرة. خطوة",
  description: "احجز استشارتك التقنية القادمة مع QuickBook",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ar" dir="rtl" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
