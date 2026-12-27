import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import "./globals.css";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(site),
  openGraph: { siteName: "Yearwake", title: "Yearwake: see where your year went", description: "Turn your Google Maps Timeline into a film. Your file never leaves your browser.", type: "website" },
  twitter: { card: "summary_large_image" },
  title: "Yearwake: replay your year on a map",
  applicationName: "Yearwake",
  description: "Explore your Google Maps Timeline export privately, in your browser.",
};
export const viewport: Viewport = { themeColor: "#0b0c0e", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="coarse">{children}</body>
    </html>
  );
}
