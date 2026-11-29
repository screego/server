import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
    base: './',
    server: {
        host: '127.0.0.1',
        port: 3000,
        open: false,
        proxy: {
            '^/(config|stream|api/.*|admin/api/.*|branding/.*|kiosk/.*)$': {
                target: 'http://localhost:5050',
                ws: true,
            },
        },
    },
    build: {outDir: 'build/', chunkSizeWarningLimit: 900},
    plugins: [react()],
});
