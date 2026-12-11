import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";
import { exhibitRelay } from "./exhibit/relay.js";

export default defineConfig({
  plugins: [sveltekit(), exhibitRelay()],
  // categories.json sits in the project root (shared with pipeline/), outside
  // the folders the dev server serves by default.
  server: { fs: { allow: ["categories.json"] }, allowedHosts: [".local"] },
  // the exhibition computer by its network name, e.g. http://showcases.local:8080
  preview: { allowedHosts: [".local"] },
});
