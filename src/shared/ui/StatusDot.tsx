// 목록 표 상태 열 — 색 점 8 + 6 띄우고 글자(web/body · color/text). Figma IV-01 status-dot(385:426 부족 color/warning ·
// 385:427 과잉 color/primary). 상세 머리의 테두리 배지(StatusBadge)와 다름 — 목록에서는 점 + 글자(Figma 306:1789 설명)
// 색 이름은 설계 8장 상태 4종(기본 · 주의 · 위험 · 비활성)과 같게 + 성공(color/success — IV-01 정상, 12/7 추가)
import type { ReactNode } from 'react'

export type StatusTone = 'default' | 'success' | 'warning' | 'danger' | 'muted'

const DOT: Record<StatusTone, string> = {
    default: 'bg-primary',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-danger',
    muted: 'bg-text-hint',
}

export function StatusDot({ tone, children }: { tone: StatusTone; children: ReactNode }) {
    return (
        <span className="inline-flex items-center gap-1.5 text-body whitespace-nowrap text-text">
            <span aria-hidden className={`size-2 shrink-0 rounded-full ${DOT[tone]}`} />
            {children}
        </span>
    )
}
