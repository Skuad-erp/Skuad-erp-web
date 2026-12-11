// 목록 기간 칸 둘(Figma date-from, date-to 126 × 40). 발주 목록(SO-01, SO-04 '요청일')과 구매 목록(PO-01 '등록일')이 같이 씀(#79).
// 고른 날짜와 다른 칸에 보이는 날짜를 함께 씀(하나만 쓰면 빠진 쪽을 서버가 다시 채워 보던 날짜가 움직임).
// 기본과 같은 쪽은 주소에서 뺌: 종료일 = 오늘이면 '오늘까지'(날마다 따라감), 시작일 = 기본 시작일이면 기본.
// 칸의 min, max로 거꾸로, 최대 일수 초과는 고를 수 없음(오류 문구 없음 — 12/9 설계). 직접 친 값이 범위 밖이면 반영하지 않음.
// 칸을 비우면 그쪽 기본값. 종료일 최대 = 오늘(요청일, 등록일은 미래가 없음)
import { addDays, defaultFrom, seoulToday, type Period, type PeriodRule } from '@/shared/lib'

type PeriodFilterProps = {
    label: string // 기간의 기준 날짜 이름 — '요청일', '등록일'. 칸 이름(화면 읽기 프로그램)에 씀
    rule: PeriodRule
    period: Period // periodOf — 칸에 보일 날짜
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

// 날짜 칸 — 다른 입력칸과 같은 테두리, 높이
const DATE_INPUT =
    'h-10 w-32 rounded-md border border-border-input bg-white px-3 text-body text-text focus-visible:border-primary focus-visible:outline-none'

const minDate = (a: string, b: string) => (a < b ? a : b)
