// 목록(PO-01) 행 메뉴의 처리: 메뉴 항목, 처리 결과 띠, 확인 모달을 한 곳에서 만들어 목록은 놓을 자리만 정함
// (발주 useOrderRowActions와 같은 꼴). 상세(PO-03)와 같은 규칙(actionsFor), 같은 모달과 문구, 같은 복구 상태
// - 메뉴: 상세 / 일반 / 구분선 / 위험(화면 명세 목록 표 공통 7). 결과를 모르거나 처리 전 데이터인 줄은 '상세'만
//   (회색으로 잠근 항목을 두지 않음, 같은 공통 7)
// - 입고 처리: 상세(PO-03)로 가며 history state { receive: true }를 넘기고, 상세가 받은 상태를 보고 입고 모달을 한 번 엶(설계 5장 ⑦).
//   목록에서 바로 모달을 열지 않는 이유: 목록 줄에는 품목이 없어 상세를 또 받아야 하고, 입고 뒤 바뀐 주문을 상세에서 바로 확인함
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { RecoveryNotice, type RecoveryView } from '@/features/order-recovery'
import type { PurchaseOrderRow } from '@/shared/api'
import type { AuthUser } from '@/shared/auth'
import type { RowMenuItem } from '@/shared/ui'
import { usePurchaseOrderRecovery } from '../model/orderRecovery'
import { ACTION_LABEL, actionsFor, ROW_ACTION_LABEL, rowActionsOf, type DialogAction, type RowAction } from '../model/purchaseOrderActions'
import { useRunPurchaseOrderAction } from '../model/useRunPurchaseOrderAction'
import { PurchaseOrderActionDialogs } from './PurchaseOrderActionDialogs'

type Options = {
    view: RecoveryView // 지금 보이는 목록 조회: 잠금은 이 목록을 받은 시각으로 판단
    user: AuthUser | null
}

export function usePurchaseOrderRowActions({ view, user }: Options): {
    menuItems: (row: PurchaseOrderRow) => RowMenuItem[]
    notices: ReactNode
    dialogs: ReactNode
} {
    const navigate = useNavigate()
    const recovery = usePurchaseOrderRecovery(view)
    const [dialog, setDialog] = useState<DialogAction | null>(null)
    // 모달을 연 줄: 닫은 뒤에도 남겨 둠(닫히는 모달이 DOM에서 빠지지 않게)
    const [target, setTarget] = useState<PurchaseOrderRow | null>(null)
    const { run, pending } = useRunPurchaseOrderAction(recovery, () => setDialog(null))

    const select = (action: RowAction, row: PurchaseOrderRow) => {
        if (action === 'receive') {
            navigate(`/purchase-orders/${row.poNumber}`, { state: { receive: true } })
            return
        }
        setTarget(row)
        setDialog(action)
    }

    const menuItems = (row: PurchaseOrderRow): RowMenuItem[] => {
        const detail: RowMenuItem = { label: '상세', onSelect: () => navigate(`/purchase-orders/${row.poNumber}`) }
        if (!user || recovery.lockOf(row.poNumber)) return [detail]
        const { general, danger } = rowActionsOf(actionsFor(row.status, user))
        return [
            detail,
            ...general.map((action) => ({ label: ROW_ACTION_LABEL[action], onSelect: () => select(action, row) })),
            ...danger.map((action, i) => ({
                label: ROW_ACTION_LABEL[action],
                danger: true,
                dividerBefore: i === 0,
                onSelect: () => select(action, row),
            })),
        ]
    }

    // 표 위 띠: 상세와 같은 띠에 주문번호를 붙여 어느 주문인지. 여러 개면 높이를 막고 띠 영역 안에서 스크롤(발주 목록과 같은 이유:
    // 막지 않으면 띠가 늘수록 표만 줄어듦, PR #67 리뷰)
    const notices = recovery.notices.length > 0 && (
        <div className="flex max-h-48 shrink-0 flex-col gap-2 overflow-y-auto">
            {recovery.notices.map(({ orderNumber, lock }) => (
                <RecoveryNotice
                    key={orderNumber}
                    lock={lock}
                    actionLabel={ACTION_LABEL[lock.action]}
                    subject="구매 주문"
                    orderNumber={orderNumber}
                    retrying={view.isFetching}
                    onRetry={() => recovery.retry(orderNumber)}
                />
            ))}
        </div>
    )

    const dialogs = target && (
        <PurchaseOrderActionDialogs
            dialog={dialog}
            order={target}
            pending={pending}
            onConfirm={(action) => run(action, target.poNumber)}
            onClose={() => setDialog(null)}
        />
    )

    return { menuItems, notices, dialogs }
}
