import type React from "react";
import { Image, ScrollArea, Stack, Text, Tooltip } from "@mantine/core";
import { useImagesList } from "../../../queries/useImagesList";
import { SNIPPET_MIME } from "../designFrame";
import { LAYOUT_BLOCKS, catalogueImageSnippet } from "./blockSnippets";

// Enough for the whole catalogue today; the API caps a page at 2000.
const CATALOGUE_PARAMS = { page: 0, size: 200 };

const TILE_STYLE = {
  cursor: "grab",
  border: "1px solid var(--mantine-color-default-border)",
  borderRadius: "var(--mantine-radius-sm)",
  padding: 4,
} as const;

function startDrag(event: React.DragEvent, snippet: string) {
  event.dataTransfer.setData(SNIPPET_MIME, snippet);
  event.dataTransfer.effectAllowed = "copy";
}

/**
 * Layout blocks and the image catalogue as a column of draggable tiles for
 * design mode. Each one carries its snippet in the drag; the preview decides
 * where it lands.
 */
export function DesignCatalogue({ height }: { height: number }) {
  const query = useImagesList(CATALOGUE_PARAMS);
  const images = query.data?.content ?? [];

  return (
    <ScrollArea h={height} w={104} type="auto" offsetScrollbars>
      <Stack gap={6}>
        <Text size="xs" fw={600}>
          Bloques
        </Text>
        {LAYOUT_BLOCKS.map((block) => (
          <div
            key={block.id}
            draggable
            role="button"
            aria-label={`Arrastrar ${block.label}`}
            onDragStart={(event) => startDrag(event, block.snippet)}
            style={TILE_STYLE}
          >
            <Text size="xs" ta="center">
              {block.id === "separator" ? "── " : "⇕ "}
              {block.label}
            </Text>
          </div>
        ))}
        <Text size="xs" fw={600} mt={4}>
          Imágenes
        </Text>
        {query.isLoading ? (
          <Text size="xs" c="dimmed">
            Cargando…
          </Text>
        ) : null}
        {query.error ? (
          <Text size="xs" c="red">
            No se pudo cargar
          </Text>
        ) : null}
        {images.map((image) => (
          <Tooltip key={image.id} label={`${image.name} · ${image.width}×${image.height}`} withArrow>
            <div
              draggable
              role="button"
              aria-label={`Arrastrar ${image.name}`}
              onDragStart={(event) => startDrag(event, catalogueImageSnippet(image))}
              style={TILE_STYLE}
            >
              <Image src={image.publicUrl} alt="" h={56} fit="contain" draggable={false} />
            </div>
          </Tooltip>
        ))}
      </Stack>
    </ScrollArea>
  );
}
