// 발주 요청(SO)의 주문별 복구 상태 — 저장소와 훅은 features/order-recovery(#62에서 만들고 #79에서 PO와 같이 쓰려고 옮김).
// 여기는 SO만의 것: 결과 확인에 쓰는 상세 받기, 결과가 나오면 다시 받을 목록과 숫자, 재고를 바꾸는 처리(출고, 도착)의 재고 화면,
// 처리별 처리 전과 처리 뒤 상태, 토스트 문구, 고정 본문(출고, 도착)과 대신 보여 줄 재고 부족 줄의 모양
import { createOrderRecovery, type OrderRecovery } from '@/features/order-recovery'
import {
    cancelSalesOrderRefetches,
    salesOrderKeys,
    stockKeys,
    useFetchSalesOrder,
    type ArriveSalesOrderBody,
    type SalesOrderStatus,
    type ShipSalesOrderBody,
} from '@/shared/api'
import {
    ACTION_DONE_STATUSES,
    ACTION_FROM_STATUS,
    actionDoneMessage,
    actionNotDoneMessage,
    changesStock,
    type OrderAction,
} from './salesOrderActions'
import type { ShortageRow } from './salesOrderDetail'

// 결과를 모른 처리의 본문 — action으로 어느 처리의 본문인지 가림(합집합 타입이라 action을 보면 body 모양이 좁혀짐)
export type FixedBody = { action: 'ship'; body: ShipSalesOrderBody } | { action: 'arrive'; body: ArriveSalesOrderBody }

export const useOrderRecovery = createOrderRecovery<OrderAction, SalesOrderStatus, FixedBody, ShortageRow[]>({
    useFetchOrder: useFetchSalesOrder,
    detailKey: salesOrderKeys.detail,
    // 진행 중인 목록, 숫자 조회는 끊고 같은 틱에 새로(cancelSalesOrderRefetches 주석 — 끊기가 바로 반영돼 무효화가 새 조회를
    // 시작함). 끊기를 기다리면 그사이 렌더에서 목록이 받는 중이 아니라 '못 받음' 띠가 잠깐 그려짐(#62 리뷰). 상세는 결과 확인이 방금 받음
    refreshLists: (queryClient) => {
        void cancelSalesOrderRefetches(queryClient)
        void queryClient.invalidateQueries({ queryKey: salesOrderKeys.lists })
        void queryClient.invalidateQueries({ queryKey: salesOrderKeys.summary })
    },
    // 재고 화면(IV-01 목록, 숫자, 패널, 단건)을 다시 받게 함. 처음 여는 재고 화면의 조회는 데이터가 없어 무효화가 끊지 않고
    // 이어받으므로 먼저 끊음(처리 훅의 alsoRefresh와 같은 이유)
    refreshAfterDone: (queryClient, action) => {
        if (!changesStock(action)) return
        void queryClient.cancelQueries({ queryKey: stockKeys.all })
        void queryClient.invalidateQueries({ queryKey: stockKeys.all })
    },
    fromStatus: ACTION_FROM_STATUS,
    doneStatuses: ACTION_DONE_STATUSES,
    doneMessage: actionDoneMessage,
    notDoneMessage: actionNotDoneMessage,
})

export type SalesOrderRecovery = OrderRecovery<OrderAction, FixedBody, ShortageRow[]>
