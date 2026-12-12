import { cache, catalogue } from "./lib/queries";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { AuthProvider } from "./lib/auth-store";

const relPath = location.pathname.replace(/^\/incubyte(?=\/|$)/, "");
if (relPath === "/" || relPath.startsWith("/events/"))
  void cache.prefetchQuery(catalogue);
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={cache}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
