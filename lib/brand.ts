/**
 * Branding — change these in one place (or via environment variables on Vercel).
 * To use the real logo, drop it in  public/brand/logo.png  (or .svg and change `logo` below).
 * Until a logo file exists, a monogram is shown instead.
 */
export const BRAND = {
  company: process.env.NEXT_PUBLIC_BRAND_COMPANY || "Stable Money",
  team: process.env.NEXT_PUBLIC_BRAND_TEAM || "Finance",
  product: "Close Tracker",
  monogram: process.env.NEXT_PUBLIC_BRAND_MONOGRAM || "SM",
  /** Main brand colour (buttons, highlights). Use your brand hex. */
  accent: process.env.NEXT_PUBLIC_BRAND_ACCENT || "#1d5c4b",
  logo: process.env.NEXT_PUBLIC_BRAND_LOGO || "/brand/logo.png",
};

export const BRAND_NAME = `${BRAND.company} ${BRAND.team}`; // "Stable Money Finance"
