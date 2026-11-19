import { describe, expect, it } from "vitest";
import {
  POS_ATTR,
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

describe("annotateSourcePositions", () => {
  it("marks every start tag with the offset of its '<' in the original source", () => {
    const src = '<div style="x"><p>Hola</p></div>';
    expect(annotateSourcePositions(src)).toBe(
      `<div ${POS_ATTR}="0" style="x"><p ${POS_ATTR}="15">Hola</p></div>`,
    );
  });

  it("leaves Jinja expressions, statements, comments and HTML comments alone", () => {
    const src =
      '{% extends "base.html.j2" %}{# <b>no</b> #}<!-- <i>no</i> -->' +
      '{% block content %}<p>{{ "<x>" }}</p>{% endblock %}';
    const out = annotateSourcePositions(src);
    expect(out).toContain('{# <b>no</b> #}');
    expect(out).toContain("<!-- <i>no</i> -->");
    expect(out).toContain('{{ "<x>" }}');
    expect(out).toContain(`<p ${POS_ATTR}="${src.indexOf("<p>")}">`);
    expect(out.match(new RegExp(POS_ATTR, "g"))).toHaveLength(1);
  });

  it("marks tags whose attributes hold Jinja", () => {
    const src = '<a href="{{ url }}">x</a>';
    expect(annotateSourcePositions(src)).toBe(`<a ${POS_ATTR}="0" href="{{ url }}">x</a>`);
  });

  it("marks self-closing and bare tags", () => {
    expect(annotateSourcePositions("<br/><hr>")).toBe(
      `<br ${POS_ATTR}="0"/><hr ${POS_ATTR}="5">`,
    );
  });

  it("returns a source without tags unchanged", () => {
    expect(annotateSourcePositions("{{ a }} < b")).toBe("{{ a }} < b");
  });
});

describe("placeSnippet", () => {
  const SNIPPET = "<img src=\"x\" />";

  it("inserts before the element, on its own line", () => {
    const src = "<div>\n  <p>Hola</p>\n</div>";
    const pos = src.indexOf("<p>");
    expect(placeSnippet(src, SNIPPET, pos, "before")).toBe(
      `<div>\n  ${SNIPPET}\n<p>Hola</p>\n</div>`,
    );
  });

  it("inserts after the element's matching closing tag, skipping nested same-name tags", () => {
    const src = "<div><div>a</div><span>b</span></div><p>c</p>";
    expect(placeSnippet(src, SNIPPET, 0, "after")).toBe(
      `<div><div>a</div><span>b</span></div>\n${SNIPPET}<p>c</p>`,
    );
  });

  it("treats a void element as ending at its own '>'", () => {
    const src = '<img src="a"><p>c</p>';
    expect(placeSnippet(src, SNIPPET, 0, "after")).toBe(`<img src="a">\n${SNIPPET}<p>c</p>`);
  });

  it("treats a self-closing element as ending at its own '/>'", () => {
    const src = "<br/><p>c</p>";
    expect(placeSnippet(src, SNIPPET, 0, "after")).toBe(`<br/>\n${SNIPPET}<p>c</p>`);
  });

  it("falls back to before when the closing tag cannot be found", () => {
    const src = "<p>sin cerrar";
    expect(placeSnippet(src, SNIPPET, 0, "after")).toBe(`${SNIPPET}\n<p>sin cerrar`);
  });

  it("ignores a position that is not a tag start", () => {
    expect(placeSnippet("abc", SNIPPET, 1, "before")).toBe("abc");
  });
});

describe("removeElement", () => {
  it("removes the element and the line break placement added after it", () => {
    const src = '<p>a</p>\n<img src="x" />\n<p>b</p>';
    expect(removeElement(src, src.indexOf("<img"))).toBe("<p>a</p>\n<p>b</p>");
  });

  it("removes a whole element with its children", () => {
    const src = "<div><div>x</div></div><p>b</p>";
    expect(removeElement(src, 0)).toBe("<p>b</p>");
  });

  it("leaves the source alone for a position that is not a tag start", () => {
    expect(removeElement("<p>a</p>", 2)).toBe("<p>a</p>");
  });
});

describe("moveElement", () => {
  const src = '<p>a</p>\n<img src="x" />\n<p>b</p>';
  const img = src.indexOf("<img");

  it("moves an element after a later one", () => {
    expect(moveElement(src, img, src.indexOf("<p>b"), "after")).toBe(
      '<p>a</p>\n<p>b</p>\n<img src="x" />',
    );
  });

  it("moves an element before an earlier one", () => {
    expect(moveElement(src, img, 0, "before")).toBe('<img src="x" />\n<p>a</p>\n<p>b</p>');
  });

  it("does nothing when dropped on itself", () => {
    expect(moveElement(src, img, img, "after")).toBe(src);
  });

  it("does nothing when dropped inside itself", () => {
    const nested = "<div><p>x</p></div><p>b</p>";
    expect(moveElement(nested, 0, nested.indexOf("<p>x"), "before")).toBe(nested);
  });
});

describe("setImageWidth", () => {
  it("replaces an existing width attribute", () => {
    expect(setImageWidth('<img src="x" width="200" />', 0, 120)).toBe(
      '<img src="x" width="120" />',
    );
  });

  it("adds a width attribute when there is none", () => {
    expect(setImageWidth('<img src="x" />', 0, 64)).toBe('<img width="64" src="x" />');
  });

  it("drops a fixed height so the image keeps its proportions", () => {
    expect(setImageWidth('<img src="x" width="200" height="60">', 0, 100)).toBe(
      '<img src="x" width="100">',
    );
  });

  it("rewrites an inline CSS width but not max-width", () => {
    const out = setImageWidth(
      '<img src="x" style="display:block;width:200px;max-width:100%;" />',
      0,
      90,
    );
    expect(out).toContain("width:90px;max-width:100%");
    expect(out).toContain('width="90"');
  });

  it("only touches images", () => {
    expect(setImageWidth('<p width="1">a</p>', 0, 50)).toBe('<p width="1">a</p>');
  });
});

describe("setImageAlign", () => {
  const img = '<img src="x" style="display:block;border:0;max-width:100%;margin:0 auto;" />';

  it("aligns left, center and right through the margins", () => {
    expect(setImageAlign(img, 0, "left")).toContain("margin:0 auto 0 0");
    expect(setImageAlign(img, 0, "center")).toContain("margin:0 auto;");
    expect(setImageAlign(img, 0, "right")).toContain("margin:0 0 0 auto");
  });

  it("replaces every margin declaration and keeps the rest of the style", () => {
    const out = setImageAlign(
      '<img src="x" style="margin-left:4px;display:block;margin-right:2px;border:0" />',
      0,
      "right",
    );
    expect(out).toBe('<img src="x" style="display:block;border:0;margin:0 0 0 auto" />');
  });

  it("adds a block style when the image has none", () => {
    expect(setImageAlign('<img src="x">', 0, "left")).toBe(
      '<img src="x" style="display:block;margin:0 auto 0 0">',
    );
  });

  it("only touches images", () => {
    expect(setImageAlign("<p>a</p>", 0, "left")).toBe("<p>a</p>");
  });
});

describe("textEditable / replaceElementText", () => {
  it("allows plain text and rewrites only the content, escaping markup", () => {
    const src = '<p style="x">Hola</p><p>b</p>';
    expect(textEditable(src, 0)).toBe(true);
    expect(replaceElementText(src, 0, "Chau <b> & más")).toBe(
      '<p style="x">Chau &lt;b&gt; &amp; más</p><p>b</p>',
    );
  });

  it("refuses text that comes from Jinja or holds child tags", () => {
    expect(textEditable("<p>Hola {{ name }}</p>", 0)).toBe(false);
    expect(textEditable("<p>{% if a %}x{% endif %}</p>", 0)).toBe(false);
    expect(textEditable("<p>Hola <strong>vos</strong></p>", 0)).toBe(false);
    expect(replaceElementText("<p>Hola {{ name }}</p>", 0, "x")).toBe("<p>Hola {{ name }}</p>");
  });

  it("refuses void elements", () => {
    expect(textEditable('<img src="x">', 0)).toBe(false);
  });

  it("keeps entities the author wrote when the text is unchanged in meaning", () => {
    const src = "<p>A&amp;B</p>";
    expect(textEditable(src, 0)).toBe(true);
    expect(replaceElementText(src, 0, "A&B")).toBe("<p>A&amp;B</p>");
  });
});

describe("placeBeside", () => {
  const A = '<img src="a" />';
  const B = '<img src="b" />';

  it("wraps a lone image and the new one in a one-row table, in order", () => {
    const src = `<p>x</p>${A}<p>y</p>`;
    const right = placeBeside(src, B, src.indexOf("<img"), "right");
    expect(right.startsWith("<p>x</p><table")).toBe(true);
    expect(right.endsWith("</table><p>y</p>")).toBe(true);
    expect(right.indexOf('src="a"')).toBeLessThan(right.indexOf('src="b"'));
    expect(right.match(/<td/g)).toHaveLength(2);
    expect(right).toContain('role="presentation"');

    const left = placeBeside(src, B, src.indexOf("<img"), "left");
    expect(left.indexOf('src="b"')).toBeLessThan(left.indexOf('src="a"'));
  });

  it("adds a cell next to the target's cell when it is already in a row", () => {
    const row = placeBeside(A, B, 0, "right");
    const cell = row.indexOf("<td", row.indexOf('src="a"') - 80);
    const aCell = row.lastIndexOf("<td", row.indexOf('src="a"'));
    expect(cell).toBeGreaterThanOrEqual(0);
    const C = '<img src="c" />';
    const out = placeBeside(row, C, row.indexOf('<img src="b"'), "right", row.lastIndexOf("<td", row.indexOf('src="b"')));
    expect(out.match(/<td/g)).toHaveLength(3);
    expect(out.match(/<table/g)).toHaveLength(1);
    expect(out.indexOf('src="b"')).toBeLessThan(out.indexOf('src="c"'));
    const left = placeBeside(row, C, row.indexOf('<img src="a"'), "left", aCell);
    expect(left.indexOf('src="c"')).toBeLessThan(left.indexOf('src="a"'));
    expect(left.match(/<table/g)).toHaveLength(1);
  });

  it("ignores a target that is not a tag start", () => {
    expect(placeBeside("abc", B, 1, "right")).toBe("abc");
  });
});

describe("moveBeside", () => {
  const A = '<img src="a" />';
  const B = '<img src="b" />';

  it("moves an image out of its place and next to another one", () => {
    const src = `${A}\n<p>x</p>\n${B}`;
    const out = moveBeside(src, 0, undefined, src.indexOf('<img src="b"'), "left");
    expect(out.startsWith("<p>x</p>")).toBe(true);
    expect(out.match(/<table/g)).toHaveLength(1);
    expect(out.indexOf('src="a"')).toBeLessThan(out.indexOf('src="b"'));
    expect(out.match(/src="a"/g)).toHaveLength(1);
  });

  it("moving out of a row above or below also takes the cell along", () => {
    const row = placeBeside(A, B, 0, "right");
    const src = `<p>x</p>
${row}`;
    const bCell = src.lastIndexOf("<td", src.indexOf('src="b"'));
    const out = moveElement(src, src.indexOf('<img src="b"'), 0, "before", bCell);
    expect(out.startsWith('<img src="b" />')).toBe(true);
    expect(out.match(/<td/g)).toHaveLength(1);
  });

  it("takes its cell along when the image leaves a row", () => {
    const row = placeBeside(A, B, 0, "right");
    const src = `${row}\n<p>x</p>\n<img src="c" />`;
    const bCell = src.lastIndexOf("<td", src.indexOf('src="b"'));
    const out = moveBeside(src, src.indexOf('<img src="b"'), bCell, src.indexOf('<img src="c"'), "right");
    // The first row keeps one cell; b now sits in a new row with c.
    expect(out.match(/<table/g)).toHaveLength(2);
    expect(out.match(/<td/g)).toHaveLength(3);
    expect(out.indexOf('src="c"')).toBeLessThan(out.indexOf('src="b"'));
  });

  it("does nothing when an image is dropped beside itself", () => {
    expect(moveBeside(A, 0, undefined, 0, "right")).toBe(A);
  });
});
