// 빈 상태 · 검색 결과 없음 · 조회 실패 안내 — 표 본문 · 상세 패널 가운데(Figma CM-03 · CM-10)
// DataTable에만 있던 것을 IV-01 상세 패널도 쓰게 되어 꺼냄(12/7)
import type { ReactNode } from 'react'

type StateMessageProps = {
    title: string
    description?: string
    action?: ReactNode
    tone?: 'default' | 'danger' // 조회 실패는 빨간 제목(CM-10)
}

export function StateMessage({ title, description, action, tone = 'default' }: StateMessageProps) {
    return (
        <div className="flex flex-1 flex-col items-center justify-center px-4 py-16 text-center">
            <p className={`text-heading ${tone === 'danger' ? 'text-danger' : 'text-text'}`}>{title}</p>
            {description && <p className="mt-2 text-body text-text-secondary">{description}</p>}
            {action && <div className="mt-6">{action}</div>}
        </div>
    )
}
