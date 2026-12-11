// 목록 기간 필터의 기간 계산 — 발주 목록(SO-01, SO-04, 요청일)과 구매 목록(PO-01, 등록일)이 같이 씀(#79).
// 두 서버 모두 기간을 빼면 최근 90일(오늘 포함), 최대 365일이라 규칙(PeriodRule)만 화면마다 넘김
import { addDays, isValidDate, seoulToday } from './date'

export type PeriodRule = {
    defaultDays: number // 주소에 기간이 없을 때(서버 기본) 그날 포함 며칠
    maxDays: number // 고를 수 있는 가장 긴 기간(그날 포함)
}

// from, to: 칸에 보일 날짜. query: 요청에 넣을 값(서버 기본과 같은 쪽은 뺌)
export type Period = { from: string; to: string; query: { startDate?: string; endDate?: string } }

// 종료일 기준 기본 시작일(그날 포함 defaultDays일)
export const defaultFrom = (to: string, rule: PeriodRule) => addDays(to, -(rule.defaultDays - 1))

// 주소의 시작일, 종료일 → 기간. 주소에 없으면 서버 기본이라 요청에서 빼고 칸에는 그 날짜를 보임.
// 하나만 있으면 빠진 쪽은 서버처럼 채움(종료일 없음 = 오늘, 시작일 없음 = 종료일 − (기본 일수 − 1), 목 서버 가정과 같음 — handoff 7장 ⑤).
// 날짜가 아니거나 거꾸로, 최대 일수 초과면 기본 기간으로 — 손으로 고친 주소로 400이 나지 않게(칸은 min, max로 이런 값을 못 고름)
export function periodOf(startDate: string | undefined, endDate: string | undefined, rule: PeriodRule): Period {
    const today = seoulToday()
    const fromValue = startDate && isValidDate(startDate) ? startDate : undefined
    const toValue = endDate && isValidDate(endDate) ? endDate : undefined
    const to = toValue ?? today
    const from = fromValue ?? defaultFrom(to, rule)
    if (from > to || to > addDays(from, rule.maxDays - 1)) {
        return { from: defaultFrom(today, rule), to: today, query: {} }
    }
    return { from, to, query: { startDate: fromValue, endDate: toValue } }
}
