// 숫자 표시 — 천 단위 쉼표(12345 → 12,345). 표 건수 · 숫자 상자 공용
export const formatNumber = (value: number) => value.toLocaleString('ko-KR')

// 일시 줄임 — 'MM-dd HH:mm'. 표와 패널 폭이 좁은 곳(Figma IV-01 최근 이동, 최근 조정).
// 연도는 뺌: 최근 조정과 최근 이동은 보통 올해라, 넓은 열 대신 부품명 칸에 폭을 줌.
// 서버(Inventory)는 OffsetDateTime을 서울로 바꿔 '2026-12-14T09:30:00+09:00'(소수 초가 붙을 수 있음)으로 줌
// (StockSearchRepository, RecentMovementResponse). 월일과 시분 자리만 잘라 붙여 목의 옛 모양 'yyyy-MM-dd HH:mm'에도 맞음.
// 전에는 앞 5자만 잘라 'T09:30:00+09:00'이 그대로 보였음(#110). 시간대는 바꾸지 않음 — formatDateTime과 같은 규칙
export const formatMonthDayTime = (value: string) => `${value.slice(5, 10)} ${value.slice(11, 16)}`

// 일시 — 서버 LocalDateTime('2026-05-22T10:30:00', 초 뒤 소수 초가 붙을 수 있음)을 'yyyy-MM-dd HH:mm'으로. 자르기만 하고
// 시간대는 바꾸지 않음: 오프셋 없는 값이라 서버가 서울 시각을 준다고 가정(Sales 상세, handoff 7장 신다솔 ⑮).
// 다른 안: new Date로 읽어 서울로 바꾸기. 오프셋 없는 문자열은 브라우저 시간대로 읽혀 PC 시간대에 따라 값이 달라져서 안 씀
export const formatDateTime = (value: string) => `${value.slice(0, 10)} ${value.slice(11, 16)}`

// 부호 붙은 수량 — 이동 수량(+28 · −30, Figma는 빼기에 '−'(U+2212) — 하이픈보다 '+'와 폭이 같음)
export const formatSignedNumber = (value: number) => `${value > 0 ? '+' : '−'}${formatNumber(Math.abs(value))}`
