// 입고 모달 양식: 칸은 입고일 하나. 수량은 주문 수량 전부라 본문을 만들 때 주문 줄에서 채움
// TODO: 서버 확정 전 가정(receivedDate 필드 이름). 칸 이름이 같아 400 details 키를 그대로 붙임
import { z } from 'zod'
import type { PurchaseOrderLine, ReceivePurchaseOrderBody } from '@/shared/api'
import { seoulToday } from '@/shared/lib'

export type ReceiveForm = {
    receivedDate: string // yyyy-MM-dd(업무일)
}

// 처음 값: 결과를 모른 입고가 있으면 그 날짜(같은 입고일로만), 없으면 서울 기준 오늘
export const receiveFormDefaults = (fixedDate: string | null): ReceiveForm => ({ receivedDate: fixedDate ?? seoulToday() })

// 화면 검증은 빨리 알려 주려는 것이고 최종 판단은 서버. yyyy-MM-dd는 글자 순서가 날짜 순서라 문자열로 비교
export const receiveFormSchema = z.object({
    receivedDate: z
        .string()
        .min(1, '입고일을 선택해 주세요.')
        .refine((value) => value <= seoulToday(), '오늘 또는 지난 날짜만 고를 수 있습니다.'),
}) satisfies z.ZodType<ReceiveForm>

// 모든 줄을 상세 순서대로, 입고 수량 = 주문 수량. 화면이 본 수량을 보내서 그사이 주문이 바뀌었으면 서버가 거절
export const toReceiveBody = (values: ReceiveForm, lines: readonly PurchaseOrderLine[]): ReceivePurchaseOrderBody => ({
    receivedDate: values.receivedDate,
    lines: lines.map((line) => ({ lineNo: line.lineNo, receivedQuantity: line.orderedQuantity })),
})
