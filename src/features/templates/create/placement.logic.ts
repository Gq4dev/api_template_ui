// Pure helpers behind "pick a place in the preview": the preview shows RENDERED
// HTML (base layout, partials, loops), so a click there has to be mapped back to
// an offset in the author's source before anything can be inserted.
//
// The bridge is an attribute. A throwaway copy of the source gets every start
// tag marked with the offset of its `<`; that copy is rendered, the author clicks
// an element, and the closest marked ancestor names the place in the source.
// Elements the author did not write (header, footer from partials) carry no
// mark, so they cannot be picked. The marked copy is never saved.

export const POS_ATTR = "data-src-pos";

const VOID_TAGS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input",
  "link", "meta", "source", "track", "wbr",
]);

const REGIONS: [string, string][] = [
  ["{{", "}}"],
  ["{%", "%}"],
  ["{#", "#}"],
  ["<!--", "-->"],
];

const TAG_START = /^<([a-zA-Z][\w:-]*)/;

/** End index (exclusive) of a Jinja/HTML-comment region starting at `i`, or -1. */
function regionEnd(src: string, i: number): number {
  for (const [open, close] of REGIONS) {
    if (src.startsWith(open, i)) {
      const end = src.indexOf(close, i + open.length);
      return end === -1 ? src.length : end + close.length;
    }
  }
  return -1;
}

/** Copy of `src` with `data-src-pos="<offset>"` on every start tag. */
export function annotateSourcePositions(src: string): string {
  let out = "";
  let i = 0;
  while (i < src.length) {
    const skipTo = regionEnd(src, i);
    if (skipTo !== -1) {
      out += src.slice(i, skipTo);
      i = skipTo;
      continue;
    }
    const match = src[i] === "<" ? TAG_START.exec(src.slice(i, i + 64)) : null;
    if (match) {
      out += `${match[0]} ${POS_ATTR}="${i}"`;
      i += match[0].length;
      continue;
    }
    out += src[i];
    i += 1;
  }
  return out;
}

/** Index just past the `>` that closes the tag opened at `from`, or -1. */
function tagClose(src: string, from: number): number {
  let i = from;
  while (i < src.length) {
    const skipTo = regionEnd(src, i);
    if (skipTo !== -1 && !src.startsWith("<!--", i)) {
      i = skipTo;
      continue;
    }
    if (src[i] === ">") return i + 1;
    i += 1;
  }
  return -1;
}

/** Index just past the end of the element whose start tag is at `pos`, or -1. */
function elementEnd(src: string, pos: number): number {
  const match = TAG_START.exec(src.slice(pos, pos + 64));
  if (!match) return -1;
  const name = match[1].toLowerCase();
  const openEnd = tagClose(src, pos);
  if (openEnd === -1) return -1;
  if (VOID_TAGS.has(name) || src[openEnd - 2] === "/") return openEnd;

  const nameAt = (i: number) => {
    const next = src[i + name.length];
    return (
      src.slice(i, i + name.length).toLowerCase() === name &&
      (next === undefined || !/[\w:-]/.test(next))
    );
  };

  let depth = 1;
  let i = openEnd;
  while (i < src.length) {
    const skipTo = regionEnd(src, i);
    if (skipTo !== -1) {
      i = skipTo;
      continue;
    }
    if (src.startsWith("</", i) && nameAt(i + 2)) {
      const end = tagClose(src, i);
      if (end === -1) return -1;
      depth -= 1;
      if (depth === 0) return end;
      i = end;
      continue;
    }
    if (src[i] === "<" && nameAt(i + 1)) {
      const end = tagClose(src, i);
      if (end === -1) return -1;
      if (src[end - 2] !== "/") depth += 1;
      i = end;
      continue;
    }
    i += 1;
  }
  return -1;
}

/**
 * Inserts `snippet` before or after the element whose start tag is at `pos`,
 * on its own line. "after" falls back to "before" when the element's end cannot
 * be found (an unclosed tag), so a click is never silently lost. A `pos` that is
 * not a tag start returns the source unchanged.
 */
export function placeSnippet(
  src: string,
  snippet: string,
  pos: number,
  side: "before" | "after",
): string {
  if (!TAG_START.test(src.slice(pos, pos + 64))) return src;
  if (side === "after") {
    const end = elementEnd(src, pos);
    if (end !== -1) return `${src.slice(0, end)}\n${snippet}${src.slice(end)}`;
  }
  return `${src.slice(0, pos)}${snippet}\n${src.slice(pos)}`;
}

/**
 * Removes the element whose start tag is at `pos`, with the line break that
 * placement puts after it. Unchanged when `pos` is not a closable tag start.
 */
