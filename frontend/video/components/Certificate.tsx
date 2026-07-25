import { Interactive, random } from "remotion";

import { COLOR, FONT, RADIUS, SHADOW } from "../theme";

/**
 * The paper certificate that recurs through the video. It is the subject of scenes 1, 2 and 5, so
 * it lives here rather than being redrawn each time — a viewer should recognise the same document
 * being forged, questioned, and then checked.
 *
 * Rendered at a fixed 760x520 and scaled by the caller, so text inside never reflows between
 * scenes. Scaling a laid-out card is predictable; re-laying it out at three sizes is not.
 */

export const CERT_WIDTH = 760;
export const CERT_HEIGHT = 520;

export interface CertificateProps {
  /** The field scenes 1 and 2 tamper with. */
  grade: string;
  /** Paints the grade row as edited. Scene 1 uses it to show forgery being trivial. */
  gradeAltered?: boolean;
  /** Scene 5 lifts the code off the page, so the card needs to be able to hide it. */
  showCode?: boolean;
  /** Dims the card when it is the supporting element rather than the focus. */
  muted?: boolean;
}

export function Certificate({
  grade,
  gradeAltered = false,
  showCode = true,
  muted = false,
}: CertificateProps) {
  return (
    <Interactive.Div
      name="Certificate"
      style={{
        width: CERT_WIDTH,
        height: CERT_HEIGHT,
        display: "flex",
        flexDirection: "column",
        padding: 46,
        borderRadius: RADIUS.surface,
        background: COLOR.raised,
        border: `1px solid ${COLOR.rule}`,
        boxShadow: SHADOW.card,
        opacity: muted ? 0.55 : 1,
      }}
    >
      <header style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <Crest />
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span
            style={{
              fontFamily: FONT.sans,
              fontSize: 26,
              fontWeight: 600,
              letterSpacing: "-0.01em",
              color: COLOR.ink,
            }}
          >
            Ashfield University
          </span>
          <span style={{ fontFamily: FONT.mono, fontSize: 18, color: COLOR.ink3 }}>
            ashfield.edu
          </span>
        </div>
      </header>

      <div
        style={{
          marginTop: 38,
          display: "flex",
          flexDirection: "column",
          gap: 10,
          flex: 1,
        }}
      >
        <span
          style={{
            fontFamily: FONT.sans,
            fontSize: 19,
            fontWeight: 500,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: COLOR.ink3,
          }}
        >
          Bachelor of Science
        </span>
        <span
          style={{
            fontFamily: FONT.sans,
            fontSize: 44,
            fontWeight: 600,
            letterSpacing: "-0.025em",
            color: COLOR.ink,
          }}
        >
          Priya Raghunathan
        </span>

        <div style={{ marginTop: 26, display: "flex", flexDirection: "column", gap: 14 }}>
          <Field label="Awarded" value="14 June 2026" />
          <Field label="Result" value={grade} altered={gradeAltered} />
        </div>
      </div>

      <footer style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
        <span style={{ fontFamily: FONT.mono, fontSize: 18, color: COLOR.ink3 }}>
          TC-4QK2-8H7M
        </span>
        {showCode ? <CodeGlyph /> : <div style={{ width: 104, height: 104 }} />}
      </footer>
    </Interactive.Div>
  );
}

function Field({
  label,
  value,
  altered = false,
}: {
  label: string;
  value: string;
  altered?: boolean;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
      <span
        style={{
          fontFamily: FONT.sans,
          fontSize: 21,
          color: COLOR.ink3,
          width: 130,
        }}
      >
        {label}
      </span>
      <span
        style={{
          fontFamily: FONT.sans,
          fontSize: 25,
          fontWeight: 500,
          color: altered ? COLOR.altered : COLOR.ink,
          // The edited field gets a text-editor selection band. It reads as "someone typed here"
          // far faster than a caption explaining that the value was changed.
          background: altered ? COLOR.alteredWash : "transparent",
          padding: altered ? "5px 13px" : "5px 0",
          marginLeft: altered ? -13 : 0,
          borderRadius: RADIUS.input,
        }}
      >
        {value}
      </span>
    </div>
  );
}

function Crest() {
  return (
    <div
      style={{
        width: 60,
        height: 60,
        borderRadius: RADIUS.chip,
        background: COLOR.sunken,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: FONT.sans,
        fontSize: 25,
        fontWeight: 600,
        // Ink, not amber: signage amber on limestone is about 1.6:1 and unreadable.
        color: COLOR.ink,
      }}
    >
      A
    </div>
  );
}

/**
 * The scannable code on the document. Drawn from a seeded PRNG rather than a real QR encoder: it
 * is a prop, and `random()` with a fixed seed keeps it byte-identical across every frame and every
 * render, which a real encoder in a render loop would not guarantee.
 */
function CodeGlyph() {
  const cells = 11;
  const cell = 104 / cells;

  const modules: { x: number; y: number }[] = [];
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      // Leave the three finder-pattern corners clear; they are drawn as solid squares below.
      const inFinder = (x < 4 && y < 4) || (x > cells - 5 && y < 4) || (x < 4 && y > cells - 5);
      if (inFinder) continue;
      if (random(`qr-${x}-${y}`) > 0.52) modules.push({ x, y });
    }
  }

  return (
    <svg width={104} height={104} viewBox="0 0 104 104">
      <rect width={104} height={104} rx={8} fill={COLOR.raised} />
      {modules.map(({ x, y }) => (
        <rect
          key={`${x}-${y}`}
          x={x * cell}
          y={y * cell}
          width={cell}
          height={cell}
          fill={COLOR.ink}
        />
      ))}
      {[
        [0, 0],
        [104 - 3 * cell, 0],
        [0, 104 - 3 * cell],
      ].map(([fx, fy]) => (
        <g key={`${fx}-${fy}`}>
          <rect
            x={fx}
            y={fy}
            width={3 * cell}
            height={3 * cell}
            fill="none"
            stroke={COLOR.ink}
            strokeWidth={cell * 0.8}
          />
        </g>
      ))}
    </svg>
  );
}
