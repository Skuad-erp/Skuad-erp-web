// SO-02 거절 사유 양식. 칸 이름이 API 필드 이름과 같아 400 details 키를 그대로 붙임
import { z } from 'zod'
import { SALES_ORDER_REJECT_REASONS, type RejectSalesOrderBody, type SalesOrderRejectReason } from '@/shared/api'

export const REJECT_MEMO_MAX = 500 // 메모 최대 500자

// 빈 문자열은 아직 안 고른 상태
export type RejectForm = {
    reasonCode: SalesOrderRejectReason | ''
    memo: string
}

// 부족 품목이 있으면 '재고 부족'을 먼저 골라 두고, 없으면 미리 고르지 않음
export const rejectFormDefaults = (hasShortage: boolean): RejectForm => ({ reasonCode: hasShortage ? 'OUT_OF_STOCK' : '', memo: '' })

// 값 모양은 RejectForm과 같게 두고 빈 문자열만 막음
export const rejectFormSchema = z
    .object({
        reasonCode: z.union([z.enum(SALES_ORDER_REJECT_REASONS), z.literal('')]).refine((value) => value !== '', '거절 사유를 선택해 주세요.'),
        memo: z.string().max(REJECT_MEMO_MAX, `${REJECT_MEMO_MAX}자 이하로 입력해 주세요.`),
    })
    .superRefine((values, ctx) => {
        // 기타는 메모 필수. 공백뿐이면 빈 메모로 봄
        if (values.reasonCode === 'OTHER' && values.memo.trim() === '') {
            ctx.addIssue({ code: 'custom', path: ['memo'], message: "사유가 '기타'이면 메모를 입력해 주세요." })
        }
    })

// 비우거나 공백뿐인 메모는 null로 보냄
export const toRejectBody = (values: RejectForm): RejectSalesOrderBody => ({
    reasonCode: values.reasonCode as SalesOrderRejectReason,
    memo: values.memo.trim() === '' ? null : values.memo,
})
