import { useRef, useState } from "react";
import { Alert, Badge, Group, Paper, Stack, Text } from "@mantine/core";
import { attachDesignMode, type DesignHandlers } from "./designFrame";

interface RenderedEmailProps {
  subject: string | null;
  html: string;
  height?: number;
  /**
   * Design mode: select, drag, resize and delete images, and accept catalogue
   * drops. Only meaningful for HTML annotated by annotateSourcePositions.
   */
  design?: DesignHandlers;
}

// The rendered mail, shown the way a recipient would see it. Shared by the
// create form's live preview and the list's per-version preview so both are
// sandboxed identically — a second copy of this would eventually get one of
// the sandbox flags wrong.
export function RenderedEmail({ subject, html, height = 480, design }: RenderedEmailProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  // Listeners outlive renders; they read the latest handlers through this.
  const designRef = useRef(design);
  designRef.current = design;
  const [designBroken, setDesignBroken] = useState(false);

  function handleLoad() {
    const doc = frameRef.current?.contentDocument;
    if (!designRef.current || !doc) return;
    setDesignBroken(!attachDesignMode(doc, () => designRef.current));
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
      {design && designBroken ? (
        <Alert color="yellow" title="El modo diseño no está disponible para este HTML">
          Algo en el HTML body impide preparar la vista interactiva. Podés seguir
          insertando imágenes en el cursor.
        </Alert>
      ) : null}
      <Paper withBorder radius="sm" p={0} style={{ overflow: "hidden" }}>
        {/*
          srcDoc with a fully restrictive sandbox. This HTML was typed by
          someone else and renders on our own origin, so it gets NO script
          execution, NO same-origin access, NO form submission and NO top-level
          navigation. Mail clients run no scripts either, so nothing legitimate
          is lost — and a pasted <script> is inert here instead of in a session.

          The ONE exception is design mode (design): it adds
          allow-same-origin so this page can read the author's gestures. It
          still never adds allow-scripts — the two together would let the
          frame remove its own sandbox — so anything in the HTML stays inert.
          The key forces a fresh frame when the mode changes, because a
          sandbox change only applies on the next navigation.
        */}
        <iframe
          key={design ? "design" : "view"}
          ref={frameRef}
          title="Vista previa del mail renderizado"
          srcDoc={html}
          sandbox={design ? "allow-same-origin" : ""}
          onLoad={handleLoad}
          style={{ width: "100%", height, border: 0, background: "#fff" }}
        />
      </Paper>
    </Stack>
  );
}
