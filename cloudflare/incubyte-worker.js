// Proxies wraient.com/incubyte* to the Vercel project, stripping the prefix.
// Deploy as a Cloudflare Worker with route: wraient.com/incubyte*
const ORIGIN =
  "https://incubyte-assessment-rushikeshwastaken-7067s-projects.vercel.app";

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== "/incubyte" && !url.pathname.startsWith("/incubyte/")) {
      return fetch(request);
    }
    const path = url.pathname.slice("/incubyte".length) || "/";
    const headers = new Headers(request.headers);
    headers.delete("host");
    headers.set("x-forwarded-host", url.host);
    headers.set("x-forwarded-proto", "https");
    const init = { method: request.method, headers, redirect: "manual" };
    if (request.method !== "GET" && request.method !== "HEAD") {
      init.body = request.body;
    }
    return fetch(ORIGIN + path + url.search, init);
  },
};
