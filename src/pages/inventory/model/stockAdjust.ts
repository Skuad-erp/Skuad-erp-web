// IV-02 재고 조정 양식. 설계 docs/designs/iv-02-adjust.md 2장.
// 칸 이름 = API 요청 필드 이름(서버 400 details 키를 그대로 칸에 붙임). 부품만 칸 값이 { sku, name, unit }이라 details.sku를 item 칸에 붙임.
// 화면 검사는 빨리 알려 주기 위한 것이고 최종 판단은 서버(FR-AD-01). 문구는 명세에 없어 웹이 정함
import { z } from 'zod'
import {
    ADJUST_MAX_QUANTITY,
    ADJUST_MEMO_MAX,
    ADJUST_REASONS,
    ADJUST_TYPES,
    type AdjustReason,
    type AdjustType,
    type StockAdjustmentBody,
} from '@/shared/api'

export const ADJUST_TYPE_LABEL: Record<AdjustType, string> = { INCREASE: '증가', DECREASE: '감소', STOCKTAKE: '실사 보정' }
// 명세 그대로(FR-AD-01). IV-03 사유 이름과 같은 말이지만 pages끼리 import할 수 없어 따로 둠
export const ADJUST_REASON_LABEL: Record<AdjustReason, string> = {
    MISSING_INBOUND: '입고 누락',
    DAMAGED: '파손',
    STOCKTAKE: '실사 보정',
    RETURNED: '반품',
    OTHER: '기타',
}

// 고른 부품 — 부품 검색 상자가 그리는 것(SKU, 부품명)과 수량 옆 단위. IV-01 패널에서 미리 채울 때도 이 모양(패널 상세에 단가가 없음)
export type AdjustItem = { sku: string; name: string; unit: string }

// 아직 고르지 않은 값은 null이나 빈 문자열. 수량은 입력 글자 그대로(빈칸과 0을 나누려고) 두고 검사와 보낼 때 숫자로 바꿈
export type StockAdjustForm = {
    item: AdjustItem | null
    warehouseCode: string
    adjustType: AdjustType | ''
    quantity: string
    reason: AdjustReason | ''
    memo: string
}

export const stockAdjustDefaults = (item: AdjustItem | null): StockAdjustForm => ({
    item,
    warehouseCode: '',
    adjustType: '',
    quantity: '',
    reason: '',
    memo: '',
})

// 서버 details 키 → 칸 이름. version은 칸이 없어 모달 위쪽 문구로
export const ADJUST_FIELD_OF_DETAIL = {
    sku: 'item',
    warehouseCode: 'warehouseCode',
    adjustType: 'adjustType',
    quantity: 'quantity',
    reason: 'reason',
    memo: 'memo',
} as const satisfies Partial<Record<keyof StockAdjustmentBody, keyof StockAdjustForm>>

// 0 이상 정수 글자만 숫자로(소수, 음수, 쉼표, 지수 표기는 null). 앞뒤 공백은 무시
export function parseQuantity(text: string): number | null {
    const trimmed = text.trim()
    return /^\d+$/.test(trimmed) ? Number(trimmed) : null
}

// 증가, 감소는 1부터, 실사 보정은 0부터(= 센 수량). 유형을 고르기 전에는 0부터로만 봄(유형 칸 문구가 따로 나옴)
const minQuantityOf = (type: AdjustType | '') => (type === 'INCREASE' || type === 'DECREASE' ? 1 : 0)

export const stockAdjustSchema = z
    .object({
        item: z.custom<AdjustItem | null>().refine((value) => value !== null, '부품을 선택해 주세요.'),
        warehouseCode: z.string().refine((value) => value !== '', '창고를 선택해 주세요.'),
        adjustType: z.union([z.enum(ADJUST_TYPES), z.literal('')]).refine((value) => value !== '', '조정 유형을 선택해 주세요.'),
        quantity: z.string(),
        reason: z.union([z.enum(ADJUST_REASONS), z.literal('')]).refine((value) => value !== '', '사유를 선택해 주세요.'),
        memo: z.string().max(ADJUST_MEMO_MAX, `${ADJUST_MEMO_MAX}자 이하로 입력해 주세요.`),
    })
    .superRefine((values, ctx) => {
        const min = minQuantityOf(values.adjustType)
        const quantity = parseQuantity(values.quantity)
        if (values.quantity.trim() === '') {
            ctx.addIssue({ code: 'custom', path: ['quantity'], message: '수량을 입력해 주세요.' })
        } else if (quantity === null || quantity < min || quantity > ADJUST_MAX_QUANTITY) {
            ctx.addIssue({
                code: 'custom',
                path: ['quantity'],
                message: `${min} 이상 ${ADJUST_MAX_QUANTITY.toLocaleString('ko-KR')} 이하의 정수로 입력해 주세요.`,
            })
        }
        // 기타는 메모 필수(FR-AD-01). 공백뿐이면 빈 메모로 봄(보낼 때도 null)
        if (values.reason === 'OTHER' && values.memo.trim() === '') {
            ctx.addIssue({ code: 'custom', path: ['memo'], message: "사유가 '기타'이면 메모를 입력해 주세요." })
        }
    })

// 조정 뒤 현재고(FR-AD-02): 증가 = 현재고 + 수량, 감소 = 현재고 - 수량, 실사 보정 = 센 수량. 음수가 나올 수 있음(화면이 저장을 막음)
export function adjustedQuantity(current: number, type: AdjustType, quantity: number) {
    if (type === 'INCREASE') return current + quantity
    if (type === 'DECREASE') return current - quantity
    return quantity
}

// 보낼 본문 — 검사를 통과한 값만 들어옴. version은 저장을 누른 순간 화면에 보이던 단건 재고의 version(재고 행이 없으면 null)
export const toAdjustBody = (values: StockAdjustForm, version: number | null): StockAdjustmentBody => ({
    sku: values.item!.sku,
    warehouseCode: values.warehouseCode,
    adjustType: values.adjustType as AdjustType,
    quantity: parseQuantity(values.quantity)!,
    reason: values.reason as AdjustReason,
    memo: values.memo.trim() === '' ? null : values.memo,
    version,
})

// 결과를 모르는 조정의 기록(재고별, 결정 B1과 PR #99 리뷰). 모달은 열 때마다 새로 만들어 입력을 버리지만, 이 기록은 페이지가 들고 있어
// 닫았다 열어도 남음 — 남지 않으면 다시 열어 같은 조정을 지금 version으로 보내 두 번 반영될 수 있어서. 페이지를 떠나면 사라짐(그 뒤는 서버 몫)
export type AdjustOutcome = {
    version: number | null // 그때 보낸 version. 같은 재고를 다시 저장하면 화면 숫자의 version 대신 이걸 보냄(이미 반영됐으면 서버가 409)
    serverMessage: string | null // 503이면 서버 문구(반영 안 됨 문구 앞에 붙임)
    confirmed: boolean // 재고가 그대로임을 확인함(반영 안 됨). false면 그 재고의 저장을 잠금
}
export type AdjustOutcomes = Record<string, AdjustOutcome> // 키: outcomeKey
export const outcomeKey = (warehouseCode: string, sku: string) => `${warehouseCode}/${sku}`
