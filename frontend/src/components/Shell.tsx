/**
 * The concourse.
 *
 * The header is a signage rail, not a floating glass bar: it sits flat on the wall, scored off
 * with a hairline, and does not blur what passes under it. The mark is a single flap card — the
 * smallest possible piece of the board, and the one shape on this site nothing else uses.
 */

import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";

const NAV = [
  { to: "/verify", label: "Check a certificate" },
  { to: "/portal", label: "Institutions" },
];

type Theme = "light" | "dark" | "system";
const THEME_KEY = "trustcert.theme";

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);
}

function useTheme() {
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem(THEME_KEY) as Theme | null) ?? "system",
  );

  useEffect(() => {
    applyTheme(theme);
    if (theme === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const resolved =
    theme === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : theme;

  return { resolved, toggle: () => setTheme(resolved === "dark" ? "light" : "dark") };
}

/** One flap card carrying the initials, then the name in board caps. */
function Wordmark({ size = "md" }: { size?: "md" | "lg" }) {
  const dim = size === "lg" ? "h-9 w-8 text-[15px]" : "h-7 w-6 text-[12px]";
  return (
    <Link to="/" className="inline-flex items-center gap-2.5">
      <span
        className={`flap flap-lit flap-hinge shrink-0 font-semibold ${dim}`}
        style={{ color: "var(--amber)" }}
        aria-hidden
      >
        TC
      </span>
      <span
        className="font-semibold tracking-[-0.02em] text-[var(--ink)]"
        style={{ fontSize: size === "lg" ? "1.15rem" : "1rem" }}
      >
        TrustCert
      </span>
    </Link>
  );
}

export function Shell() {
  const { resolved, toggle } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  useEffect(() => setMenuOpen(false), [location.pathname]);

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[var(--concourse)]">
      <header className="sticky top-0 z-40 border-b border-[var(--rule)] bg-[var(--concourse)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-5">
          <Wordmark />

          <nav className="hidden items-center gap-1 md:flex">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `signage rounded-[var(--radius-panel)] px-3 py-2 transition-colors ${
                    isActive
                      ? "text-[var(--ink)] bg-[var(--concourse-sunken)]"
                      : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            <ThemeKey resolved={resolved} toggle={toggle} />
          </nav>

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            className="signage rounded-[var(--radius-panel)] border border-[var(--rule-strong)] px-3 py-2 text-[var(--ink-2)] md:hidden"
          >
            {menuOpen ? "Close" : "Menu"}
          </button>
        </div>

        {menuOpen && (
          <nav className="border-t border-[var(--rule)] px-5 py-2 md:hidden">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className="signage block border-b border-[var(--rule)] py-3.5 text-[var(--ink-2)]"
              >
                {item.label}
              </NavLink>
            ))}
            <button
              type="button"
              onClick={toggle}
              className="signage w-full py-3.5 text-left text-[var(--ink-2)]"
            >
              {resolved === "dark" ? "Day concourse" : "Night concourse"}
            </button>
          </nav>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-[var(--rule)] bg-[var(--concourse-sunken)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-5 py-9 sm:flex-row sm:items-center sm:justify-between">
          <Wordmark />
          {/* ink-2, not ink-3: on the sunken concourse the lighter grey lands at 4.3:1, just under
              the floor for body text. */}
          <p className="max-w-sm text-[13px] leading-relaxed text-[var(--ink-2)]">
            Certificates are signed by the institution that issued them. We hold the public half of
            the key and nothing else.
          </p>
        </div>
      </footer>
    </div>
  );
}

/**
 * The theme control, labelled in the world's own words. "Day / night concourse" is what actually
 * changes — the board itself is the same object under either light.
 */
function ThemeKey({ resolved, toggle }: { resolved: string; toggle: () => void }) {
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={`Switch to ${resolved === "dark" ? "day" : "night"} concourse`}
      className="signage ml-2 rounded-[var(--radius-panel)] border border-[var(--rule-strong)] px-2.5 py-2
        text-[var(--ink-2)] transition-colors hover:text-[var(--ink)] hover:border-[var(--ink-3)]"
    >
      {resolved === "dark" ? "Day" : "Night"}
    </button>
  );
}
