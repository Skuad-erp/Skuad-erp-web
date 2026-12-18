// 목록 기간 칸 둘. 다른 칸 날짜도 함께 보냄(하나만 보내면 서버가 빠진 쪽을 다시 채워 날짜가 움직임)
// 기본과 같은 쪽은 주소에서 뺌(종료일이 오늘이면 날마다 따라감). 범위 밖 값은 반영하지 않음
import { addDays, defaultFrom, seoulToday, type Period, type PeriodRule } from '@/shared/lib'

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
            <input
                type="date"
                aria-label={`${label} 시작`}
                value={period.from}
                min={fromMin}
                max={period.to}
                onChange={(e) => change(e.target.value || defaultFrom(period.to, rule), period.to)}
                className={DATE_INPUT}
            />
            <span aria-hidden className="text-body text-text-secondary">
                ~
            </span>
            <input
                type="date"
                aria-label={`${label} 끝`}
                value={period.to}
                min={period.from}
                max={toMax}
                onChange={(e) => change(period.from, e.target.value || today)}
                className={DATE_INPUT}
            />
        </div>
    )
}

// 다른 입력칸과 같은 테두리, 높이
const DATE_INPUT =
    'h-10 w-32 rounded-md border border-border-input bg-white px-3 text-body text-text focus-visible:border-primary focus-visible:outline-none'

const minDate = (a: string, b: string) => (a < b ? a : b)
