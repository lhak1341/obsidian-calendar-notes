/// <reference types="node" />
import { configDefaults, defineConfig } from "vitest/config";

import path from "path";

export default defineConfig({
  test: {
    environment: "jsdom",
    restoreMocks: true,
    // temp/ holds reference repos saved for comparison, not this plugin's tests.
    exclude: [...configDefaults.exclude, "temp/**", "calendar-notes-test-vault/**"],
    setupFiles: [path.resolve(__dirname, "src/__mocks__/setupMoment.ts")],
  },
  resolve: {
    alias: {
      obsidian: path.resolve(__dirname, "src/__mocks__/obsidian.ts"),
      src: path.resolve(__dirname, "src"),
    },
  },
});
