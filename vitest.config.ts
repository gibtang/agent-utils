import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    globals: true,
    // The first DB-backed suite to run pays mongodb-memory-server's ~120MB
    // mongod download (cold cache each CI build), which blows past vitest's
    // 10s default hook cap. Give beforeAll ample room for that one-time fetch.
    hookTimeout: 180_000,
    include: ['__tests__/**/*.test.ts'],
    // DB-backed suites each boot a MongoMemoryServer and share a process-global
    // mongoose cache via __tests__/helpers/mongodb.ts. Running files in parallel
    // within a worker lets one file's setup clobber another's (shared `process.env`
    // + `global.mongoose`), producing flaky cross-file failures. Run files
    // serially for deterministic, isolated DB state.
    fileParallelism: false,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
      // Hono worker shims: the parity suites render the worker app (which
      // imports the Next app source directly), so next/* client APIs must
      // resolve to the worker shims exactly like the hono/island bundles.
      'next/link': path.resolve(__dirname, 'worker/next-shims/link.tsx'),
      'next/image': path.resolve(__dirname, 'worker/next-shims/image.tsx'),
      'next/navigation': path.resolve(__dirname, 'worker/next-shims/navigation.ts'),
      'next/server': path.resolve(__dirname, 'worker/next-shims/server.ts'),
      'next/headers': path.resolve(__dirname, 'worker/next-shims/headers.ts'),
      'next/og': path.resolve(__dirname, 'worker/next-shims/og-node.ts'),
      'next/font/google': path.resolve(__dirname, 'worker/next-shims/font.ts'),
      'server-only': path.resolve(__dirname, 'worker/next-shims/server-only.ts'),
    },
  },
});
