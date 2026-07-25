/**
 * Shared primitives, in the board's vocabulary.
 *
 * Nothing here is a pill and nothing is a rounded card. Station hardware is rectilinear and
 * squared off at 3–4px, controls read as pressed keys or scored panels, and the only round thing
 * on the site is a physical lamp. Radii, weight and the mechanical ease are what make an ordinary
 * button belong to this world rather than sitting inside it as a stock part.
 */

import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
import { forwardRef, useId } from "react";

type Tone = "real" | "altered" | "withdrawn" | "neutral";

const TONE: Record<Tone, string> = {
  real: "var(--real)",
  altered: "var(--altered)",
  withdrawn: "var(--withdrawn)",
  neutral: "var(--ink-2)",
};

/* --- button -------------------------------------------------------------------------------- */

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** `key` is the amber board key; `panel` is a scored concourse control; `quiet` is a bare label. */
  variant?: "key" | "panel" | "quiet" | "danger";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "key", size = "md", loading, children, className = "", disabled, ...rest },
  ref,
) {
  const sizes = {
    sm: "h-8 px-3 text-[12px]",
    md: "h-11 px-5 text-[13px]",
    lg: "h-14 px-7 text-[15px]",
  };

  // A pressed key travels down; it does not scale. The 1px translate plus a collapsing shadow is
  // the whole interaction, and it is the same gesture on every control.
  const variants: Record<string, string> = {
    key: "text-[#17181a] bg-[var(--amber)] hover:brightness-[1.06] shadow-[0_2px_0_rgb(0_0_0/0.35)] active:translate-y-[2px] active:shadow-none",
    panel:
      "text-[var(--ink)] bg-[var(--concourse-raised)] border border-[var(--rule-strong)] hover:border-[var(--ink-3)] shadow-[0_2px_0_var(--rule)] active:translate-y-[2px] active:shadow-none",
    quiet: "text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--concourse-sunken)]",
    danger:
      "text-[var(--concourse-raised)] bg-[var(--altered)] hover:brightness-110 shadow-[0_2px_0_rgb(0_0_0/0.3)] active:translate-y-[2px] active:shadow-none",
  };

  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={`signage inline-flex items-center justify-center gap-2 whitespace-nowrap
        rounded-[var(--radius-panel)] transition-[filter,border-color,background-color,transform,box-shadow]
        duration-100 ease-[var(--ease-mech)]
        disabled:pointer-events-none disabled:opacity-40
        ${sizes[size]} ${variants[variant]} ${className}`}
      {...rest}
    >
      {loading && <Ticker />}
      {children}
    </button>
  );
});

/** A loading indicator in the board's language: cells stepping, not a spinner. */
function Ticker() {
  return (
    <span aria-hidden className="inline-flex gap-[2px]">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="block h-2.5 w-[3px] bg-current opacity-30"
          style={{ animation: `flap-settle 640ms ${i * 160}ms infinite var(--ease-mech)` }}
        />
      ))}
    </span>
  );
}

/* --- input --------------------------------------------------------------------------------- */

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
  /** Certificate codes and keys are data: render them in the mono face with tabular figures. */
  mono?: boolean;
}

export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field(
  { label, hint, error, mono, className = "", ...rest },
  ref,
) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="signage text-[var(--ink-2)]">
        {label}
      </label>
      {hint && !error && (
        <p id={`${id}-hint`} className="text-[13px] leading-snug text-[var(--ink-3)]">
          {hint}
        </p>
      )}
      <input
        ref={ref}
        id={id}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        className={`h-11 rounded-[var(--radius-panel)] border bg-[var(--concourse-raised)] px-3
          text-[15px] text-[var(--ink)] placeholder:text-[var(--ink-3)]
          transition-colors duration-100
          focus:border-[var(--amber)] focus:outline-none
          ${mono ? "code tracking-[0.06em]" : ""}
          ${error ? "border-[var(--altered)]" : "border-[var(--rule-strong)]"} ${className}`}
        {...rest}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-[13px] text-[var(--altered)]">
          {error}
        </p>
      )}
    </div>
  );
});

/* --- badge --------------------------------------------------------------------------------- */

/** A small printed tag. Squared, ruled, never a pill. */
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  const fg = TONE[tone];
  return (
    <span
      className="signage inline-flex items-center gap-1.5 rounded-[var(--radius-flap)] border px-2 py-1"
      style={{ color: fg, borderColor: fg }}
    >
      {children}
    </span>
  );
}

/* --- notice -------------------------------------------------------------------------------- */

/**
 * A posted notice. The tone colour is a 3px rule along the top edge, the way a station notice is
 * printed with a coloured header band — not a left border on a tinted card.
 */
export function Notice({
  tone = "neutral",
  title,
  children,
}: {
  tone?: Tone;
  title?: string;
  children: ReactNode;
}) {
  const fg = TONE[tone];
  return (
    <div
      className="rounded-[var(--radius-panel)] bg-[var(--concourse-raised)] p-4 text-[14px]"
      style={{ borderTop: `3px solid ${fg}`, boxShadow: "var(--shadow-panel)" }}
    >
      {title && (
        <p className="signage mb-1.5" style={{ color: fg }}>
          {title}
        </p>
      )}
      <div className="leading-relaxed text-[var(--ink-2)]">{children}</div>
    </div>
  );
}

/* --- data ---------------------------------------------------------------------------------- */

export function Mono({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`code text-[13px] text-[var(--ink-2)] ${className}`}>{children}</span>;
}

/**
 * The waiting board: rows present, characters not yet arrived. Shaped like the result it precedes
 * so nothing moves when the verdict lands.
 */
export function ResultSkeleton() {
  return (
    <div className="board overflow-hidden" aria-hidden>
      <div className="h-9" style={{ background: "var(--amber)", opacity: 0.35 }} />
      <div className="px-4 py-6 sm:px-6">
        <div className="flex gap-[3px]">
          {Array.from({ length: 7 }, (_, i) => (
            <span
              key={i}
              className="flap flap-empty flap-hinge"
              style={{ width: "1.75rem", height: "2.6rem" }}
            />
          ))}
        </div>
        <div className="mt-6 space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="board-row flex gap-4 pt-3">
              <div className="h-3 w-28 bg-[var(--board-rule)]" />
              <div className="h-3 flex-1 bg-[var(--board-rule)]" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
