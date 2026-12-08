import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig(function (_a) {
    var mode = _a.mode;
    var env = loadEnv(mode, '.', '');
    var apiTarget = env.VITE_API_PROXY_TARGET || 'http://localhost:8080';
    return {
        plugins: [react()],
        server: {
            port: 5173,
            host: '0.0.0.0',
            proxy: {
                '/api': {
                    target: apiTarget,
                    changeOrigin: true,
                },
            },
        },
        test: {
            globals: true,
            environment: 'jsdom',
            coverage: {
                provider: 'v8',
                reporter: ['text', 'html'],
                // The bank import is held to a coverage bar of its own.
                include: ['src/bankImport/**/*.ts', 'src/BankImportPage.tsx'],
                exclude: ['src/bankImport/**/*.test.ts', 'src/bankImport/fixtures/**', 'src/bankImport/browserReader.ts'],
                thresholds: { lines: 90, branches: 90, functions: 90, statements: 90 },
            },
        },
    };
});
