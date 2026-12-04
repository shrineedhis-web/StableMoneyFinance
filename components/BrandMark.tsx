"use client";

import { useEffect, useState } from "react";
import { BRAND } from "@/lib/brand";

/** Shows public/brand/logo.* once it has loaded; until then (or if there's no logo file) the monogram. */
export default function BrandMark({ size = 32 }: { size?: number }) {
  const [logoOk, setLogoOk] = useState(false);
  useEffect(() => {
    if (!BRAND.logo) return;
    const img = new Image();
    img.onload = () => setLogoOk(true);
    img.src = BRAND.logo;
  }, []);
  if (logoOk)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={BRAND.logo} alt={BRAND.company} className="brand-logo" style={{ height: size }} />;
  return (
    <span className="brand-monogram" style={{ width: size, height: size, fontSize: size * 0.4, borderRadius: size * 0.26 }} role="img" aria-label={BRAND.company}>
      {BRAND.monogram}
    </span>
  );
}
