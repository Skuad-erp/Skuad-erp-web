// 주문 양식의 예상 금액 계산(SO-05, PO-02 공용). 저장 금액은 서버가 그때 단가로 정함

// 셀 줄이 아니면(부품을 안 골랐거나 수량이 빈칸이나 0) null
export type PricedLine = { unitPrice: number; quantity: number } | null

// 곱이 안전한 정수를 넘으면 틀린 숫자 대신 null(수량 상한은 제출할 때 검사)
export function lineAmount(line: PricedLine): number | null {
    if (line === null) return null
    const amount = line.unitPrice * line.quantity
    return Number.isSafeInteger(amount) ? amount : null
}

// 줄 금액의 합. 셀 수 없는 줄이 하나라도 있으면 null(빼고 더하면 실제보다 작게 보여서)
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
