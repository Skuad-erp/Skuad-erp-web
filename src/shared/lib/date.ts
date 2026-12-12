// 날짜 — 화면의 '오늘'은 서울 기준(화면 명세 공통 규칙). 날짜는 yyyy-MM-dd 문자열로만 다룸 —
// 브라우저 날짜 칸(<input type="date">)의 값 · API 요청 형식과 같아서, Date 객체로 바꾸다 시간대가 끼어 하루 밀리는 일을 막음.
// SO-05 도착 희망일(오늘 ~ 60일 뒤) · SO-03 출고일(오늘 이전) · SO-06 도착일 · IV-03 기간이 씀

// sv-SE(스웨덴) 날짜 형식이 yyyy-MM-dd — 서울 시간대로 오늘 날짜만 뽑음
const SEOUL_DATE = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })

// 서울 기준 오늘(yyyy-MM-dd) — 이 PC의 시간대와 상관없음
export const seoulToday = () => SEOUL_DATE.format(new Date())

// 날짜에 days일을 더함(빼려면 음수). UTC로 계산해 서머타임 · 시간대와 상관없이 날짜만 움직임 — 월 · 연 넘김은 Date가 맞춰 줌
export function addDays(date: string, days: number) {
    const [year, month, day] = date.split('-').map(Number)
    return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

// 있는 날짜(yyyy-MM-dd)인지 — 모양만 맞는 13월 · 32일 · 2월 30일은 거짓. 주소를 손으로 고친 값을 거를 때(addDays는
// 날짜가 아닌 값에서 RangeError를 던져서 먼저 확인)
export function isValidDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

// 1년 뒤 같은 날(서버 LocalDate.plusYears(1)과 같음). 다음 해에 없는 2월 29일은 2월 28일. addDays(365)로 하면 2월 29일을 끼는 해에
// 하루 어긋남. PO-02 도착 예정일의 끝(오늘부터 1년, FR-PO-06)과 목 서버가 씀
export function oneYearLater(date: string) {
    const [year, month, day] = date.split('-')
    return `${Number(year) + 1}-${month}-${month === '02' && day === '29' ? '28' : day}`
}
