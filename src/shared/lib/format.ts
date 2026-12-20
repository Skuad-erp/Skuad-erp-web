// 천 단위 쉼표
export const formatNumber = (value: number) => value.toLocaleString('ko-KR')

// 'MM-dd HH:mm'. 좁은 칸용이라 연도를 뺌. 자르기만 하고 시간대는 안 바꿈
export const formatMonthDayTime = (value: string) => `${value.slice(5, 10)} ${value.slice(11, 16)}`

// 'yyyy-MM-dd HH:mm'. 자르기만 함(new Date로 읽으면 PC 시간대를 탐)
export const formatDateTime = (value: string) => `${value.slice(0, 10)} ${value.slice(11, 16)}`

// 담당자 칸(발주 상세, 구매 상세). 이름이 있으면 값은 이름이고 사번은 보조 글자 앞에, 이름이 없으면(이름 저장 전 주문, 시드) 사번.
// 사번도 없으면(시드에 없는 처리 정보) 빈 표시
export function personCell(employeeNumber: string | null, name: string | null, extra: readonly (string | null | undefined)[] = []) {
    if (!employeeNumber) return { value: '—', meta: undefined }
    const meta = [name ? employeeNumber : undefined, ...extra].filter(Boolean).join(', ')
    return { value: name || employeeNumber, meta: meta || undefined }
}

// 이름 칸의 보조 글자. 이름을 못 찾아 값이 코드면 같은 코드를 또 쓰지 않음
export const codeMeta = (name: string, code: string) => (name === code ? undefined : code)

// 부호 붙은 수량. 빼기는 하이픈 대신 '+'와 폭이 같은 U+2212
export const formatSignedNumber = (value: number) => `${value > 0 ? '+' : '−'}${formatNumber(Math.abs(value))}`
