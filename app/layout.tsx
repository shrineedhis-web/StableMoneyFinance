import "./globals.css";
import type { Metadata } from "next";
import { BRAND, BRAND_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: `${BRAND_NAME} · ${BRAND.product}`,
  description: `Month-end close tracker for the ${BRAND.company} ${BRAND.team.toLowerCase()} team, synced with Slack`,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" style={{ ["--accent" as string]: BRAND.accent }}>
      <body>{children}</body>
    </html>
  );
}
