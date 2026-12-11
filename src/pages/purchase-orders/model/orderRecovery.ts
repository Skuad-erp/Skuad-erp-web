// 구매 주문(PO)의 주문별 복구 상태. 저장소와 훅은 features/order-recovery(발주와 같이 씀, #79), 여기는 PO만의 설정:
// 결과 확인에 쓰는 상세 받기, 결과가 나오면 다시 받을 목록과 숫자, 입고(재고를 바꾸는 처리)의 재고 화면,
// 처리별 처리 전과 처리 뒤 상태, 토스트 문구, 고정 본문(입고)의 모양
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

// 결과를 모른 처리의 본문: 다시 보낼 때 같은 입고일과 줄로만(명세 PO-03 입고 모달). 지금은 입고 하나지만 발주와 같은 모양
// (action으로 어느 처리의 본문인지 가림)으로 둬서 화면이 '입고 본문일 때만' 읽는 코드가 발주와 같음
export type FixedBody = { action: 'receive'; body: ReceivePurchaseOrderBody }

export const usePurchaseOrderRecovery = createOrderRecovery<PurchaseOrderAction, PurchaseOrderStatus, FixedBody>({
    useFetchOrder: useFetchPurchaseOrder,
    detailKey: purchaseOrderKeys.detail,
    // 진행 중인 목록, 숫자 조회를 끊고 같은 틱에 새로(발주 설정과 같은 이유: 끊기를 기다리면 그사이 렌더에서 '못 받음' 띠가 깜빡임).
    // 상세는 결과 확인이 방금 받음
    refreshLists: (queryClient) => {
        void cancelPurchaseOrderRefetches(queryClient)
        void queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.lists })
        void queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.summary })
    },
    // 재고 화면(IV-01 목록, 숫자, 패널, 단건)을 다시 받게 함. 처음 여는 재고 화면의 조회는 무효화가 끊지 않고 이어받으므로 먼저 끊음(발주 설정과 같음)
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
