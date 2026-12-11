// 상세 카드 안의 정보 칸 — 칸 격자(InfoGrid, InfoCell)와 격자 아래 한 줄 칸(InfoLine).
// 발주 요청(SO-02, SO-03, SO-06)과 구매 주문(PO-03)이 같이 씀(#79)
import type { ReactNode } from 'react'

// 칸 격자 — 칸 사이 세로선, 줄 사이 가로선(Figma). 줄 끝 칸은 오른쪽 선 없음, 둘째 줄부터 위 선.
// Tailwind는 글자 그대로의 클래스만 만들어서 칸 수마다 클래스를 적어 둠. SO-02는 4칸, SO-03 발주 요약은 2칸, SO-06 발주 요약은 3칸
const GRID_COLUMNS = {
    2: 'grid-cols-2 [&>*:not(:nth-child(2n))]:border-r [&>*:nth-child(n+3)]:border-t',
    3: 'grid-cols-3 [&>*:not(:nth-child(3n))]:border-r [&>*:nth-child(n+4)]:border-t',
    4: 'grid-cols-4 [&>*:not(:nth-child(4n))]:border-r [&>*:nth-child(n+5)]:border-t',
} as const

export function InfoGrid({ columns = 4, children }: { columns?: keyof typeof GRID_COLUMNS; children: ReactNode }) {
    return <dl className={`grid border-b border-divider [&>*]:border-divider ${GRID_COLUMNS[columns]}`}>{children}</dl>
}

export function InfoCell({ label, value, meta }: { label: string; value: ReactNode; meta?: string }) {
    return (
        <div className="flex min-w-0 flex-col gap-1.5 px-6 py-4">
            <dt className="text-caption text-text-secondary">{label}</dt>
            <dd className="flex min-w-0 items-baseline gap-2">
                <span className="truncate text-body-strong text-text">{value}</span>
                {meta && <span className="truncate text-caption text-text-secondary">{meta}</span>}
            </dd>
        </div>
    )
}

// 격자 아래 한 줄 칸(메모, 차이 사유) — 이름이 왼쪽, 값이 옆(Figma)
export function InfoLine({ label, children }: { label: string; children: ReactNode }) {
    return (
        <dl className="flex items-baseline gap-4 px-6 py-3">
            <dt className="w-14 shrink-0 text-caption text-text-secondary">{label}</dt>
            <dd className="min-w-0 text-body text-text">{children}</dd>
        </dl>
    )
}
