import { withCrapTypescriptVitest } from "@barney-media/crap-typescript-vitest";
import { defineConfig } from "vitest/config";

const config = defineConfig({
  test: {
    globals: true,
    environment: "jsdom",
    testTimeout: 10000,
    hookTimeout: 10000,
  },
});

export default process.env.CRAP === "1"
  ? withCrapTypescriptVitest(config, {
      threshold: 10,
      failuresOnly: true,
      format: "text",
      junit: false,
    })
  : config;
