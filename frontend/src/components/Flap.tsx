/**
 * The split-flap display.
 *
 * A Solari board does not fade text in. Each character cell runs mechanically through its
 * alphabet and stops when it reaches the right glyph, so cells holding a letter late in the
 * sequence take visibly longer to arrive. That staggered clatter is the whole identity of the
 * board and the reason this is a real character machine rather than a CSS flip on finished text.
 *
 * Cost control: one `requestAnimationFrame` loop drives every cell of a row, and the loop exits
 * the moment the row has settled. Idle boards run nothing.
 */

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

/** The physical character drum. Order is what makes some glyphs take longer to reach. */
const DRUM = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-/:.?";

const STEP_MS = 34;

function drumIndex(char: string): number {
  const i = DRUM.indexOf(char.toUpperCase());
  return i === -1 ? 0 : i;
}

interface FlapTextProps {
  /** The string to land on. Characters outside the drum are shown as blanks. */
  children: string;
  /** Pad to this many cells so a row's width does not jump between values. */
  cells?: number;
  /** Per-cell size. `md` is body-scale, `xl` is the hero board. */
  size?: "sm" | "md" | "lg" | "xl";
  /** Ink colour for the settled glyph. Defaults to the board's printed white. */
  tone?: string;
  className?: string;
  /** Announced to assistive tech instead of the scrambling characters. */
  label?: string;
}

const SIZES = {
  // `sm` carries board row data at reading distance, so it is sized to be read rather than to be
  // small: at 11px the characters were legible only because you knew what they said.
  sm: { w: "1rem", h: "1.5rem", text: "0.78rem", gap: "2px" },
  md: { w: "1.15rem", h: "1.75rem", text: "0.875rem", gap: "2px" },
  lg: { w: "1.75rem", h: "2.6rem", text: "1.25rem", gap: "3px" },
  xl: { w: "clamp(1.5rem, 4.6vw, 3.1rem)", h: "clamp(2.3rem, 6.8vw, 4.6rem)", text: "clamp(1.05rem, 3.1vw, 2.15rem)", gap: "clamp(2px, 0.5vw, 4px)" },
} as const;

export function FlapText({
  children,
  cells,
  size = "md",
  tone = "var(--board-ink)",
  className = "",
  label,
}: FlapTextProps) {
  const reduce = useReducedMotion();
  const target = (cells ? children.padEnd(cells, " ") : children).toUpperCase();

  // Reduced motion gets the settled string immediately — the board is still a board, it just
  // does not clatter. Rendering the same markup keeps the two paths visually identical at rest.
  const [shown, setShown] = useState<string>(() => (reduce ? target : " ".repeat(target.length)));
  const frame = useRef(0);

  useEffect(() => {
    if (reduce) {
      setShown(target);
      return;
    }

    const goals = [...target].map(drumIndex);
    // Cells start together and stop as each reaches its glyph, which produces the stagger for
    // free. A random head start would only blur that.
    const current = new Array(goals.length).fill(0);
    const start = performance.now();
    let settled = false;

    const tick = (now: number) => {
      const step = Math.floor((now - start) / STEP_MS);
      let done = true;

      for (let i = 0; i < goals.length; i++) {
        const next = Math.min(step, goals[i]);
        current[i] = next;
        if (next < goals[i]) done = false;
      }

      setShown(current.map((i) => DRUM[i]).join(""));

      if (done) {
        settled = true;
        return;
      }
      frame.current = requestAnimationFrame(tick);
    };

    frame.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame.current);
      if (!settled) setShown(target);
    };
  }, [target, reduce]);

  const s = SIZES[size];

  return (
    <span
      // Wraps rather than clips: a nineteen-cell fingerprint is wider than a phone, and a board
      // that silently cuts off the last four characters of a key is worse than one that runs to a
      // second line.
      className={`inline-flex flex-wrap ${className}`}
      style={{ gap: s.gap }}
      role="img"
      aria-label={label ?? target.trim()}
    >
      {[...shown].map((char, i) => (
        <span
          key={i}
          aria-hidden
          className="flap flap-lit flap-hinge"
          style={{
            width: s.w,
            height: s.h,
            fontSize: s.text,
            fontWeight: 600,
            color: tone,
            lineHeight: 1,
          }}
        >
          {char === " " ? " " : char}
        </span>
      ))}
    </span>
  );
}

/**
 * A single flap position with no card in it.
 *
 * Used once on the landing page, for the signing key. The board is mechanically unable to display
 * something it was never given, which is the product's actual security claim rendered as an
 * absence rather than asserted in a sentence.
 */
export function FlapEmpty({ cells = 8, size = "md" }: { cells?: number; size?: keyof typeof SIZES }) {
  const s = SIZES[size];
  return (
    <span
      className="inline-flex flex-wrap"
      style={{ gap: s.gap }}
      role="img"
      aria-label="Nothing on file"
    >
      {Array.from({ length: cells }, (_, i) => (
        <span
          key={i}
          aria-hidden
          className="flap flap-empty flap-hinge"
          style={{ width: s.w, height: s.h }}
        />
      ))}
    </span>
  );
}
