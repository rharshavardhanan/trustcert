import { Audio } from "@remotion/media";
import type { ComponentType } from "react";
import { AbsoluteFill, Easing, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";

import narration from "./narration.json";
import {
  AnswerScene,
  CloseScene,
  DropScene,
  ProblemScene,
  QuestionScene,
  SignScene,
  VerdictScene,
} from "./Scenes";
import { COLOR, EASE_OUT } from "./theme";

/**
 * The explainer.
 *
 * Scene boundaries are derived from narration.json rather than written down here, so the pictures
 * cannot drift out of sync with the words. Rewording a line, re-running `npm run narrate` and
 * re-rendering is enough — there is no second list of timings to keep in step.
 */

const SCENES: Record<string, ComponentType> = {
  problem: ProblemScene,
  question: QuestionScene,
  answer: AnswerScene,
  sign: SignScene,
  drop: DropScene,
  verdict: VerdictScene,
  close: CloseScene,
};

export const TOTAL_FRAMES = narration.totalDurationInFrames;

/**
 * A scene runs from its own line until the next line begins, so the pause after a sentence belongs
 * to the scene that earned it. The final scene absorbs the trailing silence.
 */
function sceneWindows() {
  return narration.lines.map((line, i) => {
    const next = narration.lines[i + 1];
    return {
      id: line.id,
      from: line.startFrame,
      durationInFrames: (next ? next.startFrame : TOTAL_FRAMES) - line.startFrame,
    };
  });
}

export function Explainer() {
  return (
    <AbsoluteFill style={{ backgroundColor: COLOR.bg }}>
      <Backdrop />

      {sceneWindows().map(({ id, from, durationInFrames }) => {
        const Scene = SCENES[id];
        if (!Scene) throw new Error(`No scene registered for narration line "${id}"`);

        return (
          <Sequence key={id} name={`Scene: ${id}`} from={from} durationInFrames={durationInFrames}>
            <SceneTransition>
              <Scene />
            </SceneTransition>
          </Sequence>
        );
      })}

      {narration.lines.map((line) => (
        <Sequence
          key={line.id}
          name={`VO: ${line.id}`}
          from={line.startFrame}
          durationInFrames={line.durationInFrames}
        >
          <Audio src={staticFile(line.src)} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}

/**
 * A short cross-fade at each cut. Hard cuts on a narrated explainer read as mistakes, because the
 * voice carries across the boundary while the picture does not.
 */
function SceneTransition({ children }: { children: React.ReactNode }) {
  const frame = useCurrentFrame();

  return (
    <AbsoluteFill
      style={{
        opacity: interpolate(frame, [0, 9], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: Easing.bezier(...EASE_OUT),
        }),
      }}
    >
      {children}
    </AbsoluteFill>
  );
}

/**
 * A single fixed wash behind every scene. It sits outside the per-scene fades so the background
 * stays put across cuts — a background that cross-fades with its content reads as a flicker.
 */
function Backdrop() {
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(120% 80% at 50% 0%, ${COLOR.raised} 0%, ${COLOR.bg} 62%)`,
      }}
    />
  );
}