export function removeElement(src: string, pos: number): string {
  const end = elementEnd(src, pos);
  if (end === -1) return src;
  const stop = src[end] === "\n" ? end + 1 : end;
  return src.slice(0, pos) + src.slice(stop);
}

/**
 * Moves the element at `from` before/after the element at `to`. When it sat
 * alone in a row cell (`fromCell`), the cell is removed with it. Dropping an
 * element on itself or inside itself changes nothing.
 */
export function moveElement(
  src: string,
  from: number,
  to: number,
  side: "before" | "after",
  fromCell?: number,
): string {
  const fromEnd = elementEnd(src, from);
  if (fromEnd === -1) return src;
  const removeAt = fromCell ?? from;
  const removeEnd = elementEnd(src, removeAt);
  if (removeEnd === -1 || (to >= removeAt && to < removeEnd)) return src;
  const element = src.slice(from, fromEnd);
  const without = removeElement(src, removeAt);
  const removed = src.length - without.length;
  return placeSnippet(without, element, to > removeAt ? to - removed : to, side);
}

const WIDTH_ATTR = /\swidth\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i;
const HEIGHT_ATTR = /\sheight\s*=\s*("[^"]*"|'[^']*'|[^\s/>]+)/i;
const STYLE_ATTR = /(\sstyle\s*=\s*)("([^"]*)"|'([^']*)')/i;

/** Sets an inline `width` declaration, leaving max-width and the rest alone. */
function withCssWidth(style: string, width: number): string {
  let found = false;
  const parts = style.split(";").map((decl) => {
    if (/^\s*width\s*:/i.test(decl)) {
      found = true;
      return `width:${width}px`;
    }
    return decl;
  });
  return found ? parts.join(";") : style;
}

/**
 * Sets the width of the <img> whose start tag is at `pos`: the `width`
 * attribute (what Outlook honours) and an inline CSS width if there is one.
 * A fixed `height` is dropped so the image keeps its proportions. Anything
 * that is not an <img> is left unchanged.
 */
export function setImageWidth(src: string, pos: number, width: number): string {
  const match = TAG_START.exec(src.slice(pos, pos + 64));
  if (!match || match[1].toLowerCase() !== "img") return src;
  const openEnd = tagClose(src, pos);
  if (openEnd === -1) return src;
  const value = Math.max(1, Math.round(width));

  let tag = src.slice(pos, openEnd);
  tag = tag.replace(HEIGHT_ATTR, "");
  tag = WIDTH_ATTR.test(tag)
    ? tag.replace(WIDTH_ATTR, ` width="${value}"`)
    : `${match[0]} width="${value}"${tag.slice(match[0].length)}`;
  tag = tag.replace(STYLE_ATTR, (_all, prefix: string, quoted: string, dq?: string, sq?: string) => {
    const quote = quoted[0];
    return `${prefix}${quote}${withCssWidth(dq ?? sq ?? "", value)}${quote}`;
  });
  return src.slice(0, pos) + tag + src.slice(openEnd);
}

export type ImageAlign = "left" | "center" | "right";

const ALIGN_MARGIN: Record<ImageAlign, string> = {
  left: "margin:0 auto 0 0",
  center: "margin:0 auto",
  right: "margin:0 0 0 auto",
};

/**
 * Aligns the <img> at `pos` by its margins (it is a block, so auto margins
 * place it). Every margin declaration is replaced; the rest of the style stays.
 */
export function setImageAlign(src: string, pos: number, align: ImageAlign): string {
  const match = TAG_START.exec(src.slice(pos, pos + 64));
  if (!match || match[1].toLowerCase() !== "img") return src;
  const openEnd = tagClose(src, pos);
  if (openEnd === -1) return src;
  let tag = src.slice(pos, openEnd);

  if (STYLE_ATTR.test(tag)) {
    tag = tag.replace(STYLE_ATTR, (_all, prefix: string, quoted: string, dq?: string, sq?: string) => {
      const style = dq ?? sq ?? "";
      const decls = style
        .split(";")
        .map((d) => d.trim())
        .filter((d) => d !== "" && !/^margin(-(left|right|top|bottom))?\s*:/i.test(d));
      if (!decls.some((d) => /^display\s*:/i.test(d))) decls.unshift("display:block");
      decls.push(ALIGN_MARGIN[align]);
      const quote = quoted[0];
      const trailing = style.trim().endsWith(";") ? ";" : "";
      return `${prefix}${quote}${decls.join(";")}${trailing}${quote}`;
    });
  } else {
    tag = tag.replace(/\s*\/?>$/, (end) => ` style="display:block;${ALIGN_MARGIN[align]}"${end}`);
  }
  return src.slice(0, pos) + tag + src.slice(openEnd);
}

