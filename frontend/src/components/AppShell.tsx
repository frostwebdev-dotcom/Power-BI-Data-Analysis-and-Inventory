"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";

import { NAV_ICONS } from "@/components/icons";
import { SidebarStatus } from "@/components/ApiStatus";
import { SignIn } from "@/components/SignIn";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAuth } from "@/lib/auth";

interface NavItem {
  href: string;
  label: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

/**
 * Navigation grouped by the job being done rather than by table name.
 *
 * "Catalogue" is reference data you maintain; "Ingestion" is the recurring
 * operational loop; "Monitoring" is what you check. A flat list of nine links
 * makes the user work out those relationships for themselves.
 */
const NAV_GROUPS: readonly NavGroup[] = [
  {
    label: "Overview",
    items: [
      { href: "/vendor-inventory", label: "Vendor inventory" },
      { href: "/", label: "Dashboard" },
    ],
  },
  {
    label: "Catalogue",
    items: [
      { href: "/products", label: "Products" },
      { href: "/vendors", label: "Vendors" },
      { href: "/purchasing-policies", label: "Purchasing policies" },
    ],
  },
  {
    label: "Imports and review",
    items: [
      { href: "/imports", label: "Imports" },
      { href: "/profiles", label: "Import profiles" },
      { href: "/automatic-imports", label: "Automatic imports" },
      { href: "/financial-imports", label: "Financial imports" },
      { href: "/exceptions", label: "Exception queue" },
    ],
  },
  {
    label: "Purchasing and monitoring",
    items: [
      { href: "/inbound-evidence", label: "Inbound arrivals" },
      { href: "/replenishment-now", label: "Current replenishment" },
      { href: "/vendor-comparisons", label: "Vendor comparison" },
      { href: "/replenishment-review", label: "Saved replenishment review" },
      { href: "/replenishment-recommendations", label: "Recommendations" },
      { href: "/watchlist", label: "Watchlist" },
      { href: "/availability", label: "Availability" },
      { href: "/audit", label: "Audit log" },
    ],
  },
];

const PAGE_TITLES: Record<string, string> = {
  "/": "Dashboard",
  "/vendor-inventory": "Vendor inventory",
  "/products": "Products",
  "/vendors": "Vendors",
  "/imports": "Imports",
  "/profiles": "Import profiles",
  "/automatic-imports": "Automatic imports",
  "/financial-imports": "Financial imports",
  "/purchasing-policies": "Purchasing policies",
  "/exceptions": "Exception queue",
  "/vendor-comparisons": "Vendor comparison",
  "/inbound-evidence": "Inbound arrivals",
  "/replenishment-now": "Current replenishment",
  "/replenishment-review": "Saved replenishment review",
  "/replenishment-recommendations": "Recommendations",
  "/watchlist": "Watchlist",
  "/availability": "Availability",
  "/audit": "Audit log",
};

function titleFor(pathname: string): string {
  if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname];
  const base = Object.keys(PAGE_TITLES)
    .filter((key) => key !== "/" && pathname.startsWith(key))
    .sort((a, b) => b.length - a.length)[0];
  return base ? PAGE_TITLES[base] ?? "PRMS" : "PRMS";
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const { status, principal, signOut } = useAuth();

  if (status === "loading") {
    return <div className="signin" aria-busy="true" />;
  }
  if (status === "anonymous") {
    return <SignIn />;
  }

  return (
    <div className="app-shell">
      <a className="skip-to-content" href="#main-content">Skip to content</a>
      <aside className="sidebar" onKeyDown={event => {
        if (event.key === "Escape" && menuOpen) {
          setMenuOpen(false);
          menuButton.current?.focus();
        }
      }}>
        <div className="sidebar__brand">
          <span className="brand__mark" aria-hidden="true">
            PR
          </span>
          <span className="brand__text">
            <span className="brand__name">PRMS</span>
            <span className="brand__sub">Purchasing &amp; Replenishment</span>
          </span>
          <button ref={menuButton} className="button mobile-menu" type="button"
            aria-expanded={menuOpen} aria-controls="main-navigation" onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? "Close menu" : "Menu"}
          </button>
        </div>

        <nav id="main-navigation" className={`sidebar__nav${menuOpen ? " is-open" : ""}`} aria-label="Main">
          {NAV_GROUPS.map((group, index) => {
            const links = <ul className="nav__list">
              {group.items.map(item => {
                const Icon = NAV_ICONS[item.href];
                const active = pathname === item.href;
                return <li key={item.href}>
                  <Link href={item.href} onClick={() => setMenuOpen(false)}
                    className={`nav__link${active ? " nav__link--active" : ""}`}
                    aria-current={active ? "page" : undefined}>
                    {Icon && <Icon className="nav__icon" />}{item.label}
                  </Link>
                </li>;
              })}
            </ul>;
            if (index < 2) return <div className="nav__group" key={group.label}>
              <div className="nav__group-label">{group.label}</div>{links}
            </div>;
            return <details className="nav__group nav-tools" key={group.label}
              open={group.items.some(item => item.href === pathname)}>
              <summary>{group.label}</summary>{links}
            </details>;
          })}
        </nav>

        <div className="sidebar__footer">
          <SidebarStatus />
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <span className="topbar__title">{titleFor(pathname)}</span>
          <div className="topbar__actions">
            {principal ? (
              <span className="topbar__user" title={principal.roles.join(", ")}>
                {principal.email}
              </span>
            ) : null}
            <button type="button" className="button button--ghost" onClick={signOut}>
              Sign out
            </button>
            <ThemeToggle />
          </div>
        </header>
        <main className="content" id="main-content" tabIndex={-1}>{children}</main>
      </div>
    </div>
  );
}
