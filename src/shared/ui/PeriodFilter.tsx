// 목록 기간 칸 둘. 다른 칸 날짜도 함께 보냄(하나만 보내면 서버가 빠진 쪽을 다시 채워 날짜가 움직임)
// 기본과 같은 쪽은 주소에서 뺌(종료일이 오늘이면 날마다 따라감). 범위 밖 값은 반영하지 않음
import { addDays, defaultFrom, seoulToday, type Period, type PeriodRule } from '@/shared/lib'
import { DateInput } from './DateInput'

// 빠른 기간 버튼 하나. 끝은 늘 오늘이고 시작은 오늘에서 계산
export type PeriodPreset = { label: string; startOf: (today: string) => string }

type PeriodFilterProps = {
    label: string // 기준 날짜 이름(요청일, 등록일). 칸 이름에 씀
    rule: PeriodRule
    period: Period // periodOf 결과
    onChange: (values: { startDate: string | undefined; endDate: string | undefined }) => void // list.setFilters
    presets?: readonly PeriodPreset[] // 날짜 칸 뒤의 빠른 기간 버튼(재고 이력만, 12/21)
}

export function PeriodFilter({ label, rule, period, onChange, presets }: PeriodFilterProps) {
    const today = seoulToday()
    const fromMin = addDays(period.to, -(rule.maxDays - 1))
    const toMax = minDate(addDays(period.from, rule.maxDays - 1), today)
    const change = (from: string, to: string) => {
        if (from < fromMin || from > period.to || to < period.from || to > toMax) return
        onChange({ startDate: from === defaultFrom(to, rule) ? undefined : from, endDate: to === today ? undefined : to })
    }
    // 빠른 기간은 끝이 오늘이라 지금 칸의 범위와 상관없이 최대 기간만 봄
    // 오늘은 누른 때 다시 읽음. 화면을 그린 뒤 자정을 넘기면 그린 때의 오늘로는 하루가 어긋남
    const pick = (preset: PeriodPreset) => {
        const now = seoulToday()
        const from = preset.startOf(now)
        if (from < addDays(now, -(rule.maxDays - 1))) return
        onChange({ startDate: from === defaultFrom(now, rule) ? undefined : from, endDate: undefined })
    }

    return (
        <div role="group" aria-label={`${label} 기간`} className="flex shrink-0 items-center gap-1.5">
            <DateInput
                label={`${label} 시작`}
                value={period.from}
                min={fromMin}
                max={period.to}
                onChange={(value) => change(value || defaultFrom(period.to, rule), period.to)}
                className={DATE_WIDTH}
            />
            <span aria-hidden className="text-body text-text-secondary">
                ~
            </span>
            <DateInput
                label={`${label} 끝`}
                value={period.to}
                min={period.from}
                max={toMax}
                onChange={(value) => change(period.from, value || today)}
                className={DATE_WIDTH}
            />
            {presets && (
                // 붙은 버튼 묶음. 지금 기간과 같은 버튼만 눌림(날짜를 직접 고르면 다 풀림)
                <div role="group" aria-label={`${label} 빠른 기간`} className={PRESET_GROUP}>
                    {presets.map((preset, index) => {
                        const active = period.from === preset.startOf(today) && period.to === today
                        return (
                            <button
                                key={preset.label}
                                type="button"
                                aria-pressed={active}
                                onClick={() => pick(preset)}
                                className={`${PRESET_BUTTON} ${index > 0 ? 'border-l border-border-input' : ''} ${
                                    active ? 'bg-nav-selected text-body-strong text-primary' : 'bg-white text-text'
                                }`}
                            >
                                {preset.label}
                            </button>
                        )
                    })}
                </div>
            )}
        </div>
    )
}

// 날짜(2026-11-20, 칸 여백과 아이콘까지 130)가 들어가는 폭. 기간 목록 필터 줄이 [초기화]까지 한 줄에 들어가게 좁게
const DATE_WIDTH = 'w-34 shrink-0'

// 빠른 기간 묶음과 버튼. 버튼 폭은 고정(눌리면 굵어져도 옆 버튼이 밀리지 않게), 포커스 테두리는 묶음에 잘리지 않게 안쪽으로
// 폭 48은 굵은 '6개월'(33)과 양옆 여백. 재고 이력 필터가 1440 한 줄에 들어가게 56에서 줄임(12/21)
const PRESET_GROUP = 'ml-1.5 flex h-10 shrink-0 overflow-hidden rounded-md border border-border-input'
const PRESET_BUTTON = 'w-12 cursor-pointer text-body focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary'

const minDate = (a: string, b: string) => (a < b ? a : b)
