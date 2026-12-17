// 상세 화면 카드 — 제목 줄(제목, 칩, 오른쪽 힌트) + 내용. 발주 요청(SO-02, SO-03, SO-06)과 구매 주문(PO-02, PO-03)이 같이 씀(#79).
// 대시보드(DA-01)의 할 일, 도착 지연 카드도 이 틀
import type { ReactNode } from 'react'

// badge: 제목 옆 회색 칩(SO-03 출고 품목의 'n품목', SO-02 요청 품목 카드와 같은 모양).
// warningBadge: 그 옆 주황 테두리 칩(SO-06 '차이 n품목', SO-02 도착완료 품목 카드의 칩과 같은 모양)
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
