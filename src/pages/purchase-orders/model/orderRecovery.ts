// 구매 주문(PO)의 복구 설정. 저장소와 훅은 features/order-recovery에 있음
import { createOrderRecovery, type OrderRecovery } from '@/features/order-recovery'
import {
    cancelPurchaseOrderRefetches,
    purchaseOrderKeys,
    stockKeys,
    useFetchPurchaseOrder,
    type PurchaseOrderStatus,
    type ReceivePurchaseOrderBody,
} from '@/shared/api'
import {
    ACTION_DONE_STATUSES,
    ACTION_FROM_STATUS,
    actionDoneMessage,
    actionNotDoneMessage,
    changesStock,
    type PurchaseOrderAction,
} from './purchaseOrderActions'

// 결과를 모른 입고의 본문. 다시 보낼 때 같은 입고일과 줄로만 보냄
export type FixedBody = { action: 'receive'; body: ReceivePurchaseOrderBody }

export const usePurchaseOrderRecovery = createOrderRecovery<PurchaseOrderAction, PurchaseOrderStatus, FixedBody>({
    useFetchOrder: useFetchPurchaseOrder,
    detailKey: purchaseOrderKeys.detail,
    // 진행 중인 목록, 숫자 조회를 끊고 같은 틱에 새로 받음(끊기를 기다리면 그사이 '못 받음' 띠가 깜빡임)
    refreshLists: (queryClient) => {
        void cancelPurchaseOrderRefetches(queryClient)
        void queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.lists })
        void queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.summary })
    },
    // 재고 화면을 다시 받게 함. 처음 여는 재고 화면 조회는 무효화가 끊지 않고 이어받아서 먼저 끊음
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

export type PurchaseOrderRecovery = OrderRecovery<PurchaseOrderAction, FixedBody>
