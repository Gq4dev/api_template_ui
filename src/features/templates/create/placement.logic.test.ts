import { describe, expect, it } from "vitest";
import { POS_ATTR, annotateSourcePositions, placeSnippet } from "./placement.logic";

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
