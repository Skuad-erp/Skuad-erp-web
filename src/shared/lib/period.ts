// 목록 기간 필터 계산. 서버 기본 일수와 최대 일수는 화면이 rule로 넘김
import { addDays, isValidDate, seoulToday } from './date'

export type PeriodRule = {
    defaultDays: number // 주소에 기간이 없을 때(서버 기본) 그날 포함 며칠
    maxDays: number // 고를 수 있는 가장 긴 기간(그날 포함)
}

// from, to: 칸에 보일 날짜. query: 요청에 넣을 값(서버 기본과 같은 쪽은 뺌)
export type Period = { from: string; to: string; query: { startDate?: string; endDate?: string } }

// 종료일 기준 기본 시작일(그날 포함 defaultDays일)
export const defaultFrom = (to: string, rule: PeriodRule) => addDays(to, -(rule.defaultDays - 1))

// 주소에 없는 쪽은 서버 기본이라 요청에서 빼고 칸에는 그 날짜를 보임. 잘못된 기간이면 기본 기간(400 방지)
// TODO: 서버 확정 전 가정(하나만 있으면 빠진 쪽은 오늘이나 기본 일수로 채움)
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
