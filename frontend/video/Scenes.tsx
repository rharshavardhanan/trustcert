import type { ReactNode } from "react";
import {
  AbsoluteFill,
  Easing,
  Interactive,
  Sequence,
  interpolate,
  useCurrentFrame,
} from "remotion";

import { CERT_HEIGHT, CERT_WIDTH, Certificate } from "./components/Certificate";
import type { CertificateProps } from "./components/Certificate";
import {
  BuildingIcon,
  Caption,
  CheckIcon,
  Chip,
  CloudIcon,
  Headline,
  KeyIcon,
  ProhibitIcon,
  Rise,
  WarningIcon,
} from "./components/primitives";
import { Wordmark } from "./components/Wordmark";
import { COLOR, EASE_OUT, FONT, RADIUS, SHADOW } from "./theme";

/**
 * The seven scenes, one per narration line.
 *
 * Frame numbers inside a scene are scene-relative, and every internal beat is placed against where
 * a phrase actually lands in that line's WAV — measured from narration.json, not guessed. Each
 * scene's header comment quotes the line it is cut to, so re-timing after a script edit means
 * re-reading durations rather than re-deriving intent.
 *
 * Layout rule followed throughout: one idea per frame, content in flex containers, absolute
 * positioning reserved for backgrounds and decoration that sit *on* an element in a slot.
 *
 * `scale` and `translate` are always passed as strings. React appends "px" to unrecognised
 * numeric style values, and `scale: 0.68px` is silently invalid — the card would simply render
 * full size.
 */

const ease = Easing.bezier(...EASE_OUT);

/** Every scene sits on this: centred column, generous safe area, nothing near the edges. */
function Stage({ children, gap = 56 }: { children: ReactNode; gap?: number }) {
  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "column",
        gap,
        padding: "110px 140px",
      }}
    >
      {children}
    </AbsoluteFill>
  );
}

/**
 * The certificate at a fraction of its authored size.
 *
 * The outer box takes the scaled dimensions so the flex layout reserves the right slot; the inner
 * box keeps its authored 760x520 and is visually scaled, centred by the flex container. Scaling a
 * finished layout keeps type proportions identical between scenes — re-laying it out at three
 * different sizes would not.
 */
function ScaledCertificate({
  scale,
  clip = false,
  children,
  ...cert
}: CertificateProps & { scale: number; clip?: boolean; children?: ReactNode }) {
  return (
    <div
      style={{
        position: "relative",
        width: CERT_WIDTH * scale,
        height: CERT_HEIGHT * scale,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        // The scaled card exactly fills this box, so clipping here clips at the visible edge.
        overflow: clip ? "hidden" : "visible",
        borderRadius: RADIUS.surface,
      }}
    >
      <div
        style={{
          flex: "0 0 auto",
          width: CERT_WIDTH,
          height: CERT_HEIGHT,
          scale: String(scale),
        }}
      >
        <Certificate {...cert} />
      </div>
      {children}
    </div>
  );
}

/* --------------------------------------------------------------------------------------------
   1. "A certificate is just a piece of paper. Anyone with an afternoon and a photo editor can
       make one that looks perfect."                                            231f narration
   -------------------------------------------------------------------------------------------- */

export function ProblemScene() {
  const frame = useCurrentFrame();

  // The forgery lands on "...photo editor", ~f150 into the line. Earlier would spoil the sentence;
  // later and the narration has already moved on to the consequence.
  const altered = frame >= 150;

  return (
    <Stage>
      <Interactive.Div
        name="Certificate stage"
        style={{
          scale: interpolate(frame, [0, 26], [0.94, 1.1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: ease,
          }).toFixed(3),
          opacity: interpolate(frame, [0, 22], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: ease,
          }),
        }}
      >
        <Certificate
          grade={altered ? "First Class Honours" : "Third Class"}
          gradeAltered={altered}
        />
      </Interactive.Div>

      {/* `delay` rather than a <Sequence from={…}>: a Sequence renders nothing before its start
          frame, so the caption's slot would appear mid-scene and shove the centred group upward.
          Delaying the fade keeps the slot reserved from frame 0 and the card perfectly still. */}
      <Caption delay={168}>Changed in about thirty seconds.</Caption>
    </Stage>
  );
}

