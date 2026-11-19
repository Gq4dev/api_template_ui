import { useEffect, useRef, useState } from "react";
import { useDebouncedValue } from "@mantine/hooks";
import { useJinjaPreview } from "../../../queries/useJinjaPreview";
import type { RenderRequest } from "../../../preview/protocol";
import type { DesignHandlers } from "../designFrame";
import type { PreviewDesign } from "./PreviewPanel";
import {
  annotateSourcePositions,
  moveBeside,
  moveElement,
  placeBeside,
  placeSnippet,
  removeElement,
  replaceElementText,
  setImageAlign,
  setImageWidth,
  textEditable,
} from "./placement.logic";

interface UseDesignModeArgs {
  html: string;
  onHtmlChange: (html: string) => void;
  /** What to render with, minus the html; null while a preview is not possible. */
  request: Omit<RenderRequest, "html"> | null;
}

/**
 * Design mode for the preview: while on, a position-annotated copy of the
 * source is rendered with its own render (the plain preview is untouched) and
 * every gesture in it is turned into a rewrite of the real source.
 *
 * The annotated copy is never written anywhere; only the rewritten source is.
 */
export function useDesignMode({ html, onHtmlChange, request }: UseDesignModeArgs) {
  // On by default: authoring happens in the preview, the HTML is secondary.
  // It shows as soon as a preview can render; turning it off is remembered.
  const [active, setActive] = useState(true);
  const mutation = useJinjaPreview();
  // Typing re-renders a beat later; a gesture's rewrite should not wait long.
  const [debouncedHtml] = useDebouncedValue(html, 200);
  // The source the on-screen render was made from. Offsets only mean something
  // against that exact text, so a gesture on an older render is dropped; the
  // re-render already under way replaces it.
  const renderedFor = useRef<string | null>(null);

  const action = request?.action;
  const actionType = request?.actionType;
  const subject = request?.subject;
  const variant = request?.variant;

  useEffect(() => {
    if (!active || !action || !actionType || !variant) return;
    renderedFor.current = debouncedHtml;
    mutation.mutate({
      action,
      actionType,
      subject,
      variant,
      html: annotateSourcePositions(debouncedHtml),
    });
    // mutation is stable enough; including it re-fires on its own transitions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, debouncedHtml, action, actionType, subject, variant]);

  function exit() {
    setActive(false);
    renderedFor.current = null;
    mutation.reset();
  }

  function rewrite(change: (src: string) => string) {
    if (renderedFor.current !== html || mutation.isPending) return;
    const next = change(html);
    if (next !== html) onHtmlChange(next);
  }

  const handlers: DesignHandlers = {
    onDrop: (payload, target) =>
      rewrite((src) => {
        const { pos, side, cell } = target;
        if (side === "left" || side === "right") {
          if (payload.kind === "move") {
            return moveBeside(src, payload.from, payload.fromCell, pos, side, cell);
          }
          // Only images sit side by side; a layout block goes below instead.
          return /^<img\s/.test(payload.snippet.trim())
            ? placeBeside(src, payload.snippet, pos, side, cell)
            : placeSnippet(src, payload.snippet, pos, "after");
        }
        return payload.kind === "new"
          ? placeSnippet(src, payload.snippet, pos, side)
          : moveElement(src, payload.from, pos, side, payload.fromCell);
      }),
    onResize: (pos, width) => rewrite((src) => setImageWidth(src, pos, width)),
    onAlign: (pos, align) => rewrite((src) => setImageAlign(src, pos, align)),
    onDelete: (pos) => rewrite((src) => removeElement(src, pos)),
    canEditText: (pos) => renderedFor.current === html && textEditable(html, pos),
    onText: (pos, text) => rewrite((src) => replaceElementText(src, pos, text)),
  };

  const design: PreviewDesign | null =
    active && request
    ? {
        result: mutation.data ?? null,
        isRendering: mutation.isPending,
        handlers,
        onExit: exit,
      }
    : null;

  return { active, enter: () => setActive(true), design };
}
