import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Forward API calls to the Spring Boot backend; AI generation can take a minute.
    proxy: { "/api": { target: "http://localhost:8080", timeout: 300000, proxyTimeout: 300000 } },
  },
});
