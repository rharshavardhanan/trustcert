import { Composition } from "remotion";

import { Explainer, TOTAL_FRAMES } from "./Explainer";
import "./fonts";
import { FPS } from "./script";

/**
 * 1920x1080. The landing page renders the video in a 16:9 card roughly 600px wide on a laptop, so
 * 1080p is already oversampled — but it is the size anyone will expect if the clip is ever reused
 * outside the site, and h264 at this length costs a couple of megabytes either way.
 */
export function RemotionRoot() {
  return (
    <Composition
      id="Explainer"
      component={Explainer}
      durationInFrames={TOTAL_FRAMES}
      fps={FPS}
      width={1920}
      height={1080}
    />
  );
}
