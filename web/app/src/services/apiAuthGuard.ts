import axios from "axios";

const ownerActions = /^\/api\/(?:ledger\/(?:trade|pending)|signals\/webhook|equity-terminal\/(?:arm|order|close\/[^/]+|pending\/[^/]+|flatten|reset|settings|premarket\/run)|research\/(?:run|premarket\/run))\/?$/;

function needsOwnerLogin(url: string, method: string, status: number, challenge?: string | null) {
  if (status !== 401 && status !== 403) return false;
  const target = new URL(url, window.location.href);
  if (target.origin !== window.location.origin) return false;
  return challenge === "required" ||
    (status === 401 && method.toUpperCase() !== "GET" && ownerActions.test(target.pathname));
}

if (typeof window !== "undefined") {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const response = await nativeFetch(input, init);
    const url = input instanceof Request ? input.url : String(input);
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    if (needsOwnerLogin(url, method, response.status, response.headers.get("X-Terminal-Owner-Login"))) {
      window.dispatchEvent(new Event("terminal-owner-login"));
    }
    return response;
  };

  axios.interceptors.response.use(undefined, error => {
    const { config, response } = error;
    if (config && response && needsOwnerLogin(config.url, config.method || "GET", response.status, response.headers?.["x-terminal-owner-login"])) {
      window.dispatchEvent(new Event("terminal-owner-login"));
    }
    return Promise.reject(error);
  });
}
