// Design mode for the rendered preview: drop catalogue images and layout
// blocks in; select a block to drag it elsewhere or delete it; resize and align
// images; double-click plain text to edit it in place.
//
// Everything here runs in the PARENT page against the frame's document, which
// is reachable because design mode renders the frame with allow-same-origin.
// The frame itself still executes no script. The frame never changes the
// template either: every gesture is reported as a source offset (the
// data-src-pos marks of annotateSourcePositions) and the parent rewrites the
// source, which re-renders the frame.
import { isDroppableSnippet } from "./create/blockSnippets";
import { POS_ATTR, type BesideSide, type ImageAlign } from "./create/placement.logic";

export type PickSide = "before" | "after";

/**
 * A new snippet from the catalogue, or a block already in the template.
 * `fromCell` is the row cell a moved image sat alone in, which leaves with it.
 */
export type DropPayload =
  | { kind: "new"; snippet: string }
  | { kind: "move"; from: number; fromCell?: number };

/**
 * Where a drop lands: above/below a block, or left/right of an image. `cell`
 * is the row cell that image sits alone in, so a drop beside it grows the row.
 */
export interface DropTarget {
  pos: number;
  side: PickSide | BesideSide;
  cell?: number;
}

export interface DesignHandlers {
  onDrop: (payload: DropPayload, target: DropTarget) => void;
  onResize: (pos: number, width: number) => void;
  onAlign: (pos: number, align: ImageAlign) => void;
  onDelete: (pos: number) => void;
  /** Whether the element's source text is plain (no Jinja, no child tags). */
  canEditText: (pos: number) => boolean;
  onText: (pos: number, text: string) => void;
}

/** dataTransfer type a catalogue item carries its snippet in. */
export const SNIPPET_MIME = "application/x-nta-snippet";
const MOVE_MIME = "application/x-nta-move";

const UI_ATTR = "data-nta-ui";
const ACCENT = "#4c6ef5";

// Parts of a block, not blocks: selecting or moving them alone would break the
// table or the sentence they belong to, so a click on them selects the block
// that contains them instead.
const NOT_BLOCKS = new Set([
  "TD", "TH", "TR", "TBODY", "THEAD", "TFOOT", "LI", "SPAN", "STRONG", "B",
  "EM", "I", "U", "A", "BR", "SUP", "SUB", "SMALL", "FONT",
]);

