// 소속 칩. 본사는 primary, 지점은 회색 바탕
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
