// 지점 발주(SO, Sales) — 지금은 발주 제출(SO-API-01, SO-05 화면)만.
// 목록 · 상세 · 승인 · 출고 · 도착 · 취소는 그 화면(SO-04 · 01 · 02 · 03 · 06)을 만들 때 여기에 더함.
// Sales 상세 API 명세가 아직 없어 요청 · 응답 필드 이름은 백엔드 요구사항(FR-SO-01 · 02)의 항목에 이름만 붙인 가정
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { http } from './http'

export type SalesOrderUrgency = 'NORMAL' | 'URGENT' // 주문 한 건에 하나, 기본 NORMAL(FR-SO-02 · AC-15)

// 상세 명세 대기 — 가정: 필드 이름(handoff 7장 신다솔 ①). 수령 창고 · 출고 창고는 보내지 않음 —
// 서버가 로그인 소속(지점)과 그 지점의 담당 본사 창고로 정함(FR-SO-01 · 08)
export type CreateSalesOrderBody = {
    desiredArrivalDate: string // 도착 희망일 yyyy-MM-dd — 필수, 서울 기준 오늘 ~ 60일 뒤(FR-SO-02)
    urgency: SalesOrderUrgency
    memo: string | null // 최대 500자, 비우면 null
    lines: { sku: string; quantity: number }[] // 1~100줄, 활성 SKU · 양의 정수 · 중복 SKU 금지
}

// 명세는 '201, 주문번호와 REQUESTED'까지만 — 화면은 받은 번호로 SO-02 상세로 가서 나머지는 상세 조회로 받음.
// 상세 명세 대기 — 가정: 필드 이름(handoff 7장 신다솔 ②)
export type CreateSalesOrderResult = {
    soNumber: string
    status: 'REQUESTED'
}

// 목록 · 상세 키는 그 화면을 만들 때 더함. 지금은 제출 뒤 무효화할 뿌리만
export const salesOrderKeys = {
    all: ['salesOrders'] as const,
}

export const salesOrdersApi = {
    create: (body: CreateSalesOrderBody) => http.post<CreateSalesOrderResult>('/api/sales-orders', body).then((res) => res.data),
}

// 발주 제출 — 다시 보내지 않음(queryClient 기본값: 처리 요청 재시도 없음). 같은 요청의 중복 반영을 막는 장치가 명세에 없어
// 응답만 잃었을 때 다시 보내면 주문이 두 건 생길 수 있음(handoff 5장 SO-05 ②).
// 성공하면 발주 캐시 전체를 오래된 것으로 — 목록(SO-04)에 새 주문이 보이게. 재고 키는 그대로: 제출은 재고를 바꾸지 않음
// (출고 때 본사 차감 · 도착 때 지점 가산 — AC-17)
export function useCreateSalesOrder() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: salesOrdersApi.create,
        onSuccess: () => queryClient.invalidateQueries({ queryKey: salesOrderKeys.all }),
    })
}
