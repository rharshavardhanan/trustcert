/**
 * The primary way people verify a certificate: drop the file in.
 *
 * Two behavioural details, unchanged, that decide whether drag-and-drop feels solid or broken:
 *
 *   - Drag events fire for every child element the pointer crosses, so a naive
 *     dragenter/dragleave pair flickers constantly. A depth counter fixes it.
 *   - The whole window is a drop target, not just the visible rectangle. Users aim at the page,
 *     not at a box, and a file dropped outside the box would otherwise navigate the browser away
 *     from the app to render the PDF.
 *
 * Visually this is now an empty board slot: a recessed bay with unfilled flap positions, waiting
 * for a card to be put in it. The dashed rounded rectangle it replaced is the single most
 * generic component on the web and said nothing about this product.
 */

import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ACCEPTED_TYPES } from "../lib/extract";

interface DropzoneProps {
  onFile: (file: File) => void;
  busy?: boolean;
  busyLabel?: string;
}

export function Dropzone({ onFile, busy, busyLabel }: DropzoneProps) {
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const reduce = useReducedMotion();

  const handleFiles = useCallback(
    (files: FileList | null) => {
      const file = files?.[0];
      if (file) onFile(file);
    },
    [onFile],
  );

  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      dragDepth.current += 1;
      setDragging(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      // Always prevent default, even while busy: without this the browser leaves the app and
      // opens the dropped PDF in the tab.
      e.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      if (!busy) handleFiles(e.dataTransfer?.files ?? null);
    };

    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [busy, handleFiles]);

  // Paste a screenshot straight from the clipboard.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (busy) return;
      const file = Array.from(e.clipboardData?.files ?? [])[0];
      if (file) {
        e.preventDefault();
        onFile(file);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [busy, onFile]);

  const heading = busy
    ? (busyLabel ?? "Reading the certificate")
    : dragging
      ? "Drop it anywhere on the page"
      : "Drop a certificate here";

  const sub = busy
    ? "Happening on your device — the file is not being uploaded"
    : "PDF or photo. You can also paste a screenshot, or click to browse.";

  return (
    <>
      <motion.button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        aria-label="Choose a certificate file to verify"
        animate={reduce ? undefined : { y: dragging ? -2 : 0 }}
        transition={{ duration: 0.16, ease: [0.2, 0.9, 0.15, 1] }}
        className="board group flex w-full flex-col items-center gap-5 px-6 py-12 text-center
          transition-[box-shadow] duration-150 disabled:cursor-wait"
        style={{
          boxShadow: dragging
            ? "var(--shadow-board), inset 0 0 0 2px var(--amber)"
            : "var(--shadow-board)",
        }}
      >
        {/* The empty bay. Cells fill amber while a file is over the page, so the board visibly
            makes room for the card that is about to arrive. */}
        <span aria-hidden className="flex gap-[3px]">
          {Array.from({ length: 7 }, (_, i) => (
            <span
              key={i}
              className="flap flap-hinge"
              style={{
                width: "1.6rem",
                height: "2.4rem",
                background: dragging ? "var(--amber)" : "var(--board-hinge)",
                boxShadow: dragging ? "none" : "inset 0 2px 5px rgb(0 0 0 / 0.6)",
                transition: "background-color 140ms var(--ease-mech)",
                transitionDelay: `${i * 22}ms`,
                ...(busy
                  ? {
                      animation: `flap-settle 900ms ${i * 90}ms infinite var(--ease-mech)`,
                      background: "var(--board-raised)",
                    }
                  : null),
              }}
            />
          ))}
        </span>

        <span>
          <span className="block text-[17px] font-semibold text-[var(--board-ink)]">{heading}</span>
          <span className="mt-1.5 block text-[13px] text-[var(--board-ink-2)]">{sub}</span>
        </span>
      </motion.button>

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_TYPES}
        className="sr-only"
        onChange={(e) => {
          handleFiles(e.target.files);
          // Reset so re-selecting the same file fires change again.
          e.target.value = "";
        }}
      />

      {/* Full-window drop affordance: the target is the page, so the feedback should be too. */}
      {dragging && (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-50"
          style={{ boxShadow: "inset 0 0 0 3px var(--amber)" }}
        />
      )}
    </>
  );
}
