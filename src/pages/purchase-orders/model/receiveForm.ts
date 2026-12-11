// 입고 모달 양식: 칸은 입고일 하나(명세 PO-03 입고 모달). 칸 이름 = API 요청 필드 이름(receivedDate, 가정)이라 서버 400 details 키를
// 그대로 칸에 붙임. 수량은 주문 수량 전부라 입력 칸이 없고, 본문을 만들 때 주문 줄에서 채움(D-02, AC-14)
import { z } from 'zod'
import type { PurchaseOrderLine, ReceivePurchaseOrderBody } from '@/shared/api'
import { seoulToday } from '@/shared/lib'

export type ReceiveForm = {
    receivedDate: string // yyyy-MM-dd(업무일)
}

// 처음 값: 결과를 모른 입고가 있으면 그 날짜(같은 입고일로만), 없으면 오늘(서울, 설계 3-3)
export const receiveFormDefaults = (fixedDate: string | null): ReceiveForm => ({ receivedDate: fixedDate ?? seoulToday() })

// 화면 검증: 빨리 알려 주려는 것이고 최종 판단은 서버. 아래 한계는 명세에 없어 두지 않음(설계 7장 ④).
// '오늘'은 검사하는 순간의 서울 날짜, yyyy-MM-dd는 글자 순서가 날짜 순서라 문자열로 비교(발주 출고 양식과 같음)
export const receiveFormSchema = z.object({
    receivedDate: z
        .string()
        .min(1, '입고일을 선택해 주세요.')
        .refine((value) => value <= seoulToday(), '오늘 또는 지난 날짜만 고를 수 있습니다.'),
}) satisfies z.ZodType<ReceiveForm>

// 모든 줄을 상세 순서 그대로, 입고 수량 = 주문 수량. 화면이 본 수량을 보내므로 그사이 주문이 바뀌었으면 서버가 거절(설계 8장)
export const toReceiveBody = (values: ReceiveForm, lines: readonly PurchaseOrderLine[]): ReceivePurchaseOrderBody => ({
    receivedDate: values.receivedDate,
    lines: lines.map((line) => ({ lineNo: line.lineNo, receivedQuantity: line.orderedQuantity })),
})
