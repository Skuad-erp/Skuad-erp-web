// SO-06 도착 확인 양식. 줄 순서는 상세 줄 순서 그대로라 index로 상세 줄과 짝지음
// TODO: 서버 확정 전 가정(요청 필드 이름)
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

export const ARRIVE_NOTE_MAX = 500 // 차이 메모 최대 500자

// 수량은 칸 글자 그대로 둠(빈칸과 0을 나누려고). 숫자로는 보낼 때 바꿈
// lineNo는 칸이 아니라 보낼 때 줄을 가리키는 키
export type ArriveLineValue = { lineNo: number; receivedQuantity: string }

export type ArriveFormValues = {
    receivedDate: string // yyyy-MM-dd(업무일), 전부 0이면 미수령을 확인한 날
    arrivalDifferenceReasonCode: SalesOrderDifferenceReason | '' // 고르기 전은 빈 값
    arrivalDifferenceNote: string
    lines: ArriveLineValue[]
}

// 처음 값: 도착 수량은 출고 수량, 도착일은 오늘(서울)
export const arriveFormDefaults = (order: Pick<SalesOrderDetail, 'lines'>): ArriveFormValues => ({
    receivedDate: seoulToday(),
    arrivalDifferenceReasonCode: '',
    arrivalDifferenceNote: '',
    lines: order.lines.map((line) => ({ lineNo: line.lineNo, receivedQuantity: String(line.orderedQuantity) })),
})

// 결과를 모른 도착은 같은 내용으로만 다시 보내서, 보낸 본문으로 양식을 채움
// null로 보낸 사유와 메모는 빈 값(잠긴 칸이라 상관없음)
export const fixedArriveFormValues = (body: ArriveSalesOrderBody): ArriveFormValues => ({
    receivedDate: body.receivedDate,
    arrivalDifferenceReasonCode: body.arrivalDifferenceReasonCode ?? '',
    arrivalDifferenceNote: body.arrivalDifferenceNote ?? '',
    lines: body.lines.map((line) => ({ lineNo: line.lineNo, receivedQuantity: String(line.receivedQuantity) })),
})

// 칸은 숫자만 받아 읽을 수 없는 건 빈칸뿐, 그때 null
export const parseQuantity = (value: string) => (/^\d+$/.test(value) ? Number(value) : null)

export const inputDifferenceOf = (line: Pick<SalesOrderLine, 'orderedQuantity'>, value: string) => {
    const quantity = parseQuantity(value)
    return quantity === null ? null : quantity - line.orderedQuantity
}

// 빈칸 줄은 차이 없음으로 셈(검증이 막아 그대로 보내지지는 않음)
export function arriveSummaryOf(lines: readonly SalesOrderLine[], values: readonly ArriveLineValue[]) {
    const differences = lines.map((line, i) => inputDifferenceOf(line, values[i]?.receivedQuantity ?? ''))
    return {
        differences,
        differenceCount: differences.filter((difference) => difference !== null && difference !== 0).length,
        allZero: values.length > 0 && values.every((value) => parseQuantity(value.receivedQuantity) === 0),
    }
}

// 출고일과 출고 수량이 주문마다 달라 주문을 받아 스키마를 만듦
// 사유와 메모는 차이가 있을 때만 봄(없으면 잠긴 칸이고 null로 보냄)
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
                // 출고일이 없으면 하한 없이 오늘까지만
                const message = shippedDate === null ? '오늘 또는 지난 날짜만 고를 수 있습니다.' : `출고일(${shippedDate})부터 오늘까지 고를 수 있습니다.`
                ctx.addIssue({ code: 'custom', path: ['receivedDate'], message })
            }

            values.lines.forEach((value, i) => {
                const ordered = lines[i]?.orderedQuantity ?? 0
                const path = ['lines', i, 'receivedQuantity']
                const quantity = parseQuantity(value.receivedQuantity)
                if (value.receivedQuantity === '') ctx.addIssue({ code: 'custom', path, message: '도착 수량을 입력해 주세요.' })
                // 칸을 거치지 않은 값을 막는 자리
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
                // 공백뿐이면 빈 메모로 봄
                ctx.addIssue({ code: 'custom', path: ['arrivalDifferenceNote'], message: '기타를 고르면 메모를 적어 주세요.' })
            }
        }) satisfies z.ZodType<ArriveFormValues>
}

// 서버가 모든 줄로 차이를 세서 차이 없는 줄도 다 보냄
// 차이가 없으면 사유와 메모는 null, 공백뿐인 메모도 null
export function toArriveBody(values: ArriveFormValues, lines: readonly SalesOrderLine[]): ArriveSalesOrderBody {
    const hasDifference = arriveSummaryOf(lines, values.lines).differenceCount > 0
    return {
        receivedDate: values.receivedDate,
        arrivalDifferenceReasonCode: hasDifference ? (values.arrivalDifferenceReasonCode as SalesOrderDifferenceReason) : null,
        arrivalDifferenceNote: hasDifference && values.arrivalDifferenceNote.trim() !== '' ? values.arrivalDifferenceNote : null,
        lines: values.lines.map((line) => ({ lineNo: line.lineNo, receivedQuantity: Number(line.receivedQuantity) })),
    }
}

// 둘 다 toArriveBody가 같은 순서로 만들어 차례로 비교하면 됨
export const sameArriveBody = (a: ArriveSalesOrderBody, b: ArriveSalesOrderBody) =>
    a.receivedDate === b.receivedDate &&
    a.arrivalDifferenceReasonCode === b.arrivalDifferenceReasonCode &&
    a.arrivalDifferenceNote === b.arrivalDifferenceNote &&
    a.lines.length === b.lines.length &&
    a.lines.every((line, i) => line.lineNo === b.lines[i].lineNo && line.receivedQuantity === b.lines[i].receivedQuantity)

// 400 details 키를 칸 이름으로 바꿈. 모르는 키는 null(화면이 토스트)
// TODO: 서버 확정 전 가정(줄 키 모양 lines[2].receivedQuantity)
export type ArriveFieldName = 'receivedDate' | 'arrivalDifferenceReasonCode' | 'arrivalDifferenceNote' | `lines.${number}.receivedQuantity`

export function toArriveFieldName(key: string, lineCount: number): ArriveFieldName | null {
    if (key === 'receivedDate' || key === 'arrivalDifferenceReasonCode' || key === 'arrivalDifferenceNote') return key
    const match = /^lines\[(\d+)\]\.receivedQuantity$/.exec(key)
    const index = match ? Number(match[1]) : -1
    return index >= 0 && index < lineCount ? `lines.${index}.receivedQuantity` : null
}

// 확인 모달 문장. 기본값 그대로 누른 경우를 알아채게 받은 수량을 보여 줌
// 사유는 괄호로 감쌈(따옴표 뒤에 조사를 붙이면 '기타'과처럼 틀려서)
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
