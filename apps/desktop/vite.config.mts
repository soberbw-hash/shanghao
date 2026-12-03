import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

import react from "@vitejs/plugin-react-swc";
import { defineConfig } from "vite";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const resolvePath = (...segments: string[]) => path.resolve(currentDirectory, ...segments);

export default defineConfig({
  base: "./",
  plugins: [
    react(),
    {
      name: "shanghao-dev-workspace",
      configureServer(server) {
        const directory = path.normalize(currentDirectory);
        const identity = createHash("sha256")
          .update(process.platform === "win32" ? directory.toLowerCase() : directory)
          .digest("hex");
        server.middlewares.use("/_shanghao_dev_workspace", (_request, response) => {
          response.setHeader("Cache-Control", "no-store");
          response.end(identity);
        });
      },
    },
  ],
  assetsInclude: ["**/*.aac", "**/*.mp3"],
  resolve: {
    alias: {
      "@renderer": resolvePath("src/renderer/src"),
      "@private-voice/shared": resolvePath("../../packages/shared/src"),
      "@private-voice/signaling": resolvePath("../../packages/signaling/src"),
      "@private-voice/webrtc": resolvePath("../../packages/webrtc/src"),
      "@private-voice/recording": resolvePath("../../packages/recording/src"),
      "@private-voice/ui": resolvePath("../../packages/ui/src"),
    },
  },
  root: resolvePath("src/renderer"),
  build: {
    outDir: resolvePath("dist"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolvePath("src/renderer/index.html"),
        overlay: resolvePath("src/renderer/overlay.html"),
      },
      output: {
        manualChunks(id) {
          const normalizedId = id.replaceAll("\\", "/");
          if (!normalizedId.includes("/node_modules/")) return undefined;
          if (
            normalizedId.includes("/react/") ||
            normalizedId.includes("/react-dom/") ||
            normalizedId.includes("/scheduler/")
          ) {
            return "vendor-react";
          }
          if (
            normalizedId.includes("/framer-motion/") ||
            normalizedId.includes("/motion-dom/") ||
            normalizedId.includes("/motion-utils/") ||
            normalizedId.includes("/gsap/")
          ) {
            return "vendor-motion";
          }
          if (normalizedId.includes("/lucide-react/")) return "vendor-icons";
          if (normalizedId.includes("/zustand/")) return "vendor-state";
          return undefined;
        },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    watch: {
      ignored: [
        "**/.dev-user-data/**",
        "**/dist/**",
        "**/dist-electron/**",
        "**/resources/asset-studio/**",
        "**/release/**",
      ],
    },
  },
});
