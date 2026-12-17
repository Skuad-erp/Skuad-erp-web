// SO-05 발주 요청 양식 값 — 칸 이름 = API 요청 필드 이름(desiredArrivalDate · urgency · memo · lines[].quantity)이라
// 서버 400 details 키를 칸에 붙일 수 있음. 줄에는 고른 부품 전체(이름 · 단위는 화면 표시용)를 두고, 보낼 때 { sku, quantity }만 꺼냄
import { z } from 'zod'
import type { PickedItem } from '@/features/item-picker'
import type { CreateSalesOrderBody, SalesOrderUrgency } from '@/shared/api'
import { INT_MAX, addDays, formatNumber, seoulToday, type PricedLine } from '@/shared/lib'

export const MAX_LINES = 100 // 한 주문 1~100줄(FR-SO-02)
export const MEMO_MAX = 500 // 메모 최대 500자(FR-SO-02)
export const DESIRED_DATE_MAX_DAYS = 60 // 도착 희망일 = 서울 기준 오늘 ~ 60일 뒤(FR-SO-02)

export const URGENCY_OPTIONS: readonly { value: SalesOrderUrgency; label: string }[] = [
    { value: 'NORMAL', label: '일반' },
    { value: 'URGENT', label: '긴급' },
]

// 수량은 칸에 친 글자 그대로(숫자만 남김) — 빈칸을 0과 구분해야 해서 숫자로 바꾸는 건 제출 때(#44)
export type RequestLine = { item: PickedItem | null; quantity: string }

export type RequestForm = {
    desiredArrivalDate: string // yyyy-MM-dd, 처음엔 빈칸(⑥)
    urgency: SalesOrderUrgency // 기본 일반(AC-15)
    memo: string
    lines: RequestLine[]
}

// 줄 · 처음 값은 함수로 — 같은 객체를 여러 줄이 나눠 쓰지 않게
export const emptyLine = (): RequestLine => ({ item: null, quantity: '' })
export const requestFormDefaults = (): RequestForm => ({ desiredArrivalDate: '', urgency: 'NORMAL', memo: '', lines: [emptyLine()] })

// 단위별 요청 수량 합계(교차 결정 21 '수량 총계는 단위별로') — 부품을 고르고 수량이 1 이상인 줄만, 처음 나온 단위 순서
export function totalsByUnit(lines: readonly RequestLine[]): [unit: string, total: number][] {
    const totals = new Map<string, number>()
    for (const { item, quantity } of lines) {
        const n = Number(quantity)
        if (item && n > 0) totals.set(item.unit, (totals.get(item.unit) ?? 0) + n)
    }
    return [...totals]
}

// 줄 금액과 예상 금액(#64)에 넣을 꼴: 부품을 고르고 수량이 1 이상인 줄만(단위별 합계와 같은 기준), 단가는 고른 순간의 값.
// 계산은 PO-02와 같이 쓰려고 shared/lib로 옮김(이슈 #85)
export const toPricedLine = ({ item, quantity }: RequestLine): PricedLine =>
    item !== null && Number(quantity) > 0 ? { unitPrice: item.unitPrice, quantity: Number(quantity) } : null

// 합계 글자(단위별 합을 화면 구분자로 이음, 예: EA 32와 SET 10), 고른 줄이 없으면 '—'(합계 상자와 확인 모달). 수량 칸에 길이 제한이 없어(#118) 합이 정확히 셀 수
// 없는 수(아주 큰 수, Infinity)면 그 단위는 '—'(예상 금액과 같은 기준, 이때는 상한 검사로 제출도 막힘)
export const formatTotals = (totals: readonly [string, number][]) =>
    totals.length ? totals.map(([unit, total]) => `${unit} ${Number.isSafeInteger(total) ? formatNumber(total) : '—'}`).join(' · ') : '—'

// ── 화면 검증(#44) — 빨리 알려 주기 위한 것이고 최종 판단은 서버(FR-SO-02). 문구는 명세에 없어 정함(handoff SO-05 ⑤) ──

export const LINES_REQUIRED = '품목을 1개 이상 담아 주세요.'
const QUANTITY_INVALID = '요청 수량을 1 이상 입력해 주세요.' // 칸 아래에는 안 보이고(빨간 테두리만) 화면 읽기 프로그램만 읽음
const QUANTITY_TOO_LARGE = `요청 수량은 ${INT_MAX.toLocaleString('ko-KR')} 이하로 입력해 주세요.` // 서버 Integer 상한(#118)