const STYLE = `
  [${POS_ATTR}] { cursor: default; }
  img[${POS_ATTR}] { cursor: grab; }
  [${POS_ATTR}][contenteditable="true"] { outline: 2px solid ${ACCENT}; outline-offset: 2px;
    cursor: text; }
  [${UI_ATTR}] { position: fixed; z-index: 2147483647; box-sizing: border-box;
    font: 12px/1 Arial, sans-serif; }
  [${UI_ATTR}="line"] { background: ${ACCENT}; border-radius: 2px;
    pointer-events: none; display: none; }
  [${UI_ATTR}="box"] { border: 2px solid ${ACCENT}; pointer-events: none; display: none; }
  [${UI_ATTR}="handle"] { width: 12px; height: 12px; background: #fff;
    border: 2px solid ${ACCENT}; border-radius: 2px; cursor: nwse-resize; display: none; }
  [${UI_ATTR}="bar"] { display: none; gap: 2px; padding: 2px; background: #fff;
    border: 1px solid #dee2e6; border-radius: 6px; box-shadow: 0 2px 6px rgba(0,0,0,.15); }
  [${UI_ATTR}="bar"] button { border: 0; background: transparent; border-radius: 4px;
    min-width: 24px; height: 22px; cursor: pointer; color: #343a40; font-size: 13px; }
  [${UI_ATTR}="bar"] button:hover { background: #edf2ff; }
  [${UI_ATTR}="bar"] button[data-danger] { color: #e03131; }
  [${UI_ATTR}="toast"] { display: none; padding: 6px 10px; background: #343a40; color: #fff;
    border-radius: 6px; max-width: 260px; line-height: 1.4; pointer-events: none; }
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
  const maybeView = doc.defaultView;
  if (!maybeView || !doc.body) return false;
  const view: Window & typeof globalThis = maybeView;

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
  const bar = ui("bar");
  const toast = ui("toast");

  const button = (label: string, title: string, onClick: () => void, danger = false) => {
    const b = doc.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.title = title;
    if (danger) b.setAttribute("data-danger", "");
    b.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      onClick();
    });
    bar.appendChild(b);
    return b;
  };

  const isUi = (target: EventTarget | null) =>
    target instanceof view.Element && target.closest(`[${UI_ATTR}]`) !== null;
  const posOf = (el: Element) => Number(el.getAttribute(POS_ATTR));
  const isImage = (el: Element | null): el is HTMLImageElement =>
    el instanceof view.HTMLImageElement && el.hasAttribute(POS_ATTR);

  /** The marked <td> an image sits alone in (a row built by placeBeside). */
  function cellOf(image: Element): number | undefined {
    const parent = image.parentElement;
    return parent?.tagName === "TD" && parent.hasAttribute(POS_ATTR) && parent.children.length === 1
      ? posOf(parent)
      : undefined;
  }

  /** The block a target belongs to: the closest marked element that is a block. */
  function blockOf(target: EventTarget | null): HTMLElement | null {
    let el = target instanceof view.Element ? target.closest(`[${POS_ATTR}]`) : null;
    while (el && NOT_BLOCKS.has(el.tagName)) {
      el = el.parentElement?.closest(`[${POS_ATTR}]`) ?? null;
    }
    return el as HTMLElement | null;
  }

  // --- toast ------------------------------------------------------------------
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  function say(message: string, near: DOMRect) {
    toast.textContent = message;
    toast.style.left = `${Math.max(4, near.left)}px`;
    toast.style.top = `${Math.max(4, near.top - 34)}px`;
    toast.style.display = "block";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.style.display = "none"), 2600);
  }

  // --- selection --------------------------------------------------------------
  let selected: HTMLElement | null = null;
  let editing: HTMLElement | null = null;

  const alignButtons = [
    button("⬅", "Alinear a la izquierda", () => align("left")),
    button("⬌", "Centrar", () => align("center")),
    button("➡", "Alinear a la derecha", () => align("right")),
  ];
  button("✕", "Quitar", () => selected && handlers()?.onDelete(posOf(selected)), true);

  function align(where: ImageAlign) {
    if (selected && isImage(selected)) handlers()?.onAlign(posOf(selected), where);
  }

  function place(el: HTMLElement, left: number, top: number, width?: number, height?: number) {
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    if (width !== undefined) el.style.width = `${width}px`;
    if (height !== undefined) el.style.height = `${height}px`;
  }

  function drawSelection() {
    const show = selected !== null && editing === null;
    box.style.display = show ? "block" : "none";
    bar.style.display = show ? "flex" : "none";
    handle.style.display = show && isImage(selected) ? "block" : "none";
    if (!show || !selected) return;
    for (const b of alignButtons) b.style.display = isImage(selected) ? "inline-block" : "none";
    const r = selected.getBoundingClientRect();
    place(box, r.left - 3, r.top - 3, r.width + 6, r.height + 6);
    place(handle, r.right - 4, r.bottom - 4);
    place(bar, r.left - 3, Math.max(2, r.top - 34));
  }

  function select(next: HTMLElement | null) {
    if (selected && selected !== next && !isImage(selected)) selected.removeAttribute("draggable");
    selected = next;
    // Images drag natively; any other block becomes draggable while selected,
    // so dragging to select text elsewhere keeps working.
    if (selected && !isImage(selected)) selected.setAttribute("draggable", "true");
    drawSelection();
  }

  doc.addEventListener("scroll", drawSelection, true);
  view.addEventListener("resize", drawSelection);

  // A click selects a block and never follows a link or submits anything.
  doc.addEventListener(
    "click",
    (event) => {
      if (isUi(event.target)) return;
      if (editing && event.target instanceof view.Node && editing.contains(event.target)) return;
      event.preventDefault();
      select(blockOf(event.target));
    },
    true,
  );

  doc.addEventListener("keydown", (event) => {
    if (editing || !selected) return;
    if (event.key !== "Delete" && event.key !== "Backspace") return;
    event.preventDefault();
    handlers()?.onDelete(posOf(selected));
  });

  // --- inline text ------------------------------------------------------------
  doc.addEventListener("dblclick", (event) => {
    if (isUi(event.target) || editing) return;
    const el = event.target instanceof view.Element ? event.target.closest(`[${POS_ATTR}]`) : null;
    if (!(el instanceof view.HTMLElement) || isImage(el)) return;
    event.preventDefault();
    if (!handlers()?.canEditText(posOf(el))) {
      say("Este texto sale de variables o tiene formato: editalo en el HTML.", el.getBoundingClientRect());
      return;
    }
    startEditing(el);
  });

  function startEditing(el: HTMLElement) {
    const original = el.textContent ?? "";
    editing = el;
    el.removeAttribute("draggable");
    el.setAttribute("contenteditable", "true");
    drawSelection();
    el.focus();
    const range = doc.createRange();
    range.selectNodeContents(el);
    const sel = view.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);

    const finish = (commit: boolean) => {
      el.removeEventListener("keydown", onKey);
      el.removeEventListener("blur", onBlur);
      el.removeAttribute("contenteditable");
      editing = null;
      const text = el.textContent ?? "";
      if (!commit) el.textContent = original;
      drawSelection();
      if (commit && text !== original) handlers()?.onText(posOf(el), text);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        finish(false);
      } else if (e.key === "Enter" && !e.shiftKey) {
        // One line of text per element: Enter saves rather than adding a <br>.
        e.preventDefault();
        finish(true);
      }
    };
    const onBlur = () => finish(true);
    el.addEventListener("keydown", onKey);
    el.addEventListener("blur", onBlur);
  }

  // --- resize -----------------------------------------------------------------
  handle.addEventListener("pointerdown", (event) => {
    if (!selected || !isImage(selected)) return;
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
  let target: DropTarget | null = null;

  const accepts = (event: DragEvent) => {
    const types = Array.from(event.dataTransfer?.types ?? []);
    return types.includes(SNIPPET_MIME) || types.includes(MOVE_MIME);
  };

  function hideLine() {
    line.style.display = "none";
    target = null;
  }

  // Images and the selected block move; nothing else starts a drag.
  doc.addEventListener("dragstart", (event) => {
    const el = blockOf(event.target);
    const movable = el && (isImage(el) || el === selected);
    if (!movable || editing || !event.dataTransfer) {
      event.preventDefault();
      return;
    }
    const fromCell = isImage(el) ? cellOf(el) : undefined;
    event.dataTransfer.setData(
      MOVE_MIME,
      JSON.stringify({ from: posOf(el), fromCell }),
    );
    event.dataTransfer.effectAllowed = "move";
    select(null);
  });

  doc.addEventListener("dragover", (event) => {
    if (!accepts(event)) return;
    const el = blockOf(event.target);
    if (!el) {
      hideLine();
      return;
    }
    event.preventDefault();
    const r = el.getBoundingClientRect();
    // The outer thirds of an image mean "beside it"; anywhere else, above or
    // below the block.
    const edge = r.width / 3;
    if (isImage(el) && (event.clientX < r.left + edge || event.clientX > r.right - edge)) {
      const side: BesideSide = event.clientX < r.left + edge ? "left" : "right";
      target = { pos: posOf(el), side, cell: cellOf(el) };
      place(line, (side === "left" ? r.left : r.right) - 2, r.top, 3, r.height);
    } else {
      const side: PickSide = event.clientY < r.top + r.height / 2 ? "before" : "after";
      target = { pos: posOf(el), side };
      place(line, r.left, (side === "before" ? r.top : r.bottom) - 2, r.width, 3);
    }
    line.style.display = "block";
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
    if (snippet) {
      // Any page can put data under this type in a drag; only known shapes get in.
      if (isDroppableSnippet(snippet)) handlers()?.onDrop({ kind: "new", snippet }, at);
    } else if (from !== "") {
      const moved = parseMove(from);
      if (moved) handlers()?.onDrop({ kind: "move", ...moved }, at);
    }
  });

  return true;
}

/** Reads a move payload; anything malformed is ignored rather than guessed. */
function parseMove(raw: string): { from: number; fromCell?: number } | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const { from, fromCell } = value as { from?: unknown; fromCell?: unknown };
    if (typeof from !== "number") return null;
    return typeof fromCell === "number" ? { from, fromCell } : { from };
  } catch {
    return null;
  }
}
