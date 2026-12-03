// 소속 칩 — 화면 명세 '공통 레이아웃'. 본사 primary / 지점 text-secondary 바탕, 높이 18 · 좌우 8 · 알약 모양
type TenancyChipProps = {
    type: 'HQ' | 'BRANCH'
    label: string
}

export function TenancyChip({ type, label }: TenancyChipProps) {
    const background = type === 'HQ' ? 'bg-primary' : 'bg-text-secondary'
    return (
        <span className={`inline-flex h-4.5 shrink-0 items-center rounded-full px-2 text-label text-white ${background}`}>
            {label}
        </span>
    )
}
