import type { CSSProperties, ReactNode } from "react";
import { Easing, Interactive, interpolate, useCurrentFrame } from "remotion";

import { COLOR, EASE_OUT, FONT, RADIUS, SHADOW } from "../theme";

/**
 * Shared scene furniture.
 *
 * Every element here reserves a layout slot and animates *within* it (opacity, translate, scale)
 * rather than travelling into space another element occupies. Absolute positioning is left to
 * backgrounds and decoration only.
 */

const ease = Easing.bezier(...EASE_OUT);

/** Fade-and-rise used by nearly everything. Keyframes stay inline so Studio can edit them. */
export function Rise({
  children,
  delay = 0,
  distance = 28,
  duration = 22,
  style,
  name = "Rise",
}: {
  children: ReactNode;
  delay?: number;
  distance?: number;
  duration?: number;
  style?: CSSProperties;
  name?: string;
}) {
  const frame = useCurrentFrame();

  return (
    <Interactive.Div
      name={name}
      style={{
        opacity: interpolate(frame, [delay, delay + duration], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: ease,
        }),
        // Two values: a single-value `translate` is X-only, which would slide text sideways.
        translate: `0px ${interpolate(frame, [delay, delay + duration], [distance, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: ease,
        }).toFixed(2)}px`,
        ...style,
      }}
    >
      {children}
    </Interactive.Div>
  );
}

/** The one big message per scene. Sized for viewing distance, not for reading up close. */
export function Headline({
  children,
  delay = 0,
  align = "center",
}: {
  children: ReactNode;
  delay?: number;
  align?: CSSProperties["textAlign"];
}) {
  return (
    <Rise name="Headline" delay={delay}>
      <h1
        style={{
          margin: 0,
          maxWidth: 1400,
          fontFamily: FONT.sans,
          fontSize: 104,
          fontWeight: 600,
          lineHeight: 1.08,
          letterSpacing: "-0.03em",
          color: COLOR.ink,
          textAlign: align,
        }}
      >
        {children}
      </h1>
    </Rise>
  );
}

/** Secondary line. Never carries information the narration does not also say. */
export function Caption({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <Rise name="Caption" delay={delay} distance={18}>
      <p
        style={{
          margin: 0,
          maxWidth: 1180,
          fontFamily: FONT.sans,
          fontSize: 54,
          fontWeight: 400,
          lineHeight: 1.32,
          letterSpacing: "-0.015em",
          color: COLOR.ink2,
          textAlign: "center",
        }}
      >
        {children}
      </p>
    </Rise>
  );
}

/**
 * A verdict, posted as a flap card.
 *
 * Matches the site: the board's dark card carries the word in the verdict's ink, with a hinge line
 * across the middle. Tinted pale washes were what the previous, generic build used, and on a
 * limestone ground three pale chips read as one shape repeated three times.
 */
export function Chip({
  label,
  color,
  icon,
  delay = 0,
}: {
  label: string;
  color: string;
  icon: ReactNode;
  delay?: number;
}) {
  const frame = useCurrentFrame();

  return (
    <Interactive.Div
      name={`Chip ${label}`}
      style={{
        position: "relative",
        display: "flex",
        alignItems: "center",
        gap: 20,
        padding: "26px 46px",
        borderRadius: RADIUS.chip,
        background: COLOR.boardRaised,
        boxShadow: SHADOW.card,
        overflow: "hidden",
        opacity: interpolate(frame, [delay, delay + 16], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: ease,
        }),
        // String, not number: React appends "px" to unrecognised numeric style values and
        // `scale: 0.86px` fails silently.
        scale: interpolate(frame, [delay, delay + 20], [0.86, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: ease,
        }).toFixed(3),
      }}
    >
      {/* The upper half catches the hall light, and the hinge splits the card across the middle,
          exactly as the flap cells do on the site. */}
      <span
        aria-hidden
        style={{
          position: "absolute",
          inset: "0 0 50% 0",
          background: COLOR.boardTop,
        }}
      />
      <span
        aria-hidden
        style={{
          position: "absolute",
          insetInline: 0,
          top: "50%",
          height: 2,
          background: COLOR.boardHinge,
          zIndex: 2,
        }}
      />
      <span style={{ display: "flex", color, zIndex: 1 }}>{icon}</span>
      <span
        style={{
          fontFamily: FONT.sans,
          fontSize: 56,
          fontWeight: 600,
          letterSpacing: "-0.02em",
          color,
          zIndex: 1,
        }}
      >
        {label}
      </span>
    </Interactive.Div>
  );
}

/* ------------------------------------------------------------------------------------------- */
/* Icons. Inline SVG rather than an icon package: three glyphs do not justify a dependency, and
   these need to accept a stroke width tuned for 1080p rather than for a 16px web icon.          */
/* ------------------------------------------------------------------------------------------- */

interface IconProps {
  size?: number;
}

export function CheckIcon({ size = 56 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="10" fill="currentColor" />
      <path
        d="m7.6 12.3 2.9 2.9 5.9-6.1"
        stroke={COLOR.raised}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function WarningIcon({ size = 56 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="10" fill="currentColor" />
      <path
        d="M12 7.2v6"
        stroke={COLOR.raised}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="12" cy="16.6" r="1.25" fill={COLOR.raised} />
    </svg>
  );
}

export function ProhibitIcon({ size = 56 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="10" fill="currentColor" />
      <path d="m8.2 15.8 7.6-7.6" stroke={COLOR.raised} strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function KeyIcon({ size = 96, color = COLOR.ink }: IconProps & { color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="8.6" cy="15.4" r="4.1" stroke={color} strokeWidth="1.7" />
      <path
        d="M11.6 12.4 19.4 4.6M16.6 7.4l2.2 2.2M18.6 5.4l2.2 2.2"
        stroke={color}
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BuildingIcon({ size = 96, color = COLOR.ink }: IconProps & { color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path d="M2.8 9.4 12 4.6l9.2 4.8" stroke={color} strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M4.8 10.6v7.8M9.6 10.6v7.8M14.4 10.6v7.8M19.2 10.6v7.8" stroke={color} strokeWidth="1.7" />
      <path d="M2.6 19.4h18.8" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function CloudIcon({ size = 96, color = COLOR.ink }: IconProps & { color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path
        d="M7 18.2h9.6a3.9 3.9 0 0 0 .5-7.77 5.4 5.4 0 0 0-10.35-1.1A3.94 3.94 0 0 0 7 18.2Z"
        stroke={color}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}
