import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../../../app/providers";
import type { ImageItem } from "../../../api/types";
import { catalogueImageSnippet } from "./blockSnippets";
import { ImagePicker } from "./ImagePicker";

afterEach(cleanup);
afterEach(() => {
  vi.resetAllMocks();
});

vi.mock("../../../api/imagesClient", () => ({
  imagesApi: { list: vi.fn() },
}));

function image(overrides: Partial<ImageItem>): ImageItem {
  return {
    id: "img-1",
    name: "logo-pagotic",
    tags: ["seed"],
    collector: null,
    path: "/api/v1/imagenes/img-1/contenido",
    publicUrl: "https://cdn.example/logo-pagotic",
    contentType: "image/jpeg",
    sizeBytes: 2900,
    width: 200,
    height: 60,
    hash: "sha256:x",
    status: "ACTIVE",
    createdBy: "seed",
    createdAt: null,
    updatedBy: null,
    updatedAt: null,
    ...overrides,
  };
}

const LOGO = image({});
const ICON = image({
  id: "img-2",
  name: "ico-wallet",
  collector: "BBVA",
  publicUrl: "https://cdn.example/ico-wallet",
  width: 32,
  height: 32,
});

async function renderPicker(onInsert = vi.fn(), onPlace?: (snippet: string) => void) {
  const { imagesApi } = await import("../../../api/imagesClient");
  vi.mocked(imagesApi.list).mockResolvedValue({
    content: [LOGO, ICON],
    page: 0,
    size: 200,
    totalElements: 2,
    totalPages: 1,
  });
  render(
    <AppProviders>
      <ImagePicker onInsert={onInsert} onPlace={onPlace} />
    </AppProviders>,
  );
  return { onInsert, list: vi.mocked(imagesApi.list) };
}

describe("ImagePicker", () => {
  it("opens a grid of the catalogue's thumbnails", async () => {
    await renderPicker();

    await userEvent.click(screen.getByRole("button", { name: "Imagen" }));

    const logo = await screen.findByRole("button", { name: /logo-pagotic/ });
    expect(logo.querySelector("img")?.getAttribute("src")).toBe(LOGO.publicUrl);
    expect(screen.getByRole("button", { name: /ico-wallet/ })).toBeInTheDocument();
  });

  it("inserts the picked image's snippet and closes", async () => {
    const { onInsert } = await renderPicker();

    await userEvent.click(screen.getByRole("button", { name: "Imagen" }));
    await userEvent.click(await screen.findByRole("button", { name: /ico-wallet/ }));

    expect(onInsert).toHaveBeenCalledExactlyOnceWith(catalogueImageSnippet(ICON));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /ico-wallet/ })).not.toBeInTheDocument(),
    );
  });

  it("asks the API for the name typed in the search", async () => {
    const { list } = await renderPicker();

    await userEvent.click(screen.getByRole("button", { name: "Imagen" }));
    await userEvent.type(await screen.findByLabelText("Nombre"), "logo");

    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ name: "logo" })),
    );
  });

  it("hands the snippet to placement instead when the preview is chosen", async () => {
    const onPlace = vi.fn();
    const { onInsert } = await renderPicker(vi.fn(), onPlace);

    await userEvent.click(screen.getByRole("button", { name: "Imagen" }));
    await userEvent.click(await screen.findByText("Lugar en la vista previa"));
    await userEvent.click(await screen.findByRole("button", { name: /logo-pagotic/ }));

    expect(onPlace).toHaveBeenCalledExactlyOnceWith(catalogueImageSnippet(LOGO));
    expect(onInsert).not.toHaveBeenCalled();
  });

  it("offers no placement choice when nothing can place", async () => {
    await renderPicker();

    await userEvent.click(screen.getByRole("button", { name: "Imagen" }));
    await screen.findByRole("button", { name: /logo-pagotic/ });

    expect(screen.queryByText("Lugar en la vista previa")).not.toBeInTheDocument();
  });
});
