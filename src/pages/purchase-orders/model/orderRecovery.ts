// 구매 주문(PO)의 주문별 복구 상태. 저장소와 훅은 features/order-recovery(발주와 같이 씀, #79), 여기는 PO만의 설정:
// 결과 확인에 쓰는 상세 받기, 결과가 나오면 다시 받을 목록과 숫자, 처리별 처리 전과 처리 뒤 상태, 토스트 문구.
// 고정 본문(같은 입고일로만 다시 보내기)과 재고 화면 다시 받기는 입고 커밋에서 더함
import { createOrderRecovery, type OrderRecovery } from '@/features/order-recovery'
import { cancelPurchaseOrderRefetches, purchaseOrderKeys, useFetchPurchaseOrder, type PurchaseOrderStatus } from '@/shared/api'
import { ACTION_DONE_STATUSES, ACTION_FROM_STATUS, actionDoneMessage, actionNotDoneMessage, type PurchaseOrderAction } from './purchaseOrderActions'

export const usePurchaseOrderRecovery = createOrderRecovery<PurchaseOrderAction, PurchaseOrderStatus>({
    useFetchOrder: useFetchPurchaseOrder,
    detailKey: purchaseOrderKeys.detail,
    // 진행 중인 목록, 숫자 조회를 끊고 같은 틱에 새로(발주 설정과 같은 이유: 끊기를 기다리면 그사이 렌더에서 '못 받음' 띠가 깜빡임).
    // 상세는 결과 확인이 방금 받음
    refreshLists: (queryClient) => {
        void cancelPurchaseOrderRefetches(queryClient)
        void queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.lists })
        void queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.summary })
    },
    fromStatus: ACTION_FROM_STATUS,
    doneStatuses: ACTION_DONE_STATUSES,
    doneMessage: actionDoneMessage,
    notDoneMessage: actionNotDoneMessage,
})

export type PurchaseOrderRecovery = OrderRecovery<PurchaseOrderAction>
