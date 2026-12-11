// SO-06 도착 확인 양식 값 — 칸 이름 = API 요청 필드 이름(receivedDate, arrivalDifferenceReasonCode, arrivalDifferenceNote,
// lines[].receivedQuantity, 가정 — handoff 7장 신다솔 ⑱)이라 서버 400 details 키를 칸에 붙일 수 있음.
// 줄 값의 순서는 상세 줄 순서 그대로(처음 값을 상세 줄로 만들고 줄을 더하거나 빼지 않음) — 화면은 같은 번호(index)로 상세 줄과 짝지음
import type { SalesOrderDetail, SalesOrderDifferenceReason, SalesOrderLine } from '@/shared/api'
import { seoulToday } from '@/shared/lib'

export const ARRIVE_NOTE_MAX = 500 // 차이 메모 최대 500자(FR-SO-10, 거절 메모와 같음)

// 수량은 칸에 친 글자 그대로(숫자만 남김) — 빈칸을 0과 나눠야 해서 숫자로 바꾸는 건 보낼 때(SO-05와 같음, SO-06 설계 결정 ②).
// lineNo는 칸이 아니라 보낼 때 줄을 가리키는 키(상세 줄의 키)
export type ArriveLineValue = { lineNo: number; receivedQuantity: string }

export type ArriveFormValues = {
    receivedDate: string // yyyy-MM-dd(업무일), 전부 0이면 미수령을 확인한 날
    arrivalDifferenceReasonCode: SalesOrderDifferenceReason | '' // 고르기 전은 빈 값
    arrivalDifferenceNote: string
    lines: ArriveLineValue[]
}

// 처음 값 — 도착 수량은 출고 수량(명세 SO-06 '도착 수량 기본값 = 출고 수량'), 도착일은 오늘(서울, SO-03 결정 ①과 같음)
export const arriveFormDefaults = (order: Pick<SalesOrderDetail, 'lines'>): ArriveFormValues => ({
    receivedDate: seoulToday(),
    arrivalDifferenceReasonCode: '',
    arrivalDifferenceNote: '',
    lines: order.lines.map((line) => ({ lineNo: line.lineNo, receivedQuantity: String(line.orderedQuantity) })),
})

// 칸 글자를 수량으로. 칸은 숫자만 받아(maxLength 15 — JS가 정확히 다루는 정수 한계) 읽을 수 없는 건 빈칸뿐이고, 그때 null
export const parseQuantity = (value: string) => (/^\d+$/.test(value) ? Number(value) : null)

// 줄 차이 = 도착 − 출고(화면 부호, SO-02 differenceOf와 같음. 서버 differenceQuantity는 반대 부호라 쓰지 않음). 셀 수 없으면 null
export const inputDifferenceOf = (line: Pick<SalesOrderLine, 'orderedQuantity'>, value: string) => {
    const quantity = parseQuantity(value)
    return quantity === null ? null : quantity - line.orderedQuantity
}

// 입력에 따라 다시 세는 값 — 줄 차이, 차이 줄 수(칩과 사유 칸 잠금), 전부 0(도착일 칸 안내). 셀 수 없는 줄(빈칸)은 차이 없음으로 셈
// (빈칸은 검증이 막아 그대로 보내지지 않음, SO-06 설계 3-2)
export function arriveSummaryOf(lines: readonly SalesOrderLine[], values: readonly ArriveLineValue[]) {
    const differences = lines.map((line, i) => inputDifferenceOf(line, values[i]?.receivedQuantity ?? ''))
    return {
        differences,
        differenceCount: differences.filter((difference) => difference !== null && difference !== 0).length,
        allZero: values.length > 0 && values.every((value) => parseQuantity(value.receivedQuantity) === 0),
    }
}
