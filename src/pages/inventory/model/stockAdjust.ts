// IV-02 재고 조정 양식. 칸 이름은 요청 필드 이름과 같게 둠(부품 칸만 item이라 details.sku를 거기 붙임)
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

export const ADJUST_TYPE_LABEL: Record<AdjustType, string> = { INCREASE: '증가', DECREASE: '감소', STOCKTAKE: '실재고 보정' }
// 재고 이력의 사유 이름과 같지만 pages끼리 import할 수 없어 따로 둠
export const ADJUST_REASON_LABEL: Record<AdjustReason, string> = {
    MISSING_INBOUND: '입고 누락',
    DAMAGED: '파손',
    STOCKTAKE: '실재고 보정',
    RETURNED: '반품',
    OTHER: '기타',
}

// 고른 부품: 검색 상자에 보일 SKU, 부품명과 수량 옆 단위
export type AdjustItem = { sku: string; name: string; unit: string }

// 수량은 빈칸과 0을 나누려고 글자로 두고 검사와 보낼 때 숫자로 바꿈
export type StockAdjustForm = {
    item: AdjustItem | null
    warehouseCode: string
    adjustType: AdjustType | ''
    quantity: string
    reason: AdjustReason | ''
    memo: string
}

export const stockAdjustDefaults = (item: AdjustItem | null, warehouseCode: string | null): StockAdjustForm => ({
    item,
    warehouseCode: warehouseCode ?? '',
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

// 증가, 감소는 1부터, 실재고 보정은 0부터. 유형을 고르기 전에는 0부터로 봄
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
        // 기타는 메모 필수. 공백뿐이면 빈 메모로 봄
        if (values.reason === 'OTHER' && values.memo.trim() === '') {
            ctx.addIssue({ code: 'custom', path: ['memo'], message: "사유가 '기타'이면 메모를 입력해 주세요." })
        }
    })

// 조정 뒤 현재고. 음수가 나올 수 있음(저장은 화면이 막음)
export function adjustedQuantity(current: number, type: AdjustType, quantity: number) {
    if (type === 'INCREASE') return current + quantity
    if (type === 'DECREASE') return current - quantity
    return quantity
}

// 검사를 통과한 값만 들어옴. version은 저장 순간 화면에 보이던 재고의 것(재고 행이 없으면 null)
export const toAdjustBody = (values: StockAdjustForm, version: number | null): StockAdjustmentBody => ({
    sku: values.item!.sku,
    warehouseCode: values.warehouseCode,
    adjustType: values.adjustType as AdjustType,
    quantity: parseQuantity(values.quantity)!,
    reason: values.reason as AdjustReason,
    memo: values.memo.trim() === '' ? null : values.memo,
    version,
})

// 결과를 모르는 조정의 기록(재고별). 모달을 닫았다 열어도 남아야 같은 조정이 새 version으로 두 번 반영되지 않음
export type AdjustOutcome = {
    version: number | null // 그때 보낸 version. 다시 저장할 때도 이걸 보냄(이미 반영됐으면 409)
    serverMessage: string | null // 503이면 서버 문구(반영 안 됨 문구 앞에 붙임)
    confirmed: boolean // 재고가 그대로임을 확인함(반영 안 됨). false면 그 재고의 저장을 잠금
}
export type AdjustOutcomes = Record<string, AdjustOutcome> // 키: outcomeKey
export const outcomeKey = (warehouseCode: string, sku: string) => `${warehouseCode}/${sku}`
