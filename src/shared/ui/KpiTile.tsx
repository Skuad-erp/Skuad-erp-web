// 목록 위 숫자 상자. 여러 개는 화면이 grid로 같은 너비로 나눔
import type { ReactNode } from 'react'
import { IconChevronRight } from '@tabler/icons-react'
import { formatNumber } from '@/shared/lib'

type KpiTileProps = {
    label: string
    // 불러오는 중이면 undefined. null은 받았지만 낼 값이 없음(실재고 보정 0건의 일치율). 0과 구분해 긴 대시
    value: number | null | undefined
    format?: (value: number) => string // 기본 천 단위 쉼표. 일치율은 '96.2%'
    aside?: ReactNode // 오른쪽 보조 글자(누를 수 없는 상자만, 실패면 '다시 시도'가 이 자리)
    isError?: boolean // 조회 실패
    onRetry?: () => void // 실패했을 때 › 자리의 다시 시도
    onClick?: () => void // 있으면 상자 전체가 버튼(필터를 걸거나 다른 목록으로 감)
    // 주지 않으면 aria-pressed를 안 닮(켜고 끄는 버튼이 아닌 상자가 '안 눌림'으로 읽히지 않게)
    selected?: boolean
    // 숫자 강조(조건은 화면이 정함). primary-vivid, success, muted는 목록 상태 점(확정, 활성, 비활성)과 같은 색
    valueTone?: 'primary' | 'primary-vivid' | 'warning' | 'danger' | 'success' | 'muted'
}

// 큰 숫자라 흰 바탕에선 밝은 경고색, 초록도 읽힘. 선택된 바탕에선 대비가 모자라 진한 색
const VALUE_TONE = {
    primary: 'text-primary',
    'primary-vivid': 'text-primary-vivid',
    warning: 'text-warning-vivid',
    danger: 'text-danger',
    success: 'text-success-vivid',
    muted: 'text-text-hint',
} as const
const SELECTED_VALUE_TONE = { ...VALUE_TONE, warning: 'text-warning', success: 'text-success' } as const

export function KpiTile({
    label,
    value,
    format = formatNumber,
    aside,
    isError = false,
    onRetry,
    onClick,
    selected,
    valueTone,
}: KpiTileProps) {
    // 다시 불러오기가 실패해도 보던 숫자를 둠. 처음 실패면 0 대신 긴 대시, 불러오는 중은 짧은 대시
    const failed = value === undefined && isError
    // 실패한 상자는 선택을 테두리로만 표시. 선택 바탕에선 빨간 '다시 시도'가 흐려서
    const box = `flex w-full items-center justify-between rounded-lg border p-4 text-left ${
        selected ? `border-primary ${failed ? 'bg-white' : 'bg-nav-selected'}` : 'border-divider bg-white'
    }`
    const tone = valueTone && (selected ? SELECTED_VALUE_TONE : VALUE_TONE)[valueTone]
    const text: ReactNode = (
        <span className="flex flex-col items-start gap-2">
            <span className={`text-caption ${selected ? 'text-primary' : 'text-text-secondary'}`}>{label}</span>
            <span className={`text-number ${failed || value === null ? 'text-text-hint' : (tone ?? 'text-text')}`}>
                {typeof value === 'number' ? format(value) : failed || value === null ? '—' : '–'}
            </span>
        </span>
    )

    // 실패면 상자를 버튼으로 안 만듦(버튼 안에 다시 시도 버튼을 넣을 수 없어서)
    if (failed) {
        return (
            <div className={box}>
                {text}
                {onRetry && (
                    <button type="button" onClick={onRetry} className="cursor-pointer text-caption text-danger">
                        다시 시도
                    </button>
                )}
            </div>
        )
    }
    if (onClick) {
        return (
            // aria-pressed: 선택이 색으로만 드러나지 않게
            <button type="button" onClick={onClick} aria-pressed={selected} className={`${box} cursor-pointer`}>
                {text}
                <IconChevronRight size={16} aria-hidden className="text-text-secondary" />
            </button>
        )
    }
    return (
        <div className={box}>
            {text}
            {aside}
        </div>
    )
}
