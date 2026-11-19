import { afterEach, describe, expect, it, vi } from "vitest";
import { imagesApi } from "./imagesClient";

// The API root vite.config.ts provides to every test run.
const BASE = "http://localhost/api/v1/imagenes";

function answer(body: unknown, status = 200) {
  const fetchMock = vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function sentUrl(fetchMock: ReturnType<typeof answer>): string {
  return (fetchMock.mock.calls[0] as unknown as [string])[0];
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const WIRE_IMAGE = {
  id: "img-1",
  name: "logo",
  tags: ["header", "brand"],
  collector: "BBVA",
  path: "images/BBVA/logo.png",
  public_url: "https://cdn.example/images/BBVA/logo.png",
  content_type: "image/png",
  size_bytes: 2048,
  width: 120,
  height: 40,
  hash: "abc",
  status: "ACTIVE",
  created_by: "dev@local",
  created_at: "2026-10-01T00:00:00Z",
  updated_by: null,
  updated_at: null,
};

const IMAGE = {
  id: "img-1",
  name: "logo",
  tags: ["header", "brand"],
  collector: "BBVA",
  path: "images/BBVA/logo.png",
  publicUrl: "https://cdn.example/images/BBVA/logo.png",
  contentType: "image/png",
  sizeBytes: 2048,
  width: 120,
  height: 40,
  hash: "abc",
  status: "ACTIVE",
  createdBy: "dev@local",
  createdAt: "2026-10-01T00:00:00Z",
  updatedBy: null,
  updatedAt: null,
};

describe("imagesApi — read only", () => {
  it("lists with name, collector, page, size and one tags param per tag", async () => {
    const fetchMock = answer({
      content: [WIRE_IMAGE],
      page: 0,
      size: 20,
      total_elements: 1,
      total_pages: 1,
    });

    const page = await imagesApi.list({
      name: "logo",
      collector: "BBVA",
      tags: ["header", "brand"],
      page: 0,
      size: 20,
    });

    const url = new URL(sentUrl(fetchMock));
    expect(url.pathname).toBe("/api/v1/imagenes");
    expect(url.searchParams.getAll("tags")).toEqual(["header", "brand"]);
    expect(url.searchParams.get("name")).toBe("logo");
    expect(url.searchParams.get("collector")).toBe("BBVA");
    expect(url.searchParams.get("page")).toBe("0");
    expect(url.searchParams.get("size")).toBe("20");
    expect(page).toEqual({
      content: [IMAGE],
      page: 0,
      size: 20,
      totalElements: 1,
      totalPages: 1,
    });
  });

  it("omits blank filters, so blank never means 'an empty name'", async () => {
    const fetchMock = answer({ content: [], page: 0, size: 20, total_elements: 0, total_pages: 0 });

    await imagesApi.list({ name: "", collector: "", tags: [] });

    expect(sentUrl(fetchMock)).toBe(BASE);
  });

  it("reads one image by id, with a GET and no body", async () => {
    const fetchMock = answer(WIRE_IMAGE);

    expect(await imagesApi.get("img/1")).toEqual(IMAGE);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BASE}/img%2F1`);
    expect(init.method ?? "GET").toBe("GET");
    expect(init.body).toBeUndefined();
  });

  it("builds the stable content path of an image", () => {
    expect(imagesApi.contentUrl("img-1")).toBe(`${BASE}/img-1/contenido`);
  });
});
