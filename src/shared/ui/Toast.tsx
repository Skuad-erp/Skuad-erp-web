// 공통 토스트 — Figma 00 Toast(306:1982) · CM-05 · 07 · 08 화면.
// 화면 아래 가운데(아래 36px) 720×52, color/text 바탕 + 흰 글자, 오른쪽 동작 1개.
// 성공 · 실패는 모양이 같고 문구로만 구분(Figma) → 종류 prop 없음.
// 5초 뒤 사라지고 한 번에 하나 — 새 토스트가 이전 것을 바꿈(Figma에 시간 · 쌓임이 없어 12/3에 정함)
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

    // 내려 주는 건 이 함수 하나(고정) — 토스트가 바뀌어도 useToast를 쓰는 화면은 다시 그려지지 않음
    const showToast = useCallback((options: ToastOptions) => setToast(options), [])

    // 동작을 누르면 먼저 닫고 실행 — 동작이 새 토스트를 띄워도(예: 다시 시도 실패) 그걸 지우지 않게
    const runAction = () => {
        const action = toast?.action
        setToast(null)
        action?.onClick()
    }

    return (
        <ToastContext value={showToast}>
            {children}
            {/* 보조기기가 바뀐 내용을 읽도록 자리는 늘 그려 둠 — 내용이 생길 때 자리까지 새로 생기면 못 읽는 경우가 있음 */}
            <div role="status" className="fixed bottom-9 left-1/2 z-50 -translate-x-1/2">
                {toast && (
                    // 높이는 '최소' 52 — 긴 서버 문구를 자르지 않고 줄을 바꿈(한 줄이면 Figma와 같음)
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
