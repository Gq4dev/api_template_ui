import { Image, ScrollArea, Stack, Text, Tooltip } from "@mantine/core";
import { useImagesList } from "../../../queries/useImagesList";
import { SNIPPET_MIME } from "../designFrame";
import { catalogueImageSnippet } from "./blockSnippets";

// Enough for the whole catalogue today; the API caps a page at 2000.
const CATALOGUE_PARAMS = { page: 0, size: 200 };

/**
 * The image catalogue as a column of draggable thumbnails for design mode.
 * Each one carries its <img> snippet in the drag; the preview decides where it
 * lands.
 */
export function DesignCatalogue() {
  const query = useImagesList(CATALOGUE_PARAMS);
  const images = query.data?.content ?? [];

  return (
    <ScrollArea h={480} w={104} type="auto" offsetScrollbars>
      <Stack gap={6}>
        <Text size="xs" fw={600}>
          Catálogo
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
              onDragStart={(event) => {
                event.dataTransfer.setData(SNIPPET_MIME, catalogueImageSnippet(image));
                event.dataTransfer.effectAllowed = "copy";
              }}
              style={{
                cursor: "grab",
                border: "1px solid var(--mantine-color-default-border)",
                borderRadius: "var(--mantine-radius-sm)",
                padding: 4,
              }}
            >
              <Image src={image.publicUrl} alt="" h={56} fit="contain" draggable={false} />
            </div>
          </Tooltip>
        ))}
      </Stack>
    </ScrollArea>
  );
}
