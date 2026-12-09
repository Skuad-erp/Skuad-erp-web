// 발주 목록 SO-01(본사) · SO-04(지점)가 같이 쓰는 조각 — 기간 칸 · 요청번호 링크 · 총 수량 · 상태 칸.
// 열 너비 · 순서는 화면마다 달라(Figma 18:1125 · 18:309) 열 정의는 각 화면에 두고, 칸 안 모양만 여기서 맞춤
import { Link } from 'react-router'
import { SALES_ORDER_MAX_DAYS, type SalesOrderRow } from '@/shared/api'
import { addDays, formatNumber, seoulToday } from '@/shared/lib'
import { StatusDot } from '@/shared/ui'
import { defaultFrom, SALES_ORDER_STATUS_LABEL, SALES_ORDER_STATUS_TONE, type Period } from '../model/salesOrderList'

type RequestPeriodFilterProps = {
    period: Period // periodOf — 칸에 보일 날짜
    onChange: (values: { requestedFrom: string | undefined; requestedTo: string | undefined }) => void // list.setFilters
}

// 요청일 기간 칸 둘(Figma date-from · date-to 126 × 40).
// 고른 날짜와 다른 칸에 보이는 날짜를 함께 씀(하나만 쓰면 빠진 쪽을 서버가 다시 채워 보던 날짜가 움직임).
// 기본과 같은 쪽은 주소에서 뺌: 종료일 = 오늘이면 '오늘까지'(날마다 따라감), 시작일 = 종료일 − 89면 기본.
// 칸의 min · max로 거꾸로 · 365일 초과는 고를 수 없음(오류 문구 없음 — 12/9 설계). 직접 친 값이 범위 밖이면 반영하지 않음.
// 칸을 비우면 그쪽 기본값. 종료일 최대 = 오늘(요청일은 미래가 없음)
export function RequestPeriodFilter({ period, onChange }: RequestPeriodFilterProps) {
    const today = seoulToday()
    const fromMin = addDays(period.to, -(SALES_ORDER_MAX_DAYS - 1))
    const toMax = minDate(addDays(period.from, SALES_ORDER_MAX_DAYS - 1), today)
    const change = (from: string, to: string) => {
        if (from < fromMin || from > period.to || to < period.from || to > toMax) return
        onChange({ requestedFrom: from === defaultFrom(to) ? undefined : from, requestedTo: to === today ? undefined : to })
    }

    return (
        <div role="group" aria-label="요청일 기간" className="flex shrink-0 items-center gap-1.5">
            <input
                type="date"
                aria-label="요청일 시작"
                value={period.from}
                min={fromMin}
                max={period.to}
                onChange={(e) => change(e.target.value || defaultFrom(period.to), period.to)}
                className={DATE_INPUT}
            />
            <span aria-hidden className="text-body text-text-secondary">
                ~
            </span>
            <input
                type="date"
                aria-label="요청일 끝"
                value={period.to}
                min={period.from}
                max={toMax}
                onChange={(e) => change(period.from, e.target.value || today)}
                className={DATE_INPUT}
            />
        </div>
    )
}

// 날짜 칸 — 다른 입력칸과 같은 테두리 · 높이
const DATE_INPUT =
    'h-10 w-32 rounded-md border border-border-input bg-white px-3 text-body text-text focus-visible:border-primary focus-visible:outline-none'

const minDate = (a: string, b: string) => (a < b ? a : b)

// 요청번호 — 상세로 가는 링크(+ 행 메뉴 '상세'). 줄 클릭은 안 씀(IV-01은 줄 클릭 = 패널에서 고르기라 기준이 갈려서, 12/9 설계)
export function SoNumberLink({ row }: { row: SalesOrderRow }) {
    return (
        <Link to={`/sales-orders/${row.soNumber}`} className="hover:underline">
            {row.soNumber}
        </Link>
    )
}

// 총 수량 — 단위가 하나면 "30 EA"(단위 12px 보조색), 섞이면 "—"(공통 규칙 '총 수량 표기')
export function TotalQuantityCell({ row }: { row: SalesOrderRow }) {
    if (row.totalQuantity === null) return <span className="text-text-hint">—</span>
    return (
        <>
            {formatNumber(row.totalQuantity)} <span className="text-label text-text-secondary">{row.unit}</span>
        </>
    )
}

export function OrderStatusCell({ row }: { row: SalesOrderRow }) {
    return <StatusDot tone={SALES_ORDER_STATUS_TONE[row.status]}>{SALES_ORDER_STATUS_LABEL[row.status]}</StatusDot>
}