// 부품을 고른 줄만 보냄 — 부품을 안 고른 빈 줄은 빼고(③). 수량만 친 줄도 부품이 없으면 뺌
const isPicked = (line: RequestLine): line is RequestLine & { item: PickedItem } => line.item !== null
const isQuantity = (value: string) => /^\d+$/.test(value) && Number(value) > 0 // 숫자만 받는 칸이라 숫자 글자만 옴
const isTooLarge = (value: string) => Number(value) > INT_MAX // 아주 긴 숫자는 Infinity라 역시 초과

export const requestFormSchema = z.object({
    // '오늘'은 검사하는 순간의 서울 날짜 — 자정을 넘겨 열어 둔 화면도 그때 기준으로 봄
    desiredArrivalDate: z
        .string()
        .min(1, '도착 희망일을 선택해 주세요.')
        .refine((v) => v >= seoulToday() && v <= addDays(seoulToday(), DESIRED_DATE_MAX_DAYS), `오늘부터 ${DESIRED_DATE_MAX_DAYS}일 뒤까지 고를 수 있습니다.`),
    urgency: z.enum(['NORMAL', 'URGENT']),
    memo: z.string().max(MEMO_MAX),
    lines: z
        .array(
            z.object({
                item: z.object({ sku: z.string(), name: z.string(), unit: z.string(), unitPrice: z.number() }).nullable(),
                quantity: z.string(),
            }),
        )
        .superRefine((lines, ctx) => {
            // 고른 줄 0개 — 제출 차단(화면 명세 SO-05 '라인 0개'). 줄 묶음의 오류라 RHF에서는 errors.lines.root
            if (!lines.some(isPicked)) ctx.addIssue({ code: 'custom', message: LINES_REQUIRED })
            lines.forEach((line, i) => {
                if (!isPicked(line)) return
                if (!isQuantity(line.quantity)) ctx.addIssue({ code: 'custom', message: QUANTITY_INVALID, path: [i, 'quantity'] })
                else if (isTooLarge(line.quantity)) ctx.addIssue({ code: 'custom', message: QUANTITY_TOO_LARGE, path: [i, 'quantity'] })
            })
        }),
}) satisfies z.ZodType<RequestForm>

// 화면 검증 실패 때 상한을 넘은 첫 줄의 토스트 문구(없으면 null). 수량 칸은 빨간 테두리만이라(⑤) 비었거나 0인 칸과 달리 넘친 이유가
// 보이지 않아 이 경우만 서버 줄 오류처럼 'N번째 줄'로 알림(#118)
export function tooLargeQuantityMessage(lines: readonly RequestLine[]): string | null {
    const index = lines.findIndex((line) => isPicked(line) && isQuantity(line.quantity) && isTooLarge(line.quantity))
    return index < 0 ? null : `${index + 1}번째 줄: ${QUANTITY_TOO_LARGE}`
}

// 보낼 본문 + '보낸 줄 번호 → 화면 줄 번호' 표 — 빈 줄을 빼고 보내서 서버 오류의 줄 번호(lines[2])가 화면 줄과 다름
export function toRequestBody(values: RequestForm): { body: CreateSalesOrderBody; formIndexes: number[] } {
    const formIndexes: number[] = []
    const lines: CreateSalesOrderBody['lines'] = []
    values.lines.forEach((line, i) => {
        if (!isPicked(line)) return
        formIndexes.push(i)
        lines.push({ sku: line.item.sku, quantity: Number(line.quantity) })
    })
    return {
        body: {
            desiredArrivalDate: values.desiredArrivalDate,
            urgency: values.urgency,
            memo: values.memo.trim() === '' ? null : values.memo, // 비우거나 공백뿐이면 메모 없음
            lines,
        },
        formIndexes,
    }
}

// 서버 400 details 키 → 화면 칸 이름. 줄 키(`lines[2].quantity`)는 보낸 줄 번호라 화면 줄로 되돌리고, 부품 오류(sku)는 부품 칸(item)에.
// 상세 명세 대기 — 가정: 줄 키 모양(handoff 7장 신다솔 ③). 모르는 키는 null(붙일 칸이 없음 → 화면이 토스트)
export type RequestFieldName = 'desiredArrivalDate' | 'memo' | 'lines' | `lines.${number}.item` | `lines.${number}.quantity`

export function toFieldName(key: string, formIndexes: readonly number[]): RequestFieldName | null {
    if (key === 'desiredArrivalDate' || key === 'memo' || key === 'lines') return key
    const match = /^lines\[(\d+)\]\.(sku|quantity)$/.exec(key)
    const index = match ? formIndexes[Number(match[1])] : undefined
    if (!match || index === undefined) return null
    return match[2] === 'sku' ? `lines.${index}.item` : `lines.${index}.quantity`
}
