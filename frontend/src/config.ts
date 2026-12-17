export const config = {
  // Относительный origin: работает и через Vite-proxy (dev), и через Nginx (Docker/prod)
  apiUrl: import.meta.env.VITE_API_URL ?? (typeof window !== "undefined" ? window.location.origin : ""),
  obsBaseUrl: import.meta.env.VITE_OBS_BASE_URL ?? "",
  privacyVersion: "1.0",
  cookieVersion: "1.0",
};
