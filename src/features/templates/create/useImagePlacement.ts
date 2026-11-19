import { useEffect, useRef, useState } from "react";
import { useJinjaPreview } from "../../../queries/useJinjaPreview";
import type { RenderRequest } from "../../../preview/protocol";
import type { PreviewPlacement } from "./PreviewPanel";
import { annotateSourcePositions, placeSnippet } from "./placement.logic";

interface UseImagePlacementArgs {
  html: string;
  onHtmlChange: (html: string) => void;
  /** What to render with, minus the html; null while a preview is not possible. */
  request: Omit<RenderRequest, "html"> | null;
}

/**
 * State for placing a snippet by clicking in the preview.
 *
 * start(snippet) renders a position-annotated copy of the source with its own
 * render (the plain preview is left untouched) and exposes `placement` for the
 * preview panel. A pick inserts the snippet into the real source and ends the
 * mode. The annotated copy is never written anywhere.
 */
export function useImagePlacement({ html, onHtmlChange, request }: UseImagePlacementArgs) {
  const [snippet, setSnippet] = useState<string | null>(null);
  const mutation = useJinjaPreview();
  // The source the on-screen render was made from. Offsets only mean something
  // against that exact text; a click on a render of an older text is dropped and
  // the re-render already under way replaces it.
  const renderedFor = useRef<string | null>(null);

  const action = request?.action;
  const actionType = request?.actionType;
  const subject = request?.subject;
  const variant = request?.variant;

  useEffect(() => {
    if (snippet === null || !action || !actionType || !variant) return;
    renderedFor.current = html;
    mutation.mutate({ action, actionType, subject, variant, html: annotateSourcePositions(html) });
    // mutation is stable enough; including it re-fires on its own transitions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snippet, html, action, actionType, subject, variant]);

  function cancel() {
    setSnippet(null);
    renderedFor.current = null;
    mutation.reset();
  }

  const placement: PreviewPlacement | null =
    snippet === null
      ? null
      : {
          result: mutation.data ?? null,
          isRendering: mutation.isPending,
          onCancel: cancel,
          onPick: (pos, side) => {
            if (renderedFor.current !== html || mutation.isPending) return;
            onHtmlChange(placeSnippet(html, snippet, pos, side));
            cancel();
          },
        };

  return { start: setSnippet, placement };
}
