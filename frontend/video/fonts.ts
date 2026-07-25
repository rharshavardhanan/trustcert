import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

/**
 * Archivo and Martian Mono, the same faces the site uses, loaded from `public/fonts`.
 *
 * `loadFont` registers a `delayRender` handle internally, so no frame is captured until the faces
 * are ready. A plain `@font-face` CSS import does not block the renderer, and the failure mode is
 * a video that silently ships in the fallback system font — invisible in the Studio preview,
 * where the font has long since loaded by the time anyone looks.
 *
 * The latin subsets are enough: every word on screen is English.
 */

export const fontsReady = Promise.all([
  loadFont({
    family: "Archivo",
    url: staticFile("fonts/archivo.woff2"),
    weight: "100 900",
    format: "woff2",
  }),
  loadFont({
    family: "Martian Mono",
    url: staticFile("fonts/martian-mono.woff2"),
    weight: "100 800",
    format: "woff2",
  }),
]);
