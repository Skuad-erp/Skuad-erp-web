// 천 단위 쉼표
export const formatNumber = (value: number) => value.toLocaleString('ko-KR')

// 'MM-dd HH:mm'. 좁은 칸용이라 연도를 뺌. 자르기만 하고 시간대는 안 바꿈
export const formatMonthDayTime = (value: string) => `${value.slice(5, 10)} ${value.slice(11, 16)}`

// 'yyyy-MM-dd HH:mm'. 자르기만 함(new Date로 읽으면 PC 시간대를 탐)
// TODO: 서버 확정 전 가정(오프셋 없는 값은 서울 시각)
export const formatDateTime = (value: string) => `${value.slice(0, 10)} ${value.slice(11, 16)}`

// 부호 붙은 수량. 빼기는 하이픈 대신 '+'와 폭이 같은 U+2212
export const formatSignedNumber = (value: number) => `${value > 0 ? '+' : '−'}${formatNumber(Math.abs(value))}`
