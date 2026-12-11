// SO-06 도착 확인 양식 값 — 칸 이름 = API 요청 필드 이름(receivedDate, arrivalDifferenceReasonCode, arrivalDifferenceNote,
// lines[].receivedQuantity, 가정 — handoff 7장 신다솔 ⑱)이라 서버 400 details 키를 칸에 붙일 수 있음.
// 줄 값의 순서는 상세 줄 순서 그대로(처음 값을 상세 줄로 만들고 줄을 더하거나 빼지 않음) — 화면은 같은 번호(index)로 상세 줄과 짝지음
import { z } from 'zod'
import {
    SALES_ORDER_DIFFERENCE_REASONS,
    type ArriveSalesOrderBody,
    type SalesOrderDetail,
    type SalesOrderDifferenceReason,
    type SalesOrderLine,
} from '@/shared/api'
import { formatNumber, formatSignedNumber, seoulToday } from '@/shared/lib'
import { DIFFERENCE_REASON_LABEL, formatDateWithWeekday, labelOf, quantityByUnit } from './salesOrderDetail'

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

// 결과를 모른 도착의 본문으로 채운 값(SO-06 설계 결정 ⑤ — 같은 내용으로만 다시 보냄). 본문 줄은 화면 줄 순서 그대로 보낸 것이라
// 그 순서로 되돌림. 차이가 없어 null로 보낸 사유와 메모는 빈 값(잠긴 칸이라 보이는 값은 상관없음)
export const fixedArriveFormValues = (body: ArriveSalesOrderBody): ArriveFormValues => ({
    receivedDate: body.receivedDate,
    arrivalDifferenceReasonCode: body.arrivalDifferenceReasonCode ?? '',
    arrivalDifferenceNote: body.arrivalDifferenceNote ?? '',
    lines: body.lines.map((line) => ({ lineNo: line.lineNo, receivedQuantity: String(line.receivedQuantity) })),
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

// 화면 검증 — 빨리 알려 주려는 것이고 최종 판단은 서버(FR-SO-10, FR-SO-12). 문구는 명세에 없어 웹이 정함(화면 명세 사본 SO-06 12/11 줄).
// 출고일과 줄 출고 수량이 주문마다 달라 주문을 받아 스키마를 만듦(화면은 양식을 만들 때 한 번 — 출고됨 주문은 둘 다 바뀌지 않음).
// '오늘'은 검사하는 순간의 서울 날짜(SO-03과 같음). yyyy-MM-dd는 글자 순서가 날짜 순서라 문자열로 비교.
// 사유와 메모는 차이가 있을 때만 봄 — 차이가 없으면 잠긴 칸이고 보낼 때 null이라(SO-06 설계 결정 ③)
export function arriveFormSchema(order: Pick<SalesOrderDetail, 'shippedDate' | 'lines'>) {
    const { shippedDate, lines } = order
    return z
        .object({
            receivedDate: z.string(),
            arrivalDifferenceReasonCode: z.union([z.enum(SALES_ORDER_DIFFERENCE_REASONS), z.literal('')]),
            arrivalDifferenceNote: z.string(),
            lines: z.array(z.object({ lineNo: z.number(), receivedQuantity: z.string() })),
        })
        .superRefine((values, ctx) => {
            const date = values.receivedDate
            if (date === '') ctx.addIssue({ code: 'custom', path: ['receivedDate'], message: '도착일을 선택해 주세요.' })
            else if ((shippedDate !== null && date < shippedDate) || date > seoulToday()) {
                // 출고일이 없으면(출고됨이면 늘 있어야 함) 하한 없이 오늘까지만(SO-06 설계 3-3)
                const message = shippedDate === null ? '오늘 또는 지난 날짜만 고를 수 있습니다.' : `출고일(${shippedDate})부터 오늘까지 고를 수 있습니다.`
                ctx.addIssue({ code: 'custom', path: ['receivedDate'], message })
            }

            values.lines.forEach((value, i) => {
                const ordered = lines[i]?.orderedQuantity ?? 0
                const path = ['lines', i, 'receivedQuantity']
                const quantity = parseQuantity(value.receivedQuantity)
                if (value.receivedQuantity === '') ctx.addIssue({ code: 'custom', path, message: '도착 수량을 입력해 주세요.' })
                // 칸은 숫자만 받아 여기 걸리는 일은 거의 없음(붙여 넣기 등 칸을 거치지 않은 값을 막는 자리)
                else if (quantity === null || !Number.isSafeInteger(quantity)) ctx.addIssue({ code: 'custom', path, message: '0 이상의 정수로 입력해 주세요.' })
                else if (quantity > ordered) ctx.addIssue({ code: 'custom', path, message: `출고 수량(${formatNumber(ordered)})보다 많이 받을 수 없습니다.` })
            })

            if (arriveSummaryOf(lines, values.lines).differenceCount === 0) return
            if (values.arrivalDifferenceReasonCode === '') {
                ctx.addIssue({ code: 'custom', path: ['arrivalDifferenceReasonCode'], message: '차이가 있어 사유를 골라 주세요.' })
            }
            if (values.arrivalDifferenceNote.length > ARRIVE_NOTE_MAX) {
                ctx.addIssue({ code: 'custom', path: ['arrivalDifferenceNote'], message: `${ARRIVE_NOTE_MAX}자 이하로 입력해 주세요.` })
            } else if (values.arrivalDifferenceReasonCode === 'OTHER' && values.arrivalDifferenceNote.trim() === '') {
                // 공백뿐이면 빈 메모로 봄(보낼 때도 null, 거절 양식과 같음)
                ctx.addIssue({ code: 'custom', path: ['arrivalDifferenceNote'], message: '기타를 고르면 메모를 적어 주세요.' })
            }
        }) satisfies z.ZodType<ArriveFormValues>
}

// 보낼 본문 — 검증을 통과한 값만 들어옴. 줄은 차이 없는 줄까지 모두, 화면 순서 그대로(서버가 모든 줄로 차이를 셈, FR-SO-10).
// 차이가 없으면 사유와 메모는 null(양식에 남아 있어도, SO-06 설계 결정 ③), 비우거나 공백뿐인 메모도 null
export function toArriveBody(values: ArriveFormValues, lines: readonly SalesOrderLine[]): ArriveSalesOrderBody {
    const hasDifference = arriveSummaryOf(lines, values.lines).differenceCount > 0
    return {
        receivedDate: values.receivedDate,
        arrivalDifferenceReasonCode: hasDifference ? (values.arrivalDifferenceReasonCode as SalesOrderDifferenceReason) : null,
        arrivalDifferenceNote: hasDifference && values.arrivalDifferenceNote.trim() !== '' ? values.arrivalDifferenceNote : null,
        lines: values.lines.map((line) => ({ lineNo: line.lineNo, receivedQuantity: Number(line.receivedQuantity) })),
    }
}

// 고정 본문과 같은 본문인지 — 둘 다 toArriveBody가 같은 순서로 만들어 칸을 차례로 비교하면 됨
export const sameArriveBody = (a: ArriveSalesOrderBody, b: ArriveSalesOrderBody) =>
    a.receivedDate === b.receivedDate &&
    a.arrivalDifferenceReasonCode === b.arrivalDifferenceReasonCode &&
    a.arrivalDifferenceNote === b.arrivalDifferenceNote &&
    a.lines.length === b.lines.length &&
    a.lines.every((line, i) => line.lineNo === b.lines[i].lineNo && line.receivedQuantity === b.lines[i].receivedQuantity)

// 서버 400 details 키 → 화면 칸 이름. 줄 키(`lines[2].receivedQuantity`)는 보낸 순서 = 화면 순서라 그 번호 줄 칸에(SO-05 toFieldName 꼴,
// SO-06 설계 결정 ⑪). 상세 명세 대기 — 가정: 키 모양(handoff 7장 신다솔 ⑳). 모르는 키는 null(붙일 칸이 없음 → 화면이 토스트)
export type ArriveFieldName = 'receivedDate' | 'arrivalDifferenceReasonCode' | 'arrivalDifferenceNote' | `lines.${number}.receivedQuantity`

export function toArriveFieldName(key: string, lineCount: number): ArriveFieldName | null {
    if (key === 'receivedDate' || key === 'arrivalDifferenceReasonCode' || key === 'arrivalDifferenceNote') return key
    const match = /^lines\[(\d+)\]\.receivedQuantity$/.exec(key)
    const index = match ? Number(match[1]) : -1
    return index >= 0 && index < lineCount ? `lines.${index}.receivedQuantity` : null
}

// 확인 모달(CM-04) 결과 줄 — 차이 없음, 차이 있음, 전부 0 세 가지(SO-06 설계 결정 ⑥). 기본값을 세지 않고 누른 경우를 마지막에 알아채게
// 받은 수량을 보이고, 전부 0이면 '더해집니다'가 틀린 말이라 따로. 수량 묶음은 괄호 안이라 쉼표로, 차이는 부호를 붙여 'EA −2'.
// 사유는 '사유(배송 누락)와'처럼 괄호로 — 따옴표 뒤에 조사를 바로 붙이면 '기타'과처럼 틀려서(결정 ⑩과 같은 이유)
export function arriveConfirmResult(body: ArriveSalesOrderBody, lines: readonly SalesOrderLine[], branchLabel: string) {
    const receivedOf = (line: SalesOrderLine) => body.lines.find((sent) => sent.lineNo === line.lineNo)?.receivedQuantity ?? 0
    const date = formatDateWithWeekday(body.receivedDate)
    const end = '확정한 뒤에는 고칠 수 없습니다.'
    const differenceLines = lines.filter((line) => receivedOf(line) !== line.orderedQuantity)
    const received = quantityByUnit(lines, receivedOf, ', ')
    if (differenceLines.length === 0) return `도착일 ${date}로 확정하면 받은 수량(${received})이 ${branchLabel} 재고에 더해집니다. ${end}`

    const difference = quantityByUnit(differenceLines, (line) => receivedOf(line) - line.orderedQuantity, ', ', formatSignedNumber)
    const reason = body.arrivalDifferenceReasonCode ? labelOf(DIFFERENCE_REASON_LABEL, body.arrivalDifferenceReasonCode) : '—'
    const kept = `차이(${difference})는 사유(${reason})와 함께 남습니다.`
    if (body.lines.every((line) => line.receivedQuantity === 0)) {
        return `미수령 확인일 ${date}로 확정하면 받은 품목이 없어 ${branchLabel} 재고는 그대로이고, ${kept} ${end}`
    }
    return `도착일 ${date}로 확정하면 받은 수량(${received})이 ${branchLabel} 재고에 더해지고, ${kept} ${end}`
}
