import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import '@/app/styles/index.css'
import { App } from '@/app/App'
import { bootstrap } from '@/shared/api'
import { env } from '@/shared/config'

// 개발용 가짜 서버(MSW)를 먼저 켜고 그림. 기다리지 않으면 첫 요청이 실제 서버로 나갈 수 있음
// 운영 빌드에서는 DEV가 false라 목 코드가 통째로 빠짐
async function enableMocking() {
  if (!import.meta.env.DEV || !env.useMock) return
  const { worker } = await import('./mocks/browser')
  await worker.start({
    onUnhandledFrame: 'bypass', // 핸들러가 없는 요청은 경고 없이 실제 서버로
    quiet: true, // 기본 로그는 비밀번호, 토큰이 든 본문을 콘솔에 찍어서 끔
  })
}

enableMocking().then(() => {
  // 앱 시작 재발급은 기다리지 않음(끝날 때까지 App이 로딩 화면을 그림). MSW 다음에 불러야 목 서버가 받음
  void bootstrap()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
