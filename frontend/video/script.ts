/**
 * The explainer script — one source of truth for the narration audio and the scene timing.
 *
 * `scripts/narrate.mjs` synthesises one WAV per line and records how long each came out; the
 * composition then lays the scenes out against those measured durations. Editing a line here and
 * re-running `npm run narrate` re-times the whole video automatically, so the words and the
 * pictures cannot drift apart.
 *
 * Register: consumer. A person checking a job applicant's degree is the audience, not a
 * cryptographer. No "ECDSA", no "SHA-256", no "hash" — the spec is explicit about this.
 */

export const FPS = 30;

/** Silence after a line, in seconds. Beats between scenes, not filler. */
export interface Line {
  /** Stable id — also the WAV filename, so reordering lines does not invalidate the cache. */
  id: string;
  text: string;
  /** Pause held after the line finishes. A scene change wants more air than a comma does. */
  pauseAfter: number;
}

export const LINES: Line[] = [
  {
    id: "problem",
    text: "A certificate is just a piece of paper. Anyone with an afternoon and a photo editor can make one that looks perfect.",
    pauseAfter: 0.35,
  },
  {
    id: "question",
    text: "So how would you know?",
    pauseAfter: 0.5,
  },
  {
    id: "answer",
    text: "TrustCert tells you in about three seconds.",
    pauseAfter: 0.55,
  },
  {
    id: "sign",
    text: "When a school issues a certificate, they sign it on their own computer, with a key we never receive. So we could not fake one even if we wanted to.",
    pauseAfter: 0.4,
  },
  {
    id: "drop",
    text: "You drop the file in. Your own device reads the code printed on it. The certificate itself never leaves your hands.",
    pauseAfter: 0.4,
  },
  {
    id: "verdict",
    text: "Then you get one of three answers. Real. Altered. Or withdrawn by the school.",
    pauseAfter: 0.45,
  },
  {
    id: "close",
    text: "No phone calls. No waiting on a registrar. Just an answer you can trust.",
    pauseAfter: 0.9,
  },
];
