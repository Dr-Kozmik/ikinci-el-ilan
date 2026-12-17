import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Shell } from "../components/shell";
import "./globals.css";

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
  themeColor: "#061832",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="tr">
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
