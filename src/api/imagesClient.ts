// Read-only typed client for the image catalogue of
// notification-template-service (/api/v1/imagenes). Upload, metadata edits and
// archiving exist on the API but are deliberately not exposed here.
import { API_BASE_URL } from "./config";
import { apiRequest } from "./http";
import type { ListImagesParams } from "./types";
import {
  fromWireImage,
  fromWirePage,
  toWireImageListQuery,
  type WireImageResult,
  type WirePageResult,
} from "./wire";

const COLLECTION = "/imagenes";
const seg = encodeURIComponent;

export const imagesApi = {
  // Non-archived images, ordered by name then id.
  list(params: ListImagesParams = {}) {
    return apiRequest<WirePageResult<WireImageResult>>(
      `${COLLECTION}${toWireImageListQuery(params)}`,
    ).then((page) => fromWirePage(page, fromWireImage));
  },

  // One image by id. Archived images are still readable here.
  get(id: string) {
    return apiRequest<WireImageResult>(`${COLLECTION}/${seg(id)}`).then(fromWireImage);
  },

  // The internal stable path: a 302 to the current file's public URL. A URL to
  // put in an <img src> or a link, not something to fetch as JSON.
  contentUrl(id: string) {
    return `${API_BASE_URL}${COLLECTION}/${seg(id)}/contenido`;
  },
};
