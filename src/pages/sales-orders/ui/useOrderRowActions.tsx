// 목록 행 메뉴의 처리. 메뉴 항목, 결과 띠, 처리 모달을 여기서 만들고 두 목록은 놓을 자리만 정함
// 결과를 모르는 줄은 '상세'만 보임. 목록은 가용 재고를 몰라 재고 부족은 토스트의 [상세]로 넘김
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { RecoveryNotice, type RecoveryView } from '@/features/order-recovery'
import type { SalesOrderRow } from '@/shared/api'
import type { AuthUser } from '@/shared/auth'
import type { RowMenuItem } from '@/shared/ui'
import { useOrderRecovery } from '../model/orderRecovery'
import { ACTION_LABEL, actionsFor, ROW_ACTION_LABEL, rowActionsOf, type DetailAction, type RowAction } from '../model/salesOrderActions'
import { useRunOrderAction } from '../model/useRunOrderAction'
import { OrderActionDialogs } from './OrderActionDialogs'

type Options = {
    view: RecoveryView // 잠금은 이 목록을 받은 시각으로 판단
    user: AuthUser | null
    // 코드는 권한 판단에, 이름은 모달 대상 줄에 씀. 이름 찾는 곳이 목록마다 달라 목록이 정함
    branchOf: (row: SalesOrderRow) => { code: string; label: string }
}

export function useOrderRowActions({ view, user, branchOf }: Options): {
    menuItems: (row: SalesOrderRow) => RowMenuItem[]
    notices: ReactNode
    dialogs: ReactNode
} {
    const navigate = useNavigate()
    const recovery = useOrderRecovery(view)
    const [dialog, setDialog] = useState<DetailAction | null>(null)
    // 모달을 연 줄. 닫은 뒤에도 남겨 둠(닫히는 모달이 DOM에서 빠지지 않게)
    const [target, setTarget] = useState<SalesOrderRow | null>(null)
    const [rejectKey, setRejectKey] = useState(0)
    const { run, pending } = useRunOrderAction(recovery, {
        close: () => setDialog(null),
        onRefused: (error, soNumber) =>
            error.code === 'STOCK_INSUFFICIENT' ? { label: '상세', onClick: () => navigate(`/sales-orders/${soNumber}`) } : undefined,
    })

    const select = (action: RowAction, row: SalesOrderRow) => {
        if (action === 'ship') navigate(`/sales-orders/${row.soNumber}/ship`)
        else if (action === 'arrive') navigate(`/sales-orders/${row.soNumber}/arrive`)
        else {
            setTarget(row)
            if (action === 'reject') setRejectKey((key) => key + 1) // 새 양식으로 시작
            setDialog(action)
        }
    }

    const menuItems = (row: SalesOrderRow): RowMenuItem[] => {
        const detail: RowMenuItem = { label: '상세', onSelect: () => navigate(`/sales-orders/${row.soNumber}`) }
        if (!user || recovery.lockOf(row.soNumber)) return [detail]
        const target = { status: row.status, branchCode: branchOf(row).code, requesterEmployeeNumber: row.requesterEmployeeNumber }
        const { general, danger } = rowActionsOf(actionsFor(target, user))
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

    // 띠가 여러 개면 높이를 막고 띠 영역 안에서 스크롤함. 막지 않으면 표만 줄어 페이지 전체가 스크롤됨
    const notices = recovery.notices.length > 0 && (
        <div className="flex max-h-48 shrink-0 flex-col gap-2 overflow-y-auto">
            {recovery.notices.map(({ orderNumber, lock }) => (
                <RecoveryNotice
                    key={orderNumber}
                    lock={lock}
                    actionLabel={ACTION_LABEL[lock.action]}
                    subject="발주"
                    orderNumber={orderNumber}
                    retrying={view.isFetching}
                    onRetry={() => recovery.retry(orderNumber)}
                />
            ))}
        </div>
    )

    const dialogs = target && (
        <OrderActionDialogs
            dialog={dialog}
            order={target}
            branchLabel={branchOf(target).label}
            hasShortage={false}
            rejectKey={rejectKey}
            pending={pending}
            onConfirm={(action) => run(action, target.soNumber)}
            onClose={() => setDialog(null)}
            onRejectUnknown={() => recovery.start(target.soNumber, 'reject')}
            onRejectSucceeded={(refreshFrom) => recovery.succeed(target.soNumber, 'reject', refreshFrom)}
        />
    )

    return { menuItems, notices, dialogs }
}
