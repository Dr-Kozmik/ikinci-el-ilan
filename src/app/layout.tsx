import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Shell } from "../components/shell";
import "./globals.css";

export const metadata: Metadata = {
  // Members-only app: every route is noindex unless it opts in (the public landing page does in app/page.tsx).
  robots: { index: false, follow: false },
  title: {
    default: "Kampüs360 | Kampüsünde kitap paylaş",
    template: "%s | Kampüs360",
  },
  description: "Akdeniz Üniversitesi pilotunda ders kitaplarını karşılıksız ver, takas et, ihtiyacın olanı bul.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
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
