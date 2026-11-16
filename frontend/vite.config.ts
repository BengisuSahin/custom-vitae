import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Forward API calls to the Worker (`npm run dev` in worker/, port 8787). AI calls can take a minute.
    proxy: { "/api": { target: "http://localhost:8787", timeout: 300000, proxyTimeout: 300000 } },
  },
});