/** [start, end) of the content between the element's tags, or null. */
function innerRange(src: string, pos: number): [number, number] | null {
  const match = TAG_START.exec(src.slice(pos, pos + 64));
  if (!match || VOID_TAGS.has(match[1].toLowerCase())) return null;
  const openEnd = tagClose(src, pos);
  if (openEnd === -1 || src[openEnd - 2] === "/") return null;
  const end = elementEnd(src, pos);
  if (end === -1) return null;
  return [openEnd, src.lastIndexOf("</", end - 1)];
}

/** Text whose source is free of child tags and Jinja can be edited in place. */
const NOT_PLAIN = /<|\{\{|\{%|\{#/;

export function textEditable(src: string, pos: number): boolean {
  const range = innerRange(src, pos);
  return range !== null && !NOT_PLAIN.test(src.slice(range[0], range[1]));
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": "\u00a0",
};

function decodeEntities(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (e) => ENTITIES[e]);
}

function escapeText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Replaces the plain-text content of the element at `pos`. Unchanged when the
 * content is not plain text (see textEditable) or means the same as before,
 * so an author's own entities survive a no-op edit.
 */
export function replaceElementText(src: string, pos: number, text: string): string {
  const range = innerRange(src, pos);
  if (!range) return src;
  const inner = src.slice(range[0], range[1]);
  if (NOT_PLAIN.test(inner) || decodeEntities(inner) === text) return src;
  return src.slice(0, range[0]) + escapeText(text) + src.slice(range[1]);
}

export type BesideSide = "left" | "right";

/**
 * A one-row layout table: the only side-by-side layout every mail client
 * agrees on (float and flex are ignored or mangled by several of them).
 */
function rowTable(cells: string[]): string {
  const tds = cells
    .map((cell) => `    <td style="padding:0 8px;vertical-align:middle;">${cell}</td>`)
    .join("\n");
  return (
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;">\n' +
    `  <tr>\n${tds}\n  </tr>\n</table>`
  );
}

/**
 * Puts `snippet` to the left or right of the element at `targetPos`.
 *
 * With `cellPos` — the <td> that holds the target alone, inside a row built
 * here before — the snippet gets its own cell next to that one, so rows grow.
 * Without it, the target and the snippet are wrapped in a new row.
 */
export function placeBeside(
  src: string,
  snippet: string,
  targetPos: number,
  side: BesideSide,
  cellPos?: number,
): string {
  if (!TAG_START.test(src.slice(targetPos, targetPos + 64))) return src;

  if (cellPos !== undefined) {
    const openEnd = tagClose(src, cellPos);
    const cellEnd = elementEnd(src, cellPos);
    if (openEnd !== -1 && cellEnd !== -1) {
      // The new cell copies the neighbour's own <td> so spacing stays even.
      const cell = `${src.slice(cellPos, openEnd)}${snippet}</td>`;
      return side === "left"
        ? `${src.slice(0, cellPos)}${cell}\n    ${src.slice(cellPos)}`
        : `${src.slice(0, cellEnd)}\n    ${cell}${src.slice(cellEnd)}`;
    }
  }

  const end = elementEnd(src, targetPos);
  if (end === -1) return src;
  const target = src.slice(targetPos, end);
  const cells = side === "right" ? [target, snippet] : [snippet, target];
  return src.slice(0, targetPos) + rowTable(cells) + src.slice(end);
}

/**
 * Moves the element at `from` beside the element at `targetPos`. When the
 * moved element sat alone in a row cell (`fromCell`), the cell leaves with it
 * so no empty cell is left behind. Dropping an element beside itself changes
 * nothing.
 */
export function moveBeside(
  src: string,
  from: number,
  fromCell: number | undefined,
  targetPos: number,
  side: BesideSide,
  cellPos?: number,
): string {
  if (from === targetPos) return src;
  const fromEnd = elementEnd(src, from);
  if (fromEnd === -1) return src;
  const element = src.slice(from, fromEnd);

  const removeAt = fromCell ?? from;
  const removeEnd = elementEnd(src, removeAt);
  if (removeEnd === -1 || (targetPos >= removeAt && targetPos < removeEnd)) return src;
  const without = removeElement(src, removeAt);
  const removed = src.length - without.length;
  const shift = (pos: number) => (pos > removeAt ? pos - removed : pos);

  return placeBeside(
    without,
    element,
    shift(targetPos),
    side,
    cellPos === undefined ? undefined : shift(cellPos),
  );
}
