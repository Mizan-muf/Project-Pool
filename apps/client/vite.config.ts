import path from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    alias: {
      "@pool/common": path.resolve(__dirname, "../../packages/common/src/index.ts"),
      "@pool/common/": path.resolve(__dirname, "../../packages/common/src/")
    }
  }
});

