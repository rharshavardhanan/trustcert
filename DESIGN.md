# Design

Recorded from the built interface, not from intention. Where this document and the code disagree,
the code is right and this file is stale.

## The world

**A split-flap departure board on a station concourse.**

The choice is not decorative. A Solari board exists to resolve a question into exactly one public
state, and it is mechanically incapable of displaying a half-answer — which is TrustCert's "three
verdicts, no gradient" rule expressed as an object instead of asserted as a claim. It also matches
the real scene: someone triaging a stack of documents is reading a queue of rows for statuses.

Two grounds, and the distinction is load-bearing:

- **The concourse** is the page. Warm limestone, lit, where you read.
- **The board** is an object placed on it. Matte charcoal, printed, where verdicts are posted.

The board's colours do **not** invert with the theme, because an object does not change colour when
the lights go down. Dark mode moves the concourse to night; the board is the same board.

### The discipline that keeps this out of the AI cluster

Nothing emits light. No glow, no bloom, no saturated halo, no glass. Flap faces are printed card
with a hinge and a cast shadow. If an element looks lit from within, it is wrong. Charcoal plus
amber is one keystroke away from "dark UI with a neon accent"; being *unlit* is what separates them.

## Colour

Tokens live in `frontend/src/styles/global.css`. Full-palette strategy: four named roles plus
neutrals.

| Role | Light | Night | Notes |
|---|---|---|---|
| `--concourse` | `#e7e3da` | `#131416` | Page ground |
| `--concourse-raised` | `#f2efe8` | `#1c1e20` | Panels |
| `--concourse-sunken` | `#dad5ca` | `#0d0e0f` | Alternating bands |
| `--ink` / `--ink-2` / `--ink-3` | `#17181a` / `#4b4e52` / `#5c6064` | inverted | `ink-3` is the floor at 4.7:1 |
| `--rule` / `--rule-strong` | `#c9c3b6` / `#a9a296` | `#2e3134` / `#43474b` | Hairlines |

The board is constant across themes: `--board #1a1b1d`, `--board-raised #232527`, `--board-top
#292b2e` (upper flap half), `--board-hinge #0d0e0f`, `--board-ink #f2efe8`, `--board-ink-2
#9da0a4`, `--board-rule #313336`.

`--amber #e8a317` is board hardware — header strips, the primary key, focus rings. **It is
board-only for text.** On limestone it lands near 1.6:1, so on the concourse it may appear as a
fill behind dark ink and never as ink itself.

Verdicts come in pairs, one for each ground, and are never the sole carrier of meaning — the word
is:

| Verdict | On concourse | On board |
|---|---|---|
| Real | `--real #1d6b45` | `--real-board #56c48d` |
| Altered | `--altered #b32d20` | `--altered-board #ff8a76` |
| Withdrawn | `--withdrawn #5c6369` | `--withdrawn-board #a6aeb6` |

Withdrawn is deliberately desaturated. It is a state change, not an error, and painting it the same
red as a forgery would misinform the reader.

## Type

- **Archivo Variable** — signage, headings, UI. A grotesque with the width and weight range that
  station lettering needs.
- **Martian Mono Variable** — certificate codes, key fingerprints, tabular data. Used for
  measurement and identifiers only, never as a costume for "technical".

Headings run tight: `-0.03em` to `-0.035em`, `leading-[0.98]` to `1.05`. The `signage` utility
(11px, 600, `0.16em`, uppercase) is board furniture — column headers, field labels, status legends,
row actions. It is a consistent system, not an eyebrow scattered over every section.

## The flap — the signature material

`@utility flap` in `global.css`, composed with `flap-lit` and `flap-hinge`. Two hinged halves of
printed card: the upper half catches more light, a dark hairline runs across the middle, the card
casts a hairline shadow.

**The lit overlay sits at `z-index: -1` inside an `isolation: isolate` cell.** An absolutely
positioned pseudo-element paints above in-flow text by default, which silently covered the top half
of every character on the board. That one rule is why the board is legible.

`flap-empty` is a slot with no card in it — recessed, inset shadow, no glyph. It is used once with
intent, for the signing key TrustCert does not hold.

## Motion

The board has exactly **one** authored moment: the flap settle in
`frontend/src/components/Flap.tsx`.

Characters run mechanically through a fixed drum (`" ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-/:.?"`)
and stop on reaching their glyph, so cells holding a late letter take visibly longer to arrive. The
stagger is a consequence of the drum order, not a random delay. One `requestAnimationFrame` loop
drives a whole row and exits on settle; idle boards run nothing. `prefers-reduced-motion` renders
the settled string immediately with identical markup.

There is no per-section scroll reveal. An earlier build had one on every section, which is both the
"identical entrance everywhere" anti-pattern and a robustness hazard — content that starts at
opacity 0 is invisible if the observer never fires.

## Components

Squared, not pilled. Radii are `--radius-flap: 3px` and `--radius-panel: 4px`; station hardware is
rectilinear and the only round thing on the site is a physical lamp.

- **Button** — `key` (amber board key), `panel` (scored concourse control), `quiet`, `danger`. All
  share one gesture: a pressed key travels down 2px and its shadow collapses. It never scales.
- **Board / BoardColumns / BoardRow** — dark housing, amber header strip, rows separated by scored
  rules rather than card gaps, because a board is one continuous piece of hardware. Column widths
  come from a `--board-cols` custom property set by the caller.
- **Notice** — a 3px coloured rule along the *top* edge, like a printed station notice. Not a left
  border on a tinted card.
- **Badge** — a small outlined printed tag.
- **Dropzone** — an empty board bay whose cells fill amber while a file is over the page.
- **ResultSkeleton** — the housing and empty slots, so nothing moves when the verdict lands.

Cards are not the page structure anywhere. Sequences are ruled rows labelled by moment ("On issue",
"On check", "On answer") rather than numbered `01/02/03`.

## Accessibility

- Verdicts are **words on flaps**, with colour agreeing rather than carrying. They survive
  greyscale, colour blindness, and a photograph of someone's screen.
- `FlapText` is `role="img"` with an `aria-label` of the settled string, so assistive tech never
  reads the scrambling characters.
- Pass/fail checks print "Pass" / "Fail" beside the label; no bare coloured dots.
- `--ink-3` was darkened to `#5c6064` to clear 4.5:1 on limestone, and footer body text uses
  `--ink-2` because `ink-3` lands at 4.3:1 on the sunken band.
- Focus is a 2px amber outline with 2px offset.

## Cross-surface

The Remotion explainer in `frontend/video/` mirrors these tokens in its own `theme.ts` (it is
bundled separately and cannot read the site's CSS custom properties). It uses the same limestone
ground, the same Archivo/Martian Mono pairing, and renders its verdict chips as board flap cards
with hinge lines. **Keep the two in step** — the video plays inside a panel on the landing page, so
a palette drift reads immediately as two different products stitched together.
