/**
 * Video tokens, mirrored from `frontend/src/styles/global.css`.
 *
 * Duplicated rather than imported because Remotion bundles this separately from the Vite app and
 * cannot read the site's CSS custom properties. Keep the two in step: the explainer plays inside a
 * panel on the landing page, so a palette drift here reads immediately as two different products
 * stitched together.
 *
 * The world is a split-flap station board. Two grounds — a warm limestone concourse you read on,
 * and the board as a dark matte object standing on it. Nothing emits light.
 */

export const COLOR = {
  /* concourse */
  bg: "#e7e3da",
  raised: "#f2efe8",
  sunken: "#dad5ca",
  ink: "#17181a",
  ink2: "#4b4e52",
  ink3: "#5c6064",
  rule: "#c9c3b6",
  ruleStrong: "#a9a296",

  /* the board */
  board: "#1a1b1d",
  boardRaised: "#232527",
  boardTop: "#292b2e",
  boardHinge: "#0d0e0f",
  boardInk: "#f2efe8",
  boardInk2: "#9da0a4",
  boardRule: "#313336",

  /* signage */
  amber: "#e8a317",

  /**
   * The editor selection band behind a tampered field. It has to sit on the certificate's own
   * white card, so it cannot be the card colour — that was the bug the mechanical palette swap
   * introduced, and it made the forgery in scene one invisible.
   */
  alteredWash: "#f4ded9",

  /* verdicts, on the concourse and on the board */
  real: "#1d6b45",
  altered: "#b32d20",
  withdrawn: "#5c6369",
  realBoard: "#56c48d",
  alteredBoard: "#ff8a76",
  withdrawnBoard: "#a6aeb6",
} as const;

export const FONT = {
  sans: '"Archivo", ui-sans-serif, system-ui, sans-serif',
  mono: '"Martian Mono", ui-monospace, monospace',
} as const;

export const SHADOW = {
  card: "0 28px 60px -24px rgb(0 0 0 / 0.4), 0 2px 6px rgb(0 0 0 / 0.14)",
  chip: "0 12px 28px -18px rgb(23 24 26 / 0.4)",
} as const;

/** The board's motion: fast and mechanical, not a soft UI ease. Matches `--ease-mech`. */
export const EASE_OUT = [0.2, 0.9, 0.15, 1] as const;

export const RADIUS = { surface: 4, chip: 4, input: 3 } as const;
