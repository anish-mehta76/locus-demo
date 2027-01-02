import { defineConfig } from 'vitest/config';
export default defineConfig({ resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } }, test: { testTimeout: process.env.CI ? 120000 : 30000, hookTimeout: process.env.CI ? 120000 : 30000, include: ['tests/**/*.test.ts'] } });
