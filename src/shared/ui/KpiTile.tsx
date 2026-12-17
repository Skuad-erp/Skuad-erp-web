// 목록 위 숫자 상자 — Figma 00 KpiTile 306:1831(보기 전용 · 누를 수 있음 · 선택됨 · 오류)
// 여러 개는 화면이 <div className="grid auto-cols-fr grid-flow-col gap-4">로 같은 너비로 나눔
import type { ReactNode } from 'react'
import { IconChevronRight } from '@tabler/icons-react'
import { formatNumber } from '@/shared/lib'

type KpiTileProps = {
    label: string
    value: number | undefined // 불러오는 중이면 undefined
    isError?: boolean // 조회 실패
    onRetry?: () => void // 실패했을 때 › 자리의 [다시 시도](화면 명세 DA-01 '위젯 오류')
    onClick?: () => void // 있으면 상자 전체가 버튼 + ›: 아래 목록에 필터를 거는 상자, 또는 다른 목록으로 가는 상자(DA-01)
    // 그 필터가 지금 걸려 있음. 주지 않으면 aria-pressed를 달지 않음 — 다른 화면으로 가는 상자(DA-01)나 필터를 푸는 상자('전체')는
    // 켜고 끄는 버튼이 아니라서(화면 읽기 프로그램이 '안 눌림'으로 읽지 않게)
    selected?: boolean
    valueTone?: 'primary' | 'warning' | 'danger' // 숫자 강조 — PO-01 확정 대기 · 지연 · SO-04 도착 대기 1건 이상(조건은 화면이 정함)
}

const VALUE_TONE = { primary: 'text-primary', warning: 'text-warning', danger: 'text-danger' } as const

export function KpiTile({ label, value, isError = false, onRetry, onClick, selected, valueTone }: KpiTileProps) {
    // 데이터 → 오류 → 로딩: 다시 불러오기가 실패해도 보던 숫자를 둠. 처음 실패면 0이 아닌 "—"(CM-10).
    // 불러오는 중은 짧은 줄표 "–"(Figma CM-09 243:5223)
    const failed = value === undefined && isError
    const box = `flex w-full items-center justify-between rounded-lg border p-4 text-left ${
        selected ? 'border-primary bg-nav-selected' : 'border-divider bg-white'
    }`
    const text: ReactNode = (
        <span className="flex flex-col items-start gap-2">
            <span className={`text-caption ${selected ? 'text-primary' : 'text-text-secondary'}`}>{label}</span>
            <span className={`text-number ${failed ? 'text-text-hint' : valueTone ? VALUE_TONE[valueTone] : 'text-text'}`}>
                {value !== undefined ? formatNumber(value) : failed ? '—' : '–'}
            </span>
        </span>
    )

    // 실패면 상자를 버튼으로 만들지 않음 — 버튼 안에 [다시 시도] 버튼을 넣을 수 없어서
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
            // aria-pressed — 선택(필터 적용)이 색으로만 보이지 않게 화면 읽기 프로그램에도 '눌림 · 안 눌림'으로
            <button type="button" onClick={onClick} aria-pressed={selected} className={`${box} cursor-pointer`}>
                {text}
                <IconChevronRight size={16} aria-hidden className="text-text-secondary" />
            </button>
        )
    }
    return <div className={box}>{text}</div>
}
