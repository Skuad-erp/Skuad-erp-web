// 주문 양식의 금액 미리 보기: SO-05 예상 금액(#64)과 PO-02 예상 총금액이 같은 계산을 써서, pages끼리 import하지 않으려고 shared에 둠
// (이슈 #85 12/12 결정). 단가는 고른 순간의 값이라 '예상'이고, 저장되는 금액은 서버가 그때 부품 단가로 정함(FR-SO-02, FR-PO-07)

// 금액을 셀 줄의 단가와 수량. 셀 줄이 아니면(부품을 안 골랐거나 수량이 빈칸이나 0) null. 양식 줄을 이 꼴로 바꾸는 건 각 화면 모델
export type PricedLine = { unitPrice: number; quantity: number } | null

// 줄 금액 = 단가 x 수량. 셀 줄이 아니면 null("—").
// 수량 칸은 길이 제한이 없어(상한은 제출할 때 검사, #118) 곱하면 JS가 정확히 다루는 정수를 넘을 수 있음: 그때도 틀린 숫자 대신 null
export function lineAmount(line: PricedLine): number | null {
    if (line === null) return null
    const amount = line.unitPrice * line.quantity
    return Number.isSafeInteger(amount) ? amount : null
}

// 예상 금액 = 줄 금액의 합. 단위와 상관없이 하나로 더함(금액은 모두 원, 수량만 단위별). 셀 줄이 없으면 null.
// 정확히 셀 수 없는 줄이 하나라도 있으면 합도 null: 그 줄을 빼고 더하면 실제보다 작은 금액이 보임
export function estimatedAmount(lines: readonly PricedLine[]): number | null {
    const counted = lines.filter((line) => line !== null)
    if (counted.length === 0) return null
    let sum = 0
    for (const line of counted) {
        const amount = lineAmount(line)
        if (amount === null) return null
        sum += amount
    }
    return Number.isSafeInteger(sum) ? sum : null
}
