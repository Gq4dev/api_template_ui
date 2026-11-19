// Root of the notification-template-service API (e.g. /api/v1). Never hard-code
// the host — always read it from the environment so dev/staging/prod can point at
// different backends. Each client appends its own collection (/plantillas,
// /imagenes). In dev it is usually relative (/api/v1) and goes through the Vite
// proxy; see vite.config.ts.
const baseUrl = import.meta.env.VITE_API_BASE_URL;

if (!baseUrl) {
  throw new Error(
    "VITE_API_BASE_URL is not set. Copy .env.example to .env.local and set the API root (e.g. /api/v1).",
  );
}

// A trailing slash would double up with the collection path every client adds.
export const API_BASE_URL: string = baseUrl.replace(/\/+$/, "");
