// TanStack query wrapping imagesApi.list. keepPreviousData keeps the last page's
// cards visible while the next page loads.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { imagesApi } from "../api/imagesClient";
import type { ListImagesParams } from "../api/types";
import { imageKeys } from "./queryKeys";

export function useImagesList(params: ListImagesParams) {
  return useQuery({
    queryKey: imageKeys.list(params),
    queryFn: () => imagesApi.list(params),
    placeholderData: keepPreviousData,
  });
}