/* --------------------------------------------------------------------------------------------
   2. "So how would you know?"                                                    53f narration
   -------------------------------------------------------------------------------------------- */

export function QuestionScene() {
  const frame = useCurrentFrame();

  // Two and a bit seconds on screen. A symmetric frame is the only thing that reads that fast, so
  // the two documents are laid out identically and differ in exactly one field.
  return (
    <Stage gap={64}>
      <Headline>Which one is real?</Headline>

      <div style={{ display: "flex", alignItems: "center", gap: 60 }}>
        {["First Class Honours", "Third Class"].map((grade, i) => (
          <Interactive.Div
            key={grade}
            name={`Candidate ${i + 1}`}
            style={{
              opacity: interpolate(frame, [6 + i * 6, 24 + i * 6], [0, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
                easing: ease,
              }),
            }}
          >
            <ScaledCertificate scale={0.68} grade={grade} />
          </Interactive.Div>
        ))}
      </div>
    </Stage>
  );
}

/* --------------------------------------------------------------------------------------------
   3. "TrustCert tells you in about three seconds."                               84f narration
   -------------------------------------------------------------------------------------------- */

export function AnswerScene() {
  const frame = useCurrentFrame();

  // The bar completes as "three seconds" finishes, so the claim and its demonstration resolve on
  // the same beat.
  const progress = interpolate(frame, [26, 80], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ease,
  });

  return (
    <Stage gap={58}>
      <Rise name="Lockup">
        <Wordmark />
      </Rise>

      <Interactive.Div
        name="Progress track"
        style={{
          width: 720,
          height: 16,
          borderRadius: RADIUS.chip,
          background: COLOR.rule,
          overflow: "hidden",
          opacity: interpolate(frame, [16, 32], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      >
        <div
          style={{
            width: `${(progress * 100).toFixed(1)}%`,
            height: "100%",
            borderRadius: RADIUS.chip,
            background: COLOR.amber,
          }}
        />
      </Interactive.Div>

      <Rise name="Real" delay={76} distance={14} duration={12}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, color: COLOR.real }}>
          <CheckIcon size={52} />
          <span
            style={{
              fontFamily: FONT.sans,
              fontSize: 54,
              fontWeight: 600,
              letterSpacing: "-0.02em",
            }}
          >
            Real
          </span>
        </div>
      </Rise>
    </Stage>
  );
}

/* --------------------------------------------------------------------------------------------
   4. "When a school issues a certificate, they sign it on their own computer, with a key we
       never receive. So we could not fake one even if we wanted to."            272f narration
   -------------------------------------------------------------------------------------------- */

export function SignScene() {
  // Two beats. Splitting them is what keeps each frame to one idea: first that signing happens,
  // then who holds the key. Shown together it becomes a diagram nobody parses in nine seconds.
  return (
    <>
      <Sequence name="Beat: signing" durationInFrames={132}>
        <SigningBeat />
      </Sequence>
      <Sequence name="Beat: custody" from={132}>
        <CustodyBeat />
      </Sequence>
    </>
  );
}

