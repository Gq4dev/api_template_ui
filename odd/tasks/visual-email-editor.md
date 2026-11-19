# Visual email editor (design mode first)

Objective: make the preview's design mode the primary way to author a template; the raw HTML becomes secondary.
Branch: `feat/preview-image-placement`. Delivery: work-unit commits per task; push/PR are the user's decision. Test runner: `npm test` (vitest).

## Specs

- **S1 — UI over HTML.** "quiero que tome mas predominancia la edicino ui que el html en si". Design mode is on by default once a preview can render; the preview is the wide canvas and the HTML body is collapsed under an "HTML (avanzado)" section that can still be opened and edited.
- **S2 — Divisions.** "ajustemos tambien la posbilidad de agregar divisiones" — chosen as: separator lines and spacers dragged into the mail like catalogue images. Authored blocks (not only images) can be selected, moved and deleted in design mode.
- **S3 — Image placement.** "ubicaciones de las imagenes" — chosen as: align the selected image left, center or right from the selection toolbar.
- **S4 — Inline text.** "poder editar el texto directo en la preview". Double-click an element whose source content is plain text to edit it in the preview; Enter or blur commits, Esc cancels. Elements whose text comes from Jinja (`{{ }}`, `{% %}`) or that hold child tags are not editable there and say so.
- **S5 — Images side by side.** "em falta poder poner una imagen al lado de la otra". Dropping an image (from the catalogue or one already in the mail) on the left or right edge of another image puts them in one row (a single-row presentation table, the only side-by-side layout mail clients agree on). Dropping beside an image already in such a row adds a cell to that row.

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1 | inline | done — e2e: design on by default, HTML folded | 893a6be |
| T2 | S2 | inline | done — e2e: separator dropped, <p> moved after the table | 896cfd6 |
| T3 | S3 | inline | done — e2e: align left wrote margin:0 auto 0 0 | 896cfd6 |
| T5 | S5 | inline | done — e2e: row of 2, grew to 3, moved one out leaving 2 cells | see L8 |
| T4 | S4 | inline | done — e2e: title retyped in place; variable cell refused with a toast | 896cfd6 |

Route evidence: one writer (the parent); units share `designFrame.ts` and `placement.logic.ts`, so they are not independent and stay inline.

## Log

- **L1 (2026-11-19, user):** "bueno ajustemos tambien la posbilidad de agregar divisiones, o ubicaciones de las imagenes y poder editar el texto directo en la preview"
- **L2 (2026-11-19, user):** "quiero que tome mas predominancia la edicino ui que el html en si"
- **L3 (2026-11-19, decision):** User chose "Separadores + alinear" over two-column sections.
- **L4:** Engram mirror pending — the Engram project could not be resolved this session.
- **L5 (2026-11-19, evidence):** `npm test` 350/350, `tsc -b` and `oxlint` clean. Drops and drags in the e2e run were synthetic DragEvents (Playwright cannot drive a native drag into an iframe); resize, click, double-click, typing and keys were real input. The suite between the two commits ran on the full working tree, not on 896cfd6 alone.
- **L6 (decision):** Focusing the HTML body keeps it open, so design mode switching on while someone types never folds the textarea under the caret.
- **L7 (2026-11-19, user):** "em falta poder poner una imagen al lado de la otra"
- **L8 (2026-11-19, evidence):** T5 — `npm test` 357/357, `tsc -b` and `oxlint` clean. RED observed for placeBeside/moveBeside; the moveElement `fromCell` case was written with its test in one step. Drops in the e2e run were synthetic DragEvents.
