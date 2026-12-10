// SO-03 출고 양식 — 칸은 출고일 하나(FR-SO-09). 칸 이름 = API 요청 필드 이름(shippedDate, 가정 — handoff 7장 신다솔 ⑦)이라
// 서버 400 details 키를 그대로 칸에 붙임. 창고와 수량은 주문에서 서버가 읽어 양식에 없음(FR-SO-08, AC-19, AC-20)
import { z } from 'zod'
import type { ShipSalesOrderBody } from '@/shared/api'
import { seoulToday } from '@/shared/lib'

export type ShipForm = {
    shippedDate: string // yyyy-MM-dd(업무일)
}

// 처음 값 — 결과를 모른 출고가 있으면 그 날짜(같은 출고일로만, 명세 SO-03), 없으면 오늘(서울, SO-03 설계 결정 ①)
export const shipFormDefaults = (fixedDate: string | null): ShipForm => ({ shippedDate: fixedDate ?? seoulToday() })

// 화면 검증 — 빨리 알려 주려는 것이고 최종 판단은 서버(FR-SO-09). 하한은 명세에 없어 두지 않음(handoff 7장 신다솔 ⑧).
// '오늘'은 검사하는 순간의 서울 날짜(SO-05 requestForm과 같음). yyyy-MM-dd는 글자 순서가 날짜 순서라 문자열로 비교
export const shipFormSchema = z.object({
    shippedDate: z
        .string()
        .min(1, '출고일을 선택해 주세요.')
        .refine((value) => value <= seoulToday(), '오늘 또는 지난 날짜만 고를 수 있습니다.'),
}) satisfies z.ZodType<ShipForm>

export const toShipBody = (values: ShipForm): ShipSalesOrderBody => ({ shippedDate: values.shippedDate })
