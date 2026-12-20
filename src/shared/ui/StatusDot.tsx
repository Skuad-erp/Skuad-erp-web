// 목록 표 상태 열(색 점과 글자)
import type { ReactNode } from 'react'

export type StatusTone = 'default' | 'success' | 'warning' | 'danger' | 'muted'

const DOT: Record<StatusTone, string> = {
    default: 'bg-primary-vivid',
    success: 'bg-success-vivid',
    warning: 'bg-warning-vivid',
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
