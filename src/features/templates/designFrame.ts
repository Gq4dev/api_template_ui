// Design mode for the rendered preview: drop catalogue images in, select an
// image, drag it elsewhere, resize it from its corner, delete it.
//
// Everything here runs in the PARENT page against the frame's document, which
// is reachable because design mode renders the frame with allow-same-origin.
// The frame itself still executes no script. The frame never changes the
// template either: every gesture is reported as a source offset (the
// data-src-pos marks of annotateSourcePositions) and the parent rewrites the
// source, which re-renders the frame.
import { POS_ATTR } from "./create/placement.logic";

export type PickSide = "before" | "after";

/** A new snippet from the catalogue, or an image already in the template. */
export type DropPayload = { kind: "new"; snippet: string } | { kind: "move"; from: number };

export interface DesignHandlers {
  onDrop: (payload: DropPayload, target: number, side: PickSide) => void;
  onResize: (pos: number, width: number) => void;
  onDelete: (pos: number) => void;
}

/** dataTransfer type a catalogue thumbnail carries its <img> snippet in. */
export const SNIPPET_MIME = "application/x-nta-snippet";
const MOVE_MIME = "application/x-nta-move";

const UI_ATTR = "data-nta-ui";
const ACCENT = "#4c6ef5";

const STYLE = `
  [${POS_ATTR}] { cursor: default; }
  img[${POS_ATTR}] { cursor: grab; }
  [${UI_ATTR}] { position: fixed; z-index: 2147483647; box-sizing: border-box; }
  [${UI_ATTR}="line"] { height: 3px; background: ${ACCENT}; border-radius: 2px;
    pointer-events: none; display: none; }
  [${UI_ATTR}="box"] { border: 2px solid ${ACCENT}; pointer-events: none; display: none; }
  [${UI_ATTR}="handle"] { width: 12px; height: 12px; background: #fff;
    border: 2px solid ${ACCENT}; border-radius: 2px; cursor: nwse-resize; display: none; }
  [${UI_ATTR}="delete"] { width: 20px; height: 20px; border-radius: 10px; border: 0;
    background: #fa5252; color: #fff; font: bold 12px/20px Arial, sans-serif;
    text-align: center; cursor: pointer; display: none; padding: 0; }
`;

/**
 * Wires design mode into a freshly loaded frame document. `handlers` is read on
 * every gesture so the caller can swap callbacks without re-attaching.
 *
 * Returns false when the document could not be prepared — an author's HTML can
 * clobber document properties (`<img name="createElement">`), and then design
 * mode is unavailable rather than half-working.
 */
export function attachDesignMode(doc: Document, handlers: () => DesignHandlers | undefined): boolean {
  try {
    return wire(doc, handlers);
  } catch {
    return false;
  }
}

