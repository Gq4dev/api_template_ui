import { useRef } from "react";
import { Badge, Group, Paper, Stack, Text } from "@mantine/core";
import { POS_ATTR } from "./create/placement.logic";

export type PickSide = "before" | "after";

interface RenderedEmailProps {
  subject: string | null;
  html: string;
  height?: number;
  /**
   * Placement mode. When set, hovering outlines the element the author wrote
   * and a click reports its source offset and which half was clicked. Only
   * meaningful for HTML annotated by annotateSourcePositions.
   */
  onPick?: (pos: number, side: PickSide) => void;
}

const HOVER_CLASS = "__nta-pick-hover";
const PICK_STYLE = `
  [${POS_ATTR}] { cursor: copy; }
  .${HOVER_CLASS} { outline: 2px dashed #4c6ef5 !important; outline-offset: 2px; }
`;

// The rendered mail, shown the way a recipient would see it. Shared by the
// create form's live preview and the list's per-version preview so both are
// sandboxed identically — a second copy of this would eventually get one of
// the sandbox flags wrong.
export function RenderedEmail({ subject, html, height = 480, onPick }: RenderedEmailProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  // Listeners outlive renders; they read the latest callback through this.
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  // Wires hover and click into the frame's document. Runs from the PARENT: the
  // frame itself still executes no script (see the sandbox note below).
  function handleLoad() {
    const doc = frameRef.current?.contentDocument;
    if (!onPick || !doc) return;

    const style = doc.createElement("style");
    style.textContent = PICK_STYLE;
    doc.head.appendChild(style);

    let hovered: Element | null = null;
    const markedFrom = (target: EventTarget | null) =>
      target instanceof doc.defaultView!.Element ? target.closest(`[${POS_ATTR}]`) : null;

    doc.addEventListener("mouseover", (event) => {
      const next = markedFrom(event.target);
      if (next === hovered) return;
      hovered?.classList.remove(HOVER_CLASS);
      next?.classList.add(HOVER_CLASS);
      hovered = next;
    });

    doc.addEventListener(
      "click",
      (event) => {
        // A click on a link or button must place the image, not follow it.
        event.preventDefault();
        const element = markedFrom(event.target);
        if (!element) return;
        const rect = element.getBoundingClientRect();
        const side: PickSide = event.clientY < rect.top + rect.height / 2 ? "before" : "after";
        onPickRef.current?.(Number(element.getAttribute(POS_ATTR)), side);
      },
      true,
    );
  }

  return (
    <Stack gap="xs">
      <Group gap="xs" align="center">
        {/*
          The LABEL stays English — `Subject` is the API's own field name and
          the one printed on the create form — but the placeholder beside it is
          a VALUE, standing in for the subject line a recipient would read, so
          it is written in the same Spanish as the rest of the interface.
        */}
        <Badge variant="light">Subject</Badge>
        <Text size="sm">{subject ?? "(sin asunto)"}</Text>
      </Group>
      <Paper withBorder radius="sm" p={0} style={{ overflow: "hidden" }}>
        {/*
          srcDoc with a fully restrictive sandbox. This HTML was typed by
          someone else and renders on our own origin, so it gets NO script
          execution, NO same-origin access, NO form submission and NO top-level
          navigation. Mail clients run no scripts either, so nothing legitimate
          is lost — and a pasted <script> is inert here instead of in a session.

          The ONE exception is placement mode (onPick): it adds
          allow-same-origin so this page can read the author's clicks. It
          still never adds allow-scripts — the two together would let the
          frame remove its own sandbox — so anything in the HTML stays inert.
          The key forces a fresh frame when the mode changes, because a
          sandbox change only applies on the next navigation.
        */}
        <iframe
          key={onPick ? "pick" : "view"}
          ref={frameRef}
          title="Vista previa del mail renderizado"
          srcDoc={html}
          sandbox={onPick ? "allow-same-origin" : ""}
          onLoad={handleLoad}
          style={{ width: "100%", height, border: 0, background: "#fff" }}
        />
      </Paper>
    </Stack>
  );
}
