import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'
import { msw } from 'msw/vite'

export default defineConfig({
  // 개발 서버에서만 MSW 워커 파일(mockServiceWorker.js)을 제공한다.
  // worker-only 모드는 빌드 때도 dist에 워커 파일을 넣으므로 apply: 'serve'로 개발 서버에서만 켠다.
  // worker-only: 시작은 main.tsx가 setupWorker로 직접 한다(onUnhandledFrame: 'bypass'를 넘기려고)
  plugins: [react(), tailwindcss(), { ...msw({ mode: 'worker-only' }), apply: 'serve' }],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
})
