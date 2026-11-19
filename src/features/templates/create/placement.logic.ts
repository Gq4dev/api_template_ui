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
