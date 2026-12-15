import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'
import { msw } from 'msw/vite'

export default defineConfig(({ mode }) => {
  // 개발 서버가 /api 요청을 넘길 Gateway 주소(.env.local의 API_PROXY_TARGET). 세 번째 인자 ''는 VITE_로 시작하지 않는 이름도
  // 읽게 함. 이 값은 설정 파일에서만 쓰고 번들(import.meta.env)에는 들어가지 않음
  const { API_PROXY_TARGET } = loadEnv(mode, process.cwd(), '')

  return {
    // 개발 서버에서만 MSW 워커 파일(mockServiceWorker.js)을 제공한다.
    // worker-only 모드는 빌드 때도 dist에 워커 파일을 넣으므로 apply: 'serve'로 개발 서버에서만 켠다.
    // worker-only: 시작은 main.tsx가 setupWorker로 직접 한다(onUnhandledFrame: 'bypass'를 넘기려고)
    plugins: [react(), tailwindcss(), { ...msw({ mode: 'worker-only' }), apply: 'serve' }],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    // 화면과 API를 같은 출처로 맞춤(웹 인증 쿠키 설계 ①). 웹 Refresh 쿠키는 SameSite=Strict, Domain 없음이라 화면과 Gateway가
    // 같은 사이트일 때만 실린다. 브라우저는 5173에만 보내고 개발 서버가 Gateway로 넘겨서, localhost:5173과 EC2처럼 다른 사이트여도
    // 쿠키가 간다. changeOrigin은 Host만 대상 주소로 바꾸고 Origin(http://localhost:5173)은 그대로 간다. Gateway CORS는 기본이
    // 빈 값(미적용, 12/14 명세 '웹은 같은 출처 프록시로 호출')이라 허용 목록이 필요 없고, Gateway에 CORS를 켜면 그때만 이 주소를
    // 넣어야 함. 값이 없으면 프록시 없음(전부 목일 때. 목은 브라우저 안에서 같은 주소로 받음)
    server: API_PROXY_TARGET ? { proxy: { '/api': { target: API_PROXY_TARGET, changeOrigin: true } } } : {},
  }
})
