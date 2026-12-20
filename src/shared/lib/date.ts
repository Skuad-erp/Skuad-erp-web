// 날짜는 yyyy-MM-dd 문자열로만 다룸(Date로 바꾸다 시간대 때문에 하루 밀리지 않게). '오늘'은 서울 기준

// sv-SE 날짜 형식이 yyyy-MM-dd라 씀
const SEOUL_DATE = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })

// 서울 기준 오늘(PC 시간대와 상관없음)
export const seoulToday = () => SEOUL_DATE.format(new Date())

// 날짜에 days일을 더함(빼려면 음수). UTC로 계산해 시간대와 상관없음
export function addDays(date: string, days: number) {
    const [year, month, day] = date.split('-').map(Number)
    return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

// months달을 더함(빼려면 음수). 그 달에 없는 날(31일, 2월 29일)은 그 달 마지막 날
export function addMonths(date: string, months: number) {
    const [year, month, day] = date.split('-').map(Number)
    const index = year * 12 + (month - 1) + months
    const nextYear = Math.floor(index / 12)
    const nextMonth = index - nextYear * 12 // 0부터
    const lastDay = new Date(Date.UTC(nextYear, nextMonth + 1, 0)).getUTCDate()
    return `${nextYear}-${String(nextMonth + 1).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`
}

// 있는 날짜인지(13월, 2월 30일은 거짓). addDays가 잘못된 값에서 RangeError를 던져서 먼저 확인
export function isValidDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

// 1년 뒤 같은 날(서버 plusYears(1)과 같게). 다음 해에 없는 2월 29일은 28일
export function oneYearLater(date: string) {
    const [year, month, day] = date.split('-')
    return `${Number(year) + 1}-${month}-${month === '02' && day === '29' ? '28' : day}`
}
