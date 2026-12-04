// 토스트 띄우기 — App의 ToastProvider가 넣어 준 함수를 꺼낸다.
// Toast.tsx와 나눈 이유: 컴포넌트 파일이 훅까지 내보내면 Vite 빠른 새로고침이 그 파일을 통째로 다시 불러옴(ESLint react-refresh 규칙)
import { createContext, useContext } from 'react'

export type ToastOptions = {
    message: string // 실패면 서버 error.message 그대로
    action?: { label: string; onClick: () => void } // 오른쪽 동작 1개(Figma) — 예: 다시 시도 · 주문 보기 · 새로고침
}

// 같은 세그먼트(Toast.tsx)만 쓰므로 index.ts로는 내보내지 않음
export const ToastContext = createContext<((options: ToastOptions) => void) | null>(null)

export function useToast() {
    const showToast = useContext(ToastContext)
    // Provider 밖에서 부르면 조용히 무시하지 않고 바로 알림 — 연결 실수를 개발 중에 찾으려고
    if (!showToast) throw new Error('useToast는 ToastProvider 안에서만 쓸 수 있습니다')
    return showToast
}
