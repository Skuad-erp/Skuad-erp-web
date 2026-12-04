import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import '@/app/styles/index.css'
import { App } from '@/app/App'
import { bootstrap } from '@/shared/api'
import { env } from '@/shared/config'

// 개발용 가짜 서버(MSW)를 먼저 켜고 그린다 — 기다리지 않으면 첫 요청이 실제 서버로 새어 나갈 수 있음.
// import.meta.env.DEV는 빌드 때 false로 바뀌어, 운영 번들에서는 아래 import와 목 코드가 통째로 빠진다.
async function enableMocking() {
  if (!import.meta.env.DEV || !env.useMock) return
  const { worker } = await import('./mocks/browser')
  await worker.start({
    onUnhandledFrame: 'bypass', // 핸들러가 없는 요청은 경고 없이 실제 서버로
    quiet: true, // MSW 기본 로그는 요청 · 응답 본문(비밀번호 · 토큰)을 콘솔에 찍는다 — 로그 금지 규칙
  })
}

enableMocking().then(() => {
  // 앱 시작 재발급 — 시작만 하고 기다리지 않음. 끝날 때까지는 App이 FullPageLoading을 그림.
  // MSW 다음에 불러야 재발급 요청을 목 서버가 받음. 렌더보다 먼저 불러야 저장된 로그인이 없을 때 로딩 화면 없이 바로 그림
  void bootstrap()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