function wire(doc: Document, handlers: () => DesignHandlers | undefined): boolean {
  const view = doc.defaultView;
  if (!view || !doc.body) return false;

  const style = doc.createElement("style");
  style.textContent = STYLE;
  (doc.head ?? doc.body).appendChild(style);

  const ui = (kind: string, tag = "div") => {
    const el = doc.createElement(tag);
    el.setAttribute(UI_ATTR, kind);
    doc.body.appendChild(el);
    return el as HTMLElement;
  };
  const line = ui("line");
  const box = ui("box");
  const handle = ui("handle");
  const del = ui("delete", "button");
  del.textContent = "✕";
  del.title = "Quitar imagen";

  const isUi = (target: EventTarget | null) =>
    target instanceof view.Element && target.closest(`[${UI_ATTR}]`) !== null;
  const marked = (target: EventTarget | null) =>
    target instanceof view.Element ? target.closest(`[${POS_ATTR}]`) : null;
  const posOf = (el: Element) => Number(el.getAttribute(POS_ATTR));
  const isImage = (el: Element | null): el is HTMLImageElement =>
    el instanceof view.HTMLImageElement && el.hasAttribute(POS_ATTR);

  // --- selection --------------------------------------------------------------
  let selected: HTMLImageElement | null = null;

  function place(el: HTMLElement, left: number, top: number, width?: number, height?: number) {
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    if (width !== undefined) el.style.width = `${width}px`;
    if (height !== undefined) el.style.height = `${height}px`;
    el.style.display = "block";
  }

  function drawSelection() {
    if (!selected) {
      for (const el of [box, handle, del]) el.style.display = "none";
      return;
    }
    const r = selected.getBoundingClientRect();
    place(box, r.left - 3, r.top - 3, r.width + 6, r.height + 6);
    place(handle, r.right - 4, r.bottom - 4);
    place(del, r.right - 8, r.top - 14);
  }

  function select(next: HTMLImageElement | null) {
    selected = next;
    drawSelection();
  }

  doc.addEventListener("scroll", drawSelection, true);
  view.addEventListener("resize", drawSelection);

  // A click selects an image and never follows a link or submits anything.
  doc.addEventListener(
    "click",
    (event) => {
      if (isUi(event.target)) return;
      event.preventDefault();
      const el = marked(event.target);
      select(isImage(el) ? el : null);
    },
    true,
  );

  del.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (selected) handlers()?.onDelete(posOf(selected));
  });

  doc.addEventListener("keydown", (event) => {
    if (!selected || (event.key !== "Delete" && event.key !== "Backspace")) return;
    event.preventDefault();
    handlers()?.onDelete(posOf(selected));
  });

  // --- resize -----------------------------------------------------------------
  handle.addEventListener("pointerdown", (event) => {
    if (!selected) return;
    event.preventDefault();
    event.stopPropagation();
    const image = selected;
    const startX = event.clientX;
    const startWidth = image.getBoundingClientRect().width;
    let width = startWidth;
    handle.setPointerCapture(event.pointerId);

    const move = (e: PointerEvent) => {
      width = Math.max(8, Math.round(startWidth + e.clientX - startX));
      // Live feedback only; the source is rewritten once, on release.
      image.style.width = `${width}px`;
      image.style.height = "auto";
      drawSelection();
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      if (width !== startWidth) handlers()?.onResize(posOf(image), width);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
  });

  // --- drag and drop ----------------------------------------------------------
  let target: { pos: number; side: PickSide } | null = null;

  const accepts = (event: DragEvent) => {
    const types = Array.from(event.dataTransfer?.types ?? []);
    return types.includes(SNIPPET_MIME) || types.includes(MOVE_MIME);
  };

  function hideLine() {
    line.style.display = "none";
    target = null;
  }

  // Only images move; anything else the author wrote stays put.
  doc.addEventListener("dragstart", (event) => {
    const el = marked(event.target);
    if (!isImage(el) || !event.dataTransfer) {
      event.preventDefault();
      return;
    }
    select(null);
    event.dataTransfer.setData(MOVE_MIME, String(posOf(el)));
    event.dataTransfer.effectAllowed = "move";
  });

  doc.addEventListener("dragover", (event) => {
    if (!accepts(event)) return;
    const el = marked(event.target);
    if (!el) {
      hideLine();
      return;
    }
    event.preventDefault();
    const r = el.getBoundingClientRect();
    const side: PickSide = event.clientY < r.top + r.height / 2 ? "before" : "after";
    target = { pos: posOf(el), side };
    place(line, r.left, (side === "before" ? r.top : r.bottom) - 2, r.width);
  });

  doc.addEventListener("dragleave", (event) => {
    if (event.relatedTarget === null) hideLine();
  });
  doc.addEventListener("dragend", hideLine);

  doc.addEventListener("drop", (event) => {
    event.preventDefault();
    const at = target;
    hideLine();
    if (!at || !event.dataTransfer) return;
    const snippet = event.dataTransfer.getData(SNIPPET_MIME);
    const from = event.dataTransfer.getData(MOVE_MIME);
    // Any page can put data under this type in a drag, so only a lone <img>
    // gets in; anything else dropped here is ignored.
    if (snippet) {
      if (/^<img\s[^<]*>$/.test(snippet.trim())) {
        handlers()?.onDrop({ kind: "new", snippet }, at.pos, at.side);
      }
    }
    else if (from !== "") handlers()?.onDrop({ kind: "move", from: Number(from) }, at.pos, at.side);
  });

  return true;
}
