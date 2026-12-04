"use client";

import { useState } from "react";
import BrandMark from "./BrandMark";
import { BRAND } from "@/lib/brand";

export type View = "board" | "list" | "overview" | "team";

const NAV: { key: View; label: string; icon: React.ReactNode }[] = [
  {
    key: "board",
    label: "Board",
    icon: (
      <svg viewBox="0 0 20 20" aria-hidden><rect x="2.5" y="3" width="4.5" height="14" rx="1.5" /><rect x="7.75" y="3" width="4.5" height="9" rx="1.5" /><rect x="13" y="3" width="4.5" height="11.5" rx="1.5" /></svg>
    ),
  },
  {
    key: "list",
    label: "List",
    icon: (
      <svg viewBox="0 0 20 20" aria-hidden><path d="M7 5h10M7 10h10M7 15h10" /><circle cx="3.5" cy="5" r="1" /><circle cx="3.5" cy="10" r="1" /><circle cx="3.5" cy="15" r="1" /></svg>
    ),
  },
  {
    key: "overview",
    label: "Overview",
    icon: (
      <svg viewBox="0 0 20 20" aria-hidden><path d="M3 17V9M8 17V4M13 17v-6M18 17V7" /></svg>
    ),
  },
  {
    key: "team",
    label: "Team",
    icon: (
      <svg viewBox="0 0 20 20" aria-hidden><circle cx="7.5" cy="7" r="3" /><path d="M2 17c.6-3 2.9-4.5 5.5-4.5S12.4 14 13 17" /><circle cx="14.5" cy="6.5" r="2.2" /><path d="M14 11.2c2.1.1 3.6 1.5 4 4.3" /></svg>
    ),
  },
];

export default function AppShell({
  view,
  onView,
  me,
  extraNav,
  onAccount,
  children,
}: {
  view: View;
  onView?: (v: View) => void;
  me: { name: string; role: "admin" | "member" };
  extraNav?: React.ReactNode;
  onAccount?: () => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const items = NAV.filter((n) => n.key !== "team" || me.role === "admin");

  const go = (v: View) => {
    setOpen(false);
    if (v === "team") return void (window.location.href = "/team");
    if (onView) onView(v);
    else window.location.href = `/?view=${v}`;
  };

  return (
    <div className="shell">
      <aside className={open ? "sidebar open" : "sidebar"}>
        <div className="sb-brand">
          <BrandMark size={30} />
          <div>
            <div className="sb-company">{BRAND.company}</div>
            <div className="sb-product">{BRAND.team} close</div>
          </div>
        </div>
        <nav className="sb-nav" aria-label="Views">
          {items.map((n) => (
            <button key={n.key} className={view === n.key ? "sb-item on" : "sb-item"} aria-current={view === n.key ? "page" : undefined} onClick={() => go(n.key)}>
              {n.icon}
              {n.label}
            </button>
          ))}
        </nav>
        {extraNav && <div className="sb-extra">{extraNav}</div>}
        <div className="sb-user">
          <button className="sb-me" onClick={onAccount} title="Account and password">
            <span className="sb-avatar">{me.name.trim().charAt(0).toUpperCase()}</span>
            <span>
              <span className="sb-name">{me.name}</span>
              <span className="sb-role">{me.role === "admin" ? "Admin" : "Member"}</span>
            </span>
          </button>
        </div>
      </aside>
      <button className="sb-toggle" aria-label="Menu" onClick={() => setOpen((o) => !o)}>
        <svg viewBox="0 0 20 20" aria-hidden><path d="M3 6h14M3 10h14M3 14h14" /></svg>
      </button>
      {open && <div className="sb-scrim" onClick={() => setOpen(false)} />}
      <main className="main">{children}</main>
    </div>
  );
}
