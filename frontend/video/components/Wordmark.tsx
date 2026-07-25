import { Interactive } from "remotion";

import { COLOR, FONT } from "../theme";

/** The product lockup. Appears in the answer beat and again on the end card. */
export function Wordmark({ size = 1 }: { size?: number }) {
  return (
    <Interactive.Div
      name="Wordmark"
      style={{ display: "flex", alignItems: "center", gap: 22 * size }}
    >
      <svg width={78 * size} height={78 * size} viewBox="0 0 24 24" fill="none">
        <path
          d="M12 2.6 4.4 5.9v6.2c0 4.5 3.1 8.1 7.6 9.3 4.5-1.2 7.6-4.8 7.6-9.3V5.9L12 2.6Z"
          fill={COLOR.amber}
        />
        <path
          d="m8.3 12.1 2.7 2.7 4.7-5"
          stroke={COLOR.ink}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span
        style={{
          fontFamily: FONT.sans,
          fontSize: 76 * size,
          fontWeight: 600,
          letterSpacing: "-0.035em",
          color: COLOR.ink,
        }}
      >
        TrustCert
      </span>
    </Interactive.Div>
  );
}
