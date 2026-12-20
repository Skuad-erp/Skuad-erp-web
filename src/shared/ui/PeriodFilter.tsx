// 목록 기간 칸 둘. 다른 칸 날짜도 함께 보냄(하나만 보내면 서버가 빠진 쪽을 다시 채워 날짜가 움직임)
// 기본과 같은 쪽은 주소에서 뺌(종료일이 오늘이면 날마다 따라감). 범위 밖 값은 반영하지 않음
import { addDays, defaultFrom, seoulToday, type Period, type PeriodRule } from '@/shared/lib'
import { DateInput } from './DateInput'

type PeriodFilterProps = {
    label: string // 기준 날짜 이름(요청일, 등록일). 칸 이름에 씀
    rule: PeriodRule
    period: Period // periodOf 결과
    onChange: (values: { startDate: string | undefined; endDate: string | undefined }) => void // list.setFilters
}

export function PeriodFilter({ label, rule, period, onChange }: PeriodFilterProps) {
    const today = seoulToday()
    const fromMin = addDays(period.to, -(rule.maxDays - 1))
    const toMax = minDate(addDays(period.from, rule.maxDays - 1), today)
    const change = (from: string, to: string) => {
        if (from < fromMin || from > period.to || to < period.from || to > toMax) return
        onChange({ startDate: from === defaultFrom(to, rule) ? undefined : from, endDate: to === today ? undefined : to })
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
        </div>
    )
}

// 날짜(2026-11-20, 칸 여백과 아이콘까지 130)가 들어가는 폭. 기간 목록 필터 줄이 [초기화]까지 한 줄에 들어가게 좁게
const DATE_WIDTH = 'w-34 shrink-0'

const minDate = (a: string, b: string) => (a < b ? a : b)