function SigningBeat() {
  const frame = useCurrentFrame();

  return (
    <Stage gap={52}>
      <Headline>The school signs it.</Headline>

      <ScaledCertificate scale={0.62} grade="First Class Honours">
        {/* Decoration that lands *on* the card, so absolute placement is correct here — it does
            not occupy a slot another element needs. Arrives on the word "sign".
            Pinned to the top-right, which is the only genuinely empty region of the card: at the
            bottom-right it sat squarely on top of the scannable code. */}
        <div
          style={{
            position: "absolute",
            right: -56,
            top: -34,
            display: "flex",
            alignItems: "center",
            gap: 14,
            padding: "18px 30px",
            borderRadius: RADIUS.chip,
            // A board card, not a white pill: the certificate underneath is already white, so a
            // pale chip on it disappeared entirely.
            background: COLOR.boardRaised,
            boxShadow: SHADOW.card,
            rotate: "-4deg",
            opacity: interpolate(frame, [58, 74], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: ease,
            }),
            scale: interpolate(frame, [58, 82], [1.45, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: ease,
            }).toFixed(3),
          }}
        >
          <span style={{ display: "flex", color: COLOR.realBoard }}>
            <CheckIcon size={38} />
          </span>
          <span
            style={{
              fontFamily: FONT.sans,
              fontSize: 34,
              fontWeight: 600,
              color: COLOR.realBoard,
              letterSpacing: "-0.015em",
            }}
          >
            Signed
          </span>
        </div>
      </ScaledCertificate>
    </Stage>
  );
}

function CustodyBeat() {
  // A side-by-side is justified here and nowhere else in the video: the point *is* the contrast
  // between who holds the key and who does not.
  return (
    <Stage gap={60}>
      <Headline>The key never leaves them.</Headline>

      <div style={{ display: "flex", alignItems: "stretch", gap: 56 }}>
        <CustodyCard
          delay={8}
          icon={<BuildingIcon size={92} color={COLOR.ink} />}
          title="Ashfield University"
          keyColor={COLOR.ink}
          keyLabel="Holds the key"
          struck={false}
        />
        <CustodyCard
          delay={24}
          icon={<CloudIcon size={92} color={COLOR.ink3} />}
          title="TrustCert"
          keyColor={COLOR.altered}
          keyLabel="Never receives it"
          struck
        />
      </div>

      <Caption delay={104}>So we could not forge one either.</Caption>
    </Stage>
  );
}

function CustodyCard({
  icon,
  title,
  keyLabel,
  keyColor,
  struck,
  delay,
}: {
  icon: ReactNode;
  title: string;
  keyLabel: string;
  keyColor: string;
  struck: boolean;
  delay: number;
}) {
  return (
    <Rise name={`Custody ${title}`} delay={delay} distance={22}>
      <div
        style={{
          width: 560,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 22,
          padding: "48px 40px",
          borderRadius: RADIUS.surface,
          background: COLOR.raised,
          border: `1px solid ${COLOR.rule}`,
          boxShadow: SHADOW.chip,
        }}
      >
        {icon}
        <span
          style={{
            fontFamily: FONT.sans,
            fontSize: 42,
            fontWeight: 600,
            letterSpacing: "-0.02em",
            color: COLOR.ink,
            textAlign: "center",
          }}
        >
          {title}
        </span>

        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {/* The slash is scoped to the icon box and sits at a true 45°, so it reads as a
              prohibition mark. Struck across the whole row it read as a stray line: a shallow
              rotation over a 350px span drops the ends ~20px and looks like a rendering fault. */}
          <div style={{ position: "relative", display: "flex", width: 54, height: 54 }}>
            <KeyIcon size={54} color={struck ? COLOR.ink3 : keyColor} />
            {struck ? (
              <span
                aria-hidden
                style={{
                  position: "absolute",
                  left: -4,
                  right: -4,
                  top: "50%",
                  height: 5,
                  borderRadius: 3,
                  background: COLOR.altered,
                  rotate: "-45deg",
                }}
              />
            ) : null}
          </div>
          <span
            style={{
              fontFamily: FONT.sans,
              fontSize: 32,
              fontWeight: 500,
              color: struck ? COLOR.altered : keyColor,
            }}
          >
            {keyLabel}
          </span>
        </div>
      </div>
    </Rise>
  );
}

