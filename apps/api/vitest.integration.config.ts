import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@continuum/shared": path.resolve(
        __dirname,
        "../../packages/shared/src/index.ts",
      ),
    },
  },
  test: {
    environment: "node",
    // Suites share a live API and database, including unfiltered catalog metadata.
    fileParallelism: false,
    include: ["test/integration/**/*.test.ts"],
  },
});
