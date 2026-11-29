import axios from "axios";

let apiAuthCancelled = false;

function isApiUrl(url: string): boolean {
  return url.startsWith("/api/") || url.includes("/api/");
}

function installApiAuthGuard() {
  if (typeof window === "undefined") return;

  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (apiAuthCancelled && isApiUrl(url)) {
      return new Response(JSON.stringify({ error: "Authentication cancelled" }), {
        status: 401,
        statusText: "Unauthorized",
        headers: { "Content-Type": "application/json" },
      });
    }
    const response = await nativeFetch(input, init);
    if (response.status === 401 && isApiUrl(url)) {
      apiAuthCancelled = true;
    }
    return response;
  };

  axios.interceptors.request.use((config) => {
    const url = config.url ?? "";
    if (apiAuthCancelled && isApiUrl(url)) {
      return Promise.reject(
        new axios.AxiosError("Authentication cancelled", "ERR_CANCELED", config)
      );
    }
    return config;
  });

  axios.interceptors.response.use(
    (response) => response,
    (error) => {
      const url = error?.config?.url ?? "";
      if (error?.response?.status === 401 && isApiUrl(url)) {
        apiAuthCancelled = true;
      }
      return Promise.reject(error);
    }
  );
}

installApiAuthGuard();
