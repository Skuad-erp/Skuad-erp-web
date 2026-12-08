// 목록 오른쪽에 붙는 상세 패널 틀 — Figma IV-01 detail-panel-box(401:530). US-03 사용자 상세도 같은 틀(설계 8장)
// 머리(고정) · 본문(이 안만 스크롤 — 창고가 많아도 머리 · 아래 버튼 줄은 그대로) · 아래 버튼 줄(고정, 오른쪽 정렬)
// 내용 · 상태(로딩 · 오류 · 찾을 수 없음)는 쓰는 화면이 채움 — 패널마다 보여 줄 항목이 달라서
import type { ReactNode } from 'react'

type DetailPanelProps = {
    label: string // 패널 이름(화면 읽기 프로그램) — 예: '재고 상세'
    header?: ReactNode // 데이터가 없으면(로딩 · 오류) 비움
    footer?: ReactNode
    children: ReactNode
}

export function DetailPanel({ label, header, footer, children }: DetailPanelProps) {
    return (
        <section aria-label={label} className="flex w-100 shrink-0 flex-col overflow-hidden rounded-lg border border-divider bg-white">
            {header && <div className="shrink-0 px-4 pt-4">{header}</div>}
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
            {footer && <div className="flex shrink-0 justify-end gap-2 border-t border-divider px-4 py-2">{footer}</div>}
        </section>
    )
}
