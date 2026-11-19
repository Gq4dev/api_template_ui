import { useMemo, useState } from "react";
import {
  Alert,
  Anchor,
  Badge,
  Card,
  Center,
  Group,
  Image,
  Loader,
  Pagination,
  Paper,
  SimpleGrid,
  TagsInput,
  Text,
  TextInput,
} from "@mantine/core";
import { PageHeader } from "../../app/PageHeader";
import { useImagesList } from "../../queries/useImagesList";
import { toUiError } from "../../lib/errors";
import type { ImageItem, ListImagesParams } from "../../api/types";

const PAGE_SIZE = 24;

interface ImageFilterState {
  name: string;
  collector: string;
  tags: string[];
  page: number;
}

const EMPTY_FILTERS: ImageFilterState = { name: "", collector: "", tags: [], page: 0 };

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Container — owns filters and paging, drives the read-only image list.
export function ImagesPage() {
  const [filters, setFilters] = useState<ImageFilterState>(EMPTY_FILTERS);

  // The collector goes out as typed: the server matches it exactly.
  const params = useMemo<ListImagesParams>(
    () => ({
      name: filters.name.trim(),
      collector: filters.collector.trim(),
      tags: filters.tags,
      page: filters.page,
      size: PAGE_SIZE,
    }),
    [filters],
  );
  const listQuery = useImagesList(params);

  function updateFilter<K extends keyof ImageFilterState>(field: K, value: ImageFilterState[K]) {
    setFilters((prev) => ({ ...prev, [field]: value, page: 0 }));
  }

  const listError = listQuery.error ? toUiError(listQuery.error) : null;
  const images = listQuery.data?.content ?? [];
  const totalPages = listQuery.data?.totalPages ?? 0;

  return (
    <>
      <PageHeader
        title="Imágenes"
        description="Catálogo de imágenes no archivadas, con filtros por nombre, Collector y tags."
      />

      <Paper withBorder p="md">
        <Group align="flex-end" gap="md" wrap="wrap">
          <TextInput
            label="Nombre"
            description="Coincide con cualquier parte del nombre"
            placeholder="logo"
            value={filters.name}
            onChange={(event) => updateFilter("name", event.currentTarget.value)}
          />
          <TextInput
            label="Collector"
            description="Exacto, distingue mayúsculas"
            placeholder="BBVA"
            value={filters.collector}
            onChange={(event) => updateFilter("collector", event.currentTarget.value)}
          />
          <TagsInput
            label="Tags"
            description="La imagen debe tener todos"
            placeholder="Enter para agregar"
            value={filters.tags}
            onChange={(value) => updateFilter("tags", value)}
            clearable
            miw={240}
          />
        </Group>
      </Paper>

      {listError ? (
        <Alert color="red" title="No se pudieron cargar las imágenes" mt="md">
          {listError.message}
        </Alert>
      ) : null}

      {listQuery.isLoading ? (
        <Center mt="xl">
          <Loader />
        </Center>
      ) : images.length === 0 && !listError ? (
        <Text c="dimmed" ta="center" mt="xl">
          No hay imágenes para estos filtros.
        </Text>
      ) : (
        <SimpleGrid cols={{ base: 1, xs: 2, md: 3, lg: 4 }} mt="md">
          {images.map((image) => (
            <ImageCard key={image.id} image={image} />
          ))}
        </SimpleGrid>
      )}

      {totalPages > 1 ? (
        <Group justify="center" mt="lg">
          <Pagination
            total={totalPages}
            value={filters.page + 1}
            // Mantine Pagination is 1-based; the API is 0-based.
            onChange={(page) => setFilters((prev) => ({ ...prev, page: page - 1 }))}
          />
        </Group>
      ) : null}
    </>
  );
}

// Presentational — one image with the metadata an author needs to embed it.
function ImageCard({ image }: { image: ImageItem }) {
  return (
    <Card withBorder padding="sm">
      <Card.Section>
        <Image
          src={image.publicUrl}
          alt={image.name}
          h={140}
          fit="contain"
          bg="var(--mantine-color-default-hover)"
        />
      </Card.Section>
      <Group justify="space-between" mt="sm" gap="xs" wrap="nowrap">
        <Text fw={600} truncate title={image.name}>
          {image.name}
        </Text>
        <Badge variant="light" color={image.collector ? "blue" : "gray"}>
          {image.collector ?? "Genérica"}
        </Badge>
      </Group>
      <Text size="xs" c="dimmed" mt={4}>
        {image.width}×{image.height} · {formatBytes(image.sizeBytes)} · {image.contentType}
      </Text>
      {image.tags.length > 0 ? (
        <Group gap={4} mt="xs">
          {image.tags.map((tag) => (
            <Badge key={tag} size="xs" variant="outline">
              {tag}
            </Badge>
          ))}
        </Group>
      ) : null}
      <Anchor href={image.publicUrl} target="_blank" rel="noreferrer" size="xs" mt="xs" truncate>
        {image.publicUrl}
      </Anchor>
    </Card>
  );
}
