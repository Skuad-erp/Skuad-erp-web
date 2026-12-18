// 공통 토스트. 5초 뒤 사라지고 한 번에 하나(새 토스트가 이전 것을 바꿈)
// 성공과 실패는 문구로만 구분해서 종류 prop이 없음
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ToastContext, type ToastOptions } from './useToast'

const DURATION_MS = 5_000

export function ToastProvider({ children }: { children: ReactNode }) {
    const [toast, setToast] = useState<ToastOptions | null>(null)

    // 새 토스트가 오면 객체가 바뀌어 타이머를 처음부터 다시 잼(같은 문구를 다시 띄워도 5초)
    useEffect(() => {
        if (!toast) return
        const timer = setTimeout(() => setToast(null), DURATION_MS)
        return () => clearTimeout(timer)
    }, [toast])

    // 고정 함수 하나만 내려 줘서 토스트가 바뀌어도 쓰는 화면은 다시 안 그려짐
    const showToast = useCallback((options: ToastOptions) => setToast(options), [])

    // 먼저 닫고 실행. 동작이 띄운 새 토스트를 지우지 않게
    const runAction = () => {
        const action = toast?.action
        setToast(null)
        action?.onClick()
    }

    return (
        <ToastContext value={showToast}>
            {children}
            {/* 화면 읽기 프로그램이 읽도록 status 자리는 늘 그려 둠(자리까지 새로 생기면 못 읽을 때가 있음) */}
            <div role="status" className="fixed bottom-9 left-1/2 z-50 -translate-x-1/2">
                {toast && (
                    // 긴 서버 문구는 자르지 않고 줄을 바꿈
                    <div className="flex min-h-13 w-180 items-center justify-between gap-6 rounded-md bg-text px-6 py-2 text-white">
                        <p className="text-body">{toast.message}</p>
                        {toast.action && (
                            <button type="button" onClick={runAction} className="shrink-0 cursor-pointer text-body-strong">
                                {toast.action.label}
                            </button>
                        )}
                    </div>
                )}
            </div>
        </ToastContext>
    )
}
