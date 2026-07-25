/**
 * Board furniture.
 *
 * The board is a mounted object: a dark housing, an amber header strip carrying column names, and
 * scored rows beneath it. Rows are separated by rules rather than gaps, because a departure board
 * is one continuous surface and card gaps would break the illusion that this is a single piece of
 * hardware.
 */

import type { ReactNode } from "react";
import { FlapText } from "./Flap";
import type { VerifyStatus } from "../lib/types";

export function Board({
  children,
  title,
  note,
  className = "",
}: {
  children: ReactNode;
  /** The board's own name, in the register of DEPARTURES / ARRIVALS. */
  title?: string;
  /** Right-hand furniture: a legend, a count, a timestamp. */
  note?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`board overflow-hidden ${className}`}>
      {(title || note) && (
        <header
          className="flex items-center justify-between gap-4 px-4 py-2.5 sm:px-6"
          style={{ background: "var(--amber)" }}
        >
          {title && (
            <h2 className="signage" style={{ color: "#17181a" }}>
              {title}
            </h2>
          )}
          {note && (
            <div className="signage" style={{ color: "#17181a", opacity: 0.72 }}>
              {note}
            </div>
          )}
        </header>
      )}
      {children}
    </section>
  );
}

/** Column headers, in the board's small signage caps. */
export function BoardColumns({ children }: { children: ReactNode }) {
  return (
    <div
      className="signage grid gap-4 px-4 py-2.5 sm:px-6"
      style={{
        color: "var(--board-ink-2)",
        gridTemplateColumns: "var(--board-cols)",
        borderBottom: "1px solid var(--board-rule)",
      }}
    >
      {children}
    </div>
  );
}

export function BoardRow({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`board-row grid items-center gap-4 px-4 py-3.5 sm:px-6 ${className}`}
      style={{ gridTemplateColumns: "var(--board-cols)" }}
    >
      {children}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------
   Status.

   Every backend status collapses to one of three postable words. The board has no vocabulary for
   "probably" — that is the entire point of choosing this world — so an unreadable or unknown
   certificate is posted as NOT FOUND rather than as a fourth shade of doubt.
--------------------------------------------------------------------------------------------- */

export interface Posted {
  word: string;
  tone: string;
  boardTone: string;
  /** Plain-language line under the verdict. Never colour alone. */
  gloss: string;
}

export function postedStatus(status: VerifyStatus): Posted {
  switch (status) {
    case "VERIFIED":
      return {
        word: "REAL",
        tone: "var(--real)",
        boardTone: "var(--real-board)",
        gloss: "Signed by the institution, and unchanged since.",
      };
    case "TAMPERED":
      return {
        word: "ALTERED",
        tone: "var(--altered)",
        boardTone: "var(--altered-board)",
        gloss: "Something on this certificate changed after it was signed.",
      };
    case "REVOKED":
      return {
        word: "WITHDRAWN",
        tone: "var(--withdrawn)",
        boardTone: "var(--withdrawn-board)",
        gloss: "Genuinely issued, then withdrawn by the institution.",
      };
    case "EXPIRED":
      return {
        word: "EXPIRED",
        tone: "var(--withdrawn)",
        boardTone: "var(--withdrawn-board)",
        gloss: "Genuinely issued, but past the date it was valid until.",
      };
    default:
      return {
        word: "NOT FOUND",
        tone: "var(--altered)",
        boardTone: "var(--altered-board)",
        gloss: "No certificate with this code has ever been issued through TrustCert.",
      };
  }
}

/** The verdict, posted in flaps. The board's one loud element. */
export function StatusFlap({
  status,
  size = "lg",
}: {
  status: VerifyStatus;
  size?: "md" | "lg" | "xl";
}) {
  const posted = postedStatus(status);
  return (
    <FlapText size={size} tone={posted.boardTone} label={posted.word}>
      {posted.word}
    </FlapText>
  );
}
