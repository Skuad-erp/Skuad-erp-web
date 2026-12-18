// 소속 칩. 본사는 primary, 지점은 회색 바탕
type TenancyChipProps = {
    type: 'HQ' | 'BRANCH'
    label: string
}

export function TenancyChip({ type, label }: TenancyChipProps) {
    const background = type === 'HQ' ? 'bg-primary' : 'bg-text-secondary'
    return (
        // 폭이 모자라면 이름을 말줄임(지점 이름은 최대 50자)
        <span className={`inline-flex h-4.5 min-w-0 max-w-full items-center rounded-full px-2 text-label text-white ${background}`}>
            <span className="truncate">{label}</span>
        </span>
    )
}
