import { type RouteObject } from "react-router-dom";
import { AppLayout } from "./app/AppLayout";
import { BrowsePage } from "./features/templates/browse/BrowsePage";
import { ListPage } from "./features/templates/list/ListPage";
import { CreatePage } from "./features/templates/create/CreatePage";
import { EditDraftPage } from "./features/templates/edit/EditDraftPage";
import { ImagesPage } from "./features/images/ImagesPage";

export const routes: RouteObject[] = [
  {
    // Every screen renders inside the shell; pages bring only their content.
    element: <AppLayout />,
    children: [
      { path: "/", element: <BrowsePage /> },
      // The filter-and-scan table the browse view replaced. Kept reachable while
      // it is still the only place with status filtering and paging; delete it
      // once nothing is missing from the browse view.
      { path: "/list", element: <ListPage /> },
      { path: "/create", element: <CreatePage /> },
      { path: "/images", element: <ImagesPage /> },
      // Only drafts are editable; the page enforces that itself rather than
      // trusting that the only way in was the list's Edit button.
      {
        path: "/templates/:templateKey/versions/:version/edit",
        element: <EditDraftPage />,
      },
    ],
  },
];
