// 숫자 표시 — 천 단위 쉼표(12345 → 12,345). 표 건수 · 숫자 상자 공용
export const formatNumber = (value: number) => value.toLocaleString('ko-KR')

// 일시 줄임 — 서버 'yyyy-MM-dd HH:mm'(서울) → 'MM-dd HH:mm'. 표 · 패널 폭이 좁은 곳(Figma IV-01 최근 이동 · 최근 조정).
// 연도는 뺌: 최근 조정 · 최근 이동은 보통 올해라, 넓은 열 대신 부품명 칸에 폭을 줌
export const formatMonthDayTime = (value: string) => value.slice(5)

// 부호 붙은 수량 — 이동 수량(+28 · −30, Figma는 빼기에 '−'(U+2212) — 하이픈보다 '+'와 폭이 같음)
export const formatSignedNumber = (value: number) => `${value > 0 ? '+' : '−'}${formatNumber(Math.abs(value))}`
