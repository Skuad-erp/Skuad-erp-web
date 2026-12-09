// SO-05 발주 요청 양식 값 — 칸 이름 = API 요청 필드 이름(desiredArrivalDate · urgency · memo · lines[].quantity)이라
// 서버 400 details 키를 그대로 칸에 붙일 수 있음(제출은 #44). 줄에는 고른 부품 전체(이름 · 단위는 화면 표시용)를 두고,
// 보낼 때 { sku, quantity }만 꺼냄
import type { PickedItem } from '@/features/item-picker'
import type { SalesOrderUrgency } from '@/shared/api'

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
