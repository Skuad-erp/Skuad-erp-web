// SO-03 출고 양식. 칸은 출고일 하나(창고와 수량은 서버가 주문에서 읽음)
// TODO: 서버 확정 전 가정(필드 이름 shippedDate)
import { z } from 'zod'
import type { ShipSalesOrderBody } from '@/shared/api'
import { seoulToday } from '@/shared/lib'

export type ShipForm = {
    shippedDate: string // yyyy-MM-dd(업무일)
}

// 결과를 모른 출고가 있으면 그 날짜로만, 없으면 오늘(서울)
export const shipFormDefaults = (fixedDate: string | null): ShipForm => ({ shippedDate: fixedDate ?? seoulToday() })

// 하한은 명세에 없어 두지 않음. yyyy-MM-dd라 문자열로 비교해도 됨
export const shipFormSchema = z.object({
    shippedDate: z
        .string()
        .min(1, '출고일을 선택해 주세요.')
        .refine((value) => value <= seoulToday(), '오늘 또는 지난 날짜만 고를 수 있습니다.'),
}) satisfies z.ZodType<ShipForm>

export const toShipBody = (values: ShipForm): ShipSalesOrderBody => ({ shippedDate: values.shippedDate })
