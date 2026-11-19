import { useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Image,
  Loader,
  Modal,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
} from "@mantine/core";
import { useDebouncedValue, useDisclosure } from "@mantine/hooks";
import { IconPhoto } from "@tabler/icons-react";
import type { ImageItem } from "../../../api/types";
import { toUiError } from "../../../lib/errors";
import { useImagesList } from "../../../queries/useImagesList";
import { catalogueImageSnippet } from "./blockSnippets";

// Enough for the whole catalogue today; the API caps a page at 2000.
const PAGE_SIZE = 200;

interface ImagePickerProps {
  disabled?: boolean;
  /** Called with the <img> snippet to splice in at the caret. */
  onInsert: (snippet: string) => void;
  /**
   * Called instead of onInsert when the author chooses to pick the place in the
   * preview. Without it, the choice is not offered.
   */
  onPlace?: (snippet: string) => void;
}

type Target = "cursor" | "preview";

/**
 * Picks an image from the API's catalogue (/imagenes) by its thumbnail and
 * inserts it at the caret. Read-only: uploading stays outside this UI.
 *
 * The catalogue is only fetched while the modal is open, so the editor never
 * waits on it and an unreachable catalogue only affects this dialog.
 */
export function ImagePicker({ disabled, onInsert, onPlace }: ImagePickerProps) {
  const [opened, { open, close }] = useDisclosure(false);
  const [target, setTarget] = useState<Target>("cursor");

  function pick(image: ImageItem) {
    const snippet = catalogueImageSnippet(image);
    if (target === "preview" && onPlace) onPlace(snippet);
    else onInsert(snippet);
    close();
  }

  return (
    <>
      <Button
        size="compact-xs"
        variant="default"
        disabled={disabled}
        onClick={open}
        leftSection={<IconPhoto size={14} stroke={1.8} />}
      >
        Imagen
      </Button>
      <Modal opened={opened} onClose={close} title="Insertar imagen del catálogo" size="xl">
        {onPlace ? (
          <Group gap="sm" mb="md">
            <Text size="sm">Insertar en:</Text>
            <SegmentedControl
              size="xs"
              value={target}
              onChange={(value) => setTarget(value as Target)}
              data={[
                { value: "cursor", label: "Cursor del HTML body" },
                { value: "preview", label: "Lugar en la vista previa" },
              ]}
            />
          </Group>
        ) : null}
        <PickerBody onPick={pick} />
      </Modal>
    </>
  );
}

function PickerBody({ onPick }: { onPick: (image: ImageItem) => void }) {
  const [name, setName] = useState("");
  const [collector, setCollector] = useState("");
  // Every keystroke would otherwise be its own request.
  const [debouncedName] = useDebouncedValue(name.trim(), 250);
  const [debouncedCollector] = useDebouncedValue(collector.trim(), 250);

  const query = useImagesList({
    name: debouncedName,
    collector: debouncedCollector,
    page: 0,
    size: PAGE_SIZE,
  });
  const images = query.data?.content ?? [];
  const error = query.error ? toUiError(query.error) : null;

  return (
    <Stack gap="md">
      <Group grow align="flex-end">
        <TextInput
          label="Nombre"
          placeholder="logo"
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
          data-autofocus
        />
        <TextInput
          label="Collector"
          description="Exacto, distingue mayúsculas"
          placeholder="BBVA"
          value={collector}
          onChange={(event) => setCollector(event.currentTarget.value)}
        />
      </Group>

      {error ? (
        <Alert color="red" title="No se pudieron cargar las imágenes">
          {error.message}
        </Alert>
      ) : null}

      {query.isLoading ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : images.length === 0 && !error ? (
        <Text c="dimmed" ta="center" py="xl">
          No hay imágenes para estos filtros.
        </Text>
      ) : (
        <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }} spacing="sm">
          {images.map((image) => (
            <Thumbnail key={image.id} image={image} onPick={onPick} />
          ))}
        </SimpleGrid>
      )}
    </Stack>
  );
}

function Thumbnail({ image, onPick }: { image: ImageItem; onPick: (image: ImageItem) => void }) {
  return (
    <UnstyledButton
      onClick={() => onPick(image)}
      aria-label={image.name}
      p="xs"
      style={{
        border: "1px solid var(--mantine-color-default-border)",
        borderRadius: "var(--mantine-radius-sm)",
      }}
    >
      <Image
        src={image.publicUrl}
        alt=""
        h={90}
        fit="contain"
        bg="var(--mantine-color-default-hover)"
      />
      <Text size="xs" fw={600} mt={6} truncate title={image.name}>
        {image.name}
      </Text>
      <Group gap={4} mt={2} wrap="nowrap">
        <Text size="xs" c="dimmed">
          {image.width}×{image.height}
        </Text>
        {image.collector ? (
          <Badge size="xs" variant="light">
            {image.collector}
          </Badge>
        ) : null}
      </Group>
    </UnstyledButton>
  );
}
