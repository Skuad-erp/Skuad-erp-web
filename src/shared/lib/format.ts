// 숫자 표시 — 천 단위 쉼표(12345 → 12,345). 표 건수 · 숫자 상자 공용
export const formatNumber = (value: number) => value.toLocaleString('ko-KR')
