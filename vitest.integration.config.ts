import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/integration/**/*.integration.test.ts'],
    exclude: [...configDefaults.exclude, 'template-*'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
  publicDir: false,
})
