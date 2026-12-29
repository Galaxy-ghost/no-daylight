import { defineConfig } from "vite";

export default defineConfig({
  // Relative paths let the same build run at a domain root or under /no-daylight/.
  base: "./",
  build: { target: "es2024" },
  worker: { format: "es" },
});
