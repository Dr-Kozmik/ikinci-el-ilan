import type { Metadata, Viewport } from "next";
import { Montserrat } from "next/font/google";
import type { ReactNode } from "react";
import { Shell } from "../components/shell";
import "./globals.css";

// Poster typeface (Montserrat, OFL). next/font downloads it at build time and serves it from this origin,
// so the CSP's font-src 'self' still holds and no browser request goes to Google.
const montserrat = Montserrat({
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-montserrat",
});

export const metadata: Metadata = {
  // Members-only app: every route is noindex unless it opts in (landing page and static info pages do).
  robots: { index: false, follow: false },
  title: {
    default: "Kampüs360 | Sende durmasın, geleceğe ulaşsın.",
    template: "%s | Kampüs360",
  },
  description:
    "Akdeniz Üniversitesi Mühendislik Fakültesi öğrencileri ve mezunları için karşılıksız kitap, ders notu, araç gereç ve dijital kaynak paylaşım platformu.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#011a46",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="tr" className={montserrat.variable}>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
