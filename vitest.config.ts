// Unit tests for the pure logic shared by the Worker and the frontend (no Cloudflare runtime needed).
import { defineConfig } from "vitest/config";

export default defineConfig({ test: { include: ["worker/test/**/*.test.ts"] } });
