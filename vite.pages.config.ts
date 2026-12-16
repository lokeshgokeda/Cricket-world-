// Static build for GitHub Pages: `bun run build:pages` writes plain files to dist-pages/.
// base "./" keeps every path relative so the site works from username.github.io/repo-name/.
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  root: path.resolve(__dirname, "pages"),
  base: "./",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  build: { outDir: path.resolve(__dirname, "dist-pages"), emptyOutDir: true, chunkSizeWarningLimit: 900 },
});
