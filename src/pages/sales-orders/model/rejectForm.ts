// SO-02 거절 사유 양식 — 칸 이름 = API 요청 필드 이름(reasonCode, memo)이라 서버 400 details 키를 그대로 칸에 붙임.
// 화면 검증은 빨리 알려 주기 위한 것이고 최종 판단은 서버(FR-SO-07). 문구는 명세에 없어 웹이 정함(12/9 SO-02 설계 결정 4)
import { z } from 'zod'
import { SALES_ORDER_REJECT_REASONS, type RejectSalesOrderBody, type SalesOrderRejectReason } from '@/shared/api'

export const REJECT_MEMO_MAX = 500 // FR-SO-07 메모 최대 500자

// 사유를 아직 안 고른 상태는 빈 문자열 — 부족 품목이 없으면 미리 고르지 않음(고르지 않고 거절하는 실수를 막으려고)
export type RejectForm = {
    reasonCode: SalesOrderRejectReason | ''
    memo: string
}

// 부족 품목이 있으면 '재고 부족'을 먼저 골라 둠(Figma SO-02 거절 사유 모달 help-reason, 화면 명세 SO-02 '거절한다면 사유 재고 부족')
export const rejectFormDefaults = (hasShortage: boolean): RejectForm => ({ reasonCode: hasShortage ? 'OUT_OF_STOCK' : '', memo: '' })

// 사유 칸의 값 모양을 양식 타입(RejectForm)과 똑같이 — 코드 4개 또는 빈 문자열. 빈 문자열은 통과시키지 않음
export const rejectFormSchema = z
    .object({
        reasonCode: z.union([z.enum(SALES_ORDER_REJECT_REASONS), z.literal('')]).refine((value) => value !== '', '거절 사유를 선택해 주세요.'),
        memo: z.string().max(REJECT_MEMO_MAX, `${REJECT_MEMO_MAX}자 이하로 입력해 주세요.`),
    })
    .superRefine((values, ctx) => {
        // 기타는 메모 필수(FR-SO-07). 공백뿐이면 빈 메모로 봄(보낼 때도 null)
        if (values.reasonCode === 'OTHER' && values.memo.trim() === '') {
            ctx.addIssue({ code: 'custom', path: ['memo'], message: "사유가 '기타'이면 메모를 입력해 주세요." })
        }
    })

// 보낼 본문 — 검증을 통과한 값만 들어옴. 비우거나 공백뿐인 메모는 null(SO-05 메모와 같은 기준)
export const toRejectBody = (values: RejectForm): RejectSalesOrderBody => ({
    reasonCode: values.reasonCode as SalesOrderRejectReason,
    memo: values.memo.trim() === '' ? null : values.memo,
})
