// SO-05 발주 요청 양식. 줄에는 고른 부품 전체를 두고 보낼 때 { sku, quantity }만 꺼냄
import { z } from 'zod'
import type { PickedItem } from '@/features/item-picker'
import type { CreateSalesOrderBody, SalesOrderUrgency } from '@/shared/api'
import { INT_MAX, addDays, formatNumber, seoulToday, type PricedLine } from '@/shared/lib'

export const MAX_LINES = 100 // 한 주문 최대 100줄
export const MEMO_MAX = 500 // 메모 최대 500자
export const DESIRED_DATE_MAX_DAYS = 60 // 도착 희망일은 서울 기준 오늘부터 60일 뒤까지

export const URGENCY_OPTIONS: readonly { value: SalesOrderUrgency; label: string }[] = [
    { value: 'NORMAL', label: '일반' },
    { value: 'URGENT', label: '긴급' },
]

// 수량은 칸 글자 그대로 둠(빈칸과 0을 나누려고). 숫자로는 제출 때 바꿈
export type RequestLine = { item: PickedItem | null; quantity: string }

export type RequestForm = {
    desiredArrivalDate: string // yyyy-MM-dd, 처음엔 빈칸
    urgency: SalesOrderUrgency // 기본 일반
    memo: string
    lines: RequestLine[]
}

// 같은 객체를 여러 줄이 나눠 쓰지 않게 함수로 만듦
export const emptyLine = (): RequestLine => ({ item: null, quantity: '' })
export const requestFormDefaults = (): RequestForm => ({ desiredArrivalDate: '', urgency: 'NORMAL', memo: '', lines: [emptyLine()] })

// 단위별 요청 수량 합계. 부품을 고르고 수량이 1 이상인 줄만, 처음 나온 단위 순서
export function totalsByUnit(lines: readonly RequestLine[]): [unit: string, total: number][] {
    const totals = new Map<string, number>()
    for (const { item, quantity } of lines) {
        const n = Number(quantity)
        if (item && n > 0) totals.set(item.unit, (totals.get(item.unit) ?? 0) + n)
    }
    return [...totals]
}

// 금액 계산용. 부품을 고르고 수량이 1 이상인 줄만, 단가는 고른 순간의 값
export const toPricedLine = ({ item, quantity }: RequestLine): PricedLine =>
    item !== null && Number(quantity) > 0 ? { unitPrice: item.unitPrice, quantity: Number(quantity) } : null

// 고른 줄이 없거나 합이 너무 커서 정확히 못 세면 빈 표시(이때는 상한 검사로 제출도 막힘)
export const formatTotals = (totals: readonly [string, number][]) =>
    totals.length ? totals.map(([unit, total]) => `${unit} ${Number.isSafeInteger(total) ? formatNumber(total) : '—'}`).join(' · ') : '—'

export const LINES_REQUIRED = '품목을 1개 이상 담아 주세요.'
const QUANTITY_INVALID = '요청 수량을 1 이상 입력해 주세요.' // 칸 아래에는 안 보이고(빨간 테두리만) 화면 읽기 프로그램만 읽음
const QUANTITY_TOO_LARGE = `요청 수량은 ${INT_MAX.toLocaleString('ko-KR')} 이하로 입력해 주세요.` // 서버 Integer 상한

// 부품을 고른 줄만 보냄(수량만 친 줄도 부품이 없으면 뺌)
const isPicked = (line: RequestLine): line is RequestLine & { item: PickedItem } => line.item !== null
const isQuantity = (value: string) => /^\d+$/.test(value) && Number(value) > 0 // 숫자만 받는 칸이라 숫자 글자만 옴
const isTooLarge = (value: string) => Number(value) > INT_MAX // 아주 긴 숫자는 Infinity라 역시 초과

export const requestFormSchema = z.object({
    // '오늘'은 검사하는 순간의 서울 날짜(자정을 넘겨 열어 둔 화면 대비)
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
            // 고른 줄이 없으면 제출 막음. 줄 묶음 오류라 RHF에서는 errors.lines.root
            if (!lines.some(isPicked)) ctx.addIssue({ code: 'custom', message: LINES_REQUIRED })
            lines.forEach((line, i) => {
                if (!isPicked(line)) return
                if (!isQuantity(line.quantity)) ctx.addIssue({ code: 'custom', message: QUANTITY_INVALID, path: [i, 'quantity'] })
                else if (isTooLarge(line.quantity)) ctx.addIssue({ code: 'custom', message: QUANTITY_TOO_LARGE, path: [i, 'quantity'] })
            })
        }),
}) satisfies z.ZodType<RequestForm>

// 수량 칸은 빨간 테두리만이라 상한을 넘은 이유가 안 보여서 이 경우만 토스트로 'N번째 줄'을 알림
export function tooLargeQuantityMessage(lines: readonly RequestLine[]): string | null {
    const index = lines.findIndex((line) => isPicked(line) && isQuantity(line.quantity) && isTooLarge(line.quantity))
    return index < 0 ? null : `${index + 1}번째 줄: ${QUANTITY_TOO_LARGE}`
}

// 빈 줄을 빼고 보내서 서버 오류의 줄 번호가 화면 줄과 다름. 그래서 화면 줄 번호 표도 같이 돌려줌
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

// 400 details 키를 칸 이름으로. 줄 번호는 화면 줄로 되돌리고 sku 오류는 부품 칸에, 모르는 키는 null
// TODO: 서버 확정 전 가정(줄 키 모양 lines[2].quantity)
export type RequestFieldName = 'desiredArrivalDate' | 'memo' | 'lines' | `lines.${number}.item` | `lines.${number}.quantity`

export function toFieldName(key: string, formIndexes: readonly number[]): RequestFieldName | null {
    if (key === 'desiredArrivalDate' || key === 'memo' || key === 'lines') return key
    const match = /^lines\[(\d+)\]\.(sku|quantity)$/.exec(key)
    const index = match ? formIndexes[Number(match[1])] : undefined
    if (!match || index === undefined) return null
    return match[2] === 'sku' ? `lines.${index}.item` : `lines.${index}.quantity`
}
