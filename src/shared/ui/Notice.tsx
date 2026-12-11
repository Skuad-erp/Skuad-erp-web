// 안내 띠 — 테두리 상자 + 제목 + 본문(SO-02 재고 부족, 거절됨, 취소됨, 처리 결과 확인). 목록 SO-01, SO-04의 처리 결과 띠도
// 같은 모양(#62). 구매 주문(PO) 화면도 같이 써서 shared로 옮김(#79)
import type { ReactNode } from 'react'

const NOTICE_TONE = {
    danger: { box: 'border-danger bg-white', title: 'text-danger' },
    warning: { box: 'border-warning bg-white', title: 'text-warning' },
    muted: { box: 'border-divider bg-surface-subtle', title: 'text-text' },
} as const

export function Notice({ tone, title, children }: { tone: keyof typeof NOTICE_TONE; title: string; children: ReactNode }) {
    return (
        <section aria-label={title} className={`rounded-lg border px-6 py-4 ${NOTICE_TONE[tone].box}`}>
            <h2 className={`text-body-strong ${NOTICE_TONE[tone].title}`}>{title}</h2>
            <div className="mt-1 text-body text-text-secondary">{children}</div>
        </section>
    )
}
