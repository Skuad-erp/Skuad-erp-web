// 상세 화면 카드(제목 줄과 내용). 주문 상세와 대시보드 카드가 같이 씀
import type { ReactNode } from 'react'

// badge는 제목 옆 회색 칩, warningBadge는 그 옆 주황 테두리 칩
type CardProps = { title: string; badge?: string; warningBadge?: string; hint?: string; children: ReactNode }

export function Card({ title, badge, warningBadge, hint, children }: CardProps) {
    return (
        <section aria-label={title} className="rounded-lg border border-divider bg-white">
            <div className="flex h-13 items-center gap-4 border-b border-divider px-6">
                <div className="flex items-center gap-2">
                    <h2 className="text-body-strong text-text">{title}</h2>
                    {badge && <span className="rounded bg-surface-subtle px-2 py-0.5 text-label text-text-secondary">{badge}</span>}
                    {warningBadge && <span className="rounded border border-warning px-2 py-px text-label text-warning">{warningBadge}</span>}
                </div>
                {hint && <p className="ml-auto text-caption text-text-secondary">{hint}</p>}
            </div>
            {children}
        </section>
    )
}