/* --------------------------------------------------------------------------------------------
   5. "You drop the file in. Your own device reads the code printed on it. The certificate itself
       never leaves your hands."                                                222f narration
   -------------------------------------------------------------------------------------------- */

export function DropScene() {
  const frame = useCurrentFrame();

  // The card falls in on "You drop the file in" (0–1.8s), then the scan band sweeps it on
  // "reads the code printed on it" (1.8–4.4s ≈ f54–132).
  const cardScale = 0.78;

  return (
    <Stage gap={54}>
      <Interactive.Div
        name="Dropzone"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 46,
          borderRadius: RADIUS.surface + 12,
          border: `4px dashed ${COLOR.ruleStrong}`,
          background: COLOR.sunken,
        }}
      >
        <Interactive.Div
          name="Dropped file"
          style={{
            translate: `0px ${interpolate(frame, [0, 34], [-240, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: ease,
            }).toFixed(1)}px`,
            opacity: interpolate(frame, [0, 14], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        >
          <ScaledCertificate scale={cardScale} clip grade="First Class Honours">
            {/* Scan band: decoration layered over the card. */}
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 0,
                height: 130,
                background: `linear-gradient(180deg, transparent, ${COLOR.amber}2e, transparent)`,
                borderBottom: `3px solid ${COLOR.amber}`,
                translate: `0px ${interpolate(
                  frame,
                  [54, 132],
                  [-130, CERT_HEIGHT * cardScale],
                  {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                    easing: ease,
                  },
                ).toFixed(1)}px`,
                opacity: interpolate(frame, [54, 62, 122, 134], [0, 1, 1, 0], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                }),
              }}
            />
          </ScaledCertificate>
        </Interactive.Div>
      </Interactive.Div>

      <Caption delay={138}>The file never leaves your device.</Caption>
    </Stage>
  );
}

/* --------------------------------------------------------------------------------------------
   6. "Then you get one of three answers. Real. Altered. Or withdrawn by the school."
                                                                                161f narration
   -------------------------------------------------------------------------------------------- */

export function VerdictScene() {
  // Each chip lands on its own word: "Real." at ~2.1s (f63), "Altered." at ~2.9s (f87),
  // "withdrawn" at ~3.8s (f114).
  return (
    <Stage gap={54}>
      <Headline>Three answers.</Headline>

      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 26 }}>
        <Chip
          label="Real"
          color={COLOR.realBoard}
          icon={<CheckIcon size={54} />}
          delay={63}
        />
        <Chip
          label="Altered"
          color={COLOR.alteredBoard}
          icon={<WarningIcon size={54} />}
          delay={87}
        />
        <Chip
          label="Withdrawn"
          color={COLOR.withdrawnBoard}
          icon={<ProhibitIcon size={54} />}
          delay={114}
        />
      </div>
    </Stage>
  );
}

/* --------------------------------------------------------------------------------------------
   7. "No phone calls. No waiting on a registrar. Just an answer you can trust."  157f narration
   -------------------------------------------------------------------------------------------- */

export function CloseScene() {
  // The lockup holds past the final syllable so the video does not cut to black on the last word.
  return (
    <Stage gap={44}>
      <Rise name="End lockup" duration={26}>
        <Wordmark size={1.15} />
      </Rise>

      <Headline delay={20}>Know if a certificate is real.</Headline>

      {/* No URL on the end card. The project has no registered domain yet — PUBLIC_APP_URL still
          defaults to localhost — and printing one would be a claim the deployment cannot honour.
          Add it here once the real domain exists. */}
      <Rise name="End kicker" delay={44} distance={14}>
        <span
          style={{
            fontFamily: FONT.sans,
            fontSize: 44,
            fontWeight: 400,
            color: COLOR.ink3,
            letterSpacing: "-0.015em",
          }}
        >
          Free to check. Nothing to install.
        </span>
      </Rise>
    </Stage>
  );
}
