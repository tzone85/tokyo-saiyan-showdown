import { defineConfig } from "vite";
import { tokyoSaiyanLanVitePlugin } from "./server/lanRelayPlugin.js";

export default defineConfig({
  server: {
    host: "0.0.0.0",
    port: 5173,
  },
  preview: {
    host: "0.0.0.0",
    port: 4173,
  },
  plugins: [tokyoSaiyanLanVitePlugin()],
});
