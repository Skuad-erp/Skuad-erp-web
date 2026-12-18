// 발주 요청(SO)의 결과 모름 복구 설정. 공통 저장소와 훅은 features/order-recovery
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

// 결과를 모른 처리의 본문. action으로 body 모양이 좁혀짐
export type FixedBody = { action: 'ship'; body: ShipSalesOrderBody } | { action: 'arrive'; body: ArriveSalesOrderBody }

export const useOrderRecovery = createOrderRecovery<OrderAction, SalesOrderStatus, FixedBody, ShortageRow[]>({
    useFetchOrder: useFetchSalesOrder,
    detailKey: salesOrderKeys.detail,
    // 진행 중인 목록, 숫자 조회는 끊고 같은 틱에 새로 받음. 끊기를 기다리면 그사이 '못 받음' 띠가 잠깐 그려짐
    // 상세는 결과 확인이 방금 받아서 뺌
    refreshLists: (queryClient) => {
        void cancelSalesOrderRefetches(queryClient)
        void queryClient.invalidateQueries({ queryKey: salesOrderKeys.lists })
        void queryClient.invalidateQueries({ queryKey: salesOrderKeys.summary })
    },
    // 처음 여는 재고 화면 조회는 무효화가 끊지 않고 이어받아서 먼저 끊음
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
