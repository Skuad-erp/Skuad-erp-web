// 목록 행 메뉴의 처리(#62) — SO-01(본사)과 SO-04(지점)가 같이 씀. 메뉴 항목, 처리 결과 띠, 처리 모달을 한 곳에서 만들어
// 두 목록은 놓을 자리만 정함. 상세(SO-02)와 같은 규칙(actionsFor), 같은 모달과 문구(OrderActionDialogs), 같은 복구 상태(orderRecovery)
// - 메뉴: 상세 / 일반 / 구분선 / 위험(화면 명세 목록 표 공통 7). 결과를 모르거나 처리 전 데이터인 줄은 '상세'만 — 회색으로 잠근 항목을
//   두지 않음(메뉴는 할 수 있는 것만 보임, 같은 공통 7)
// - 승인 직전 재고 부족(409): 서버 문구 토스트 + [상세](12/9 설계 결정 ③). 목록 줄에는 품목별 가용 재고가 없어 부족 목록은 상세에서 봄
// - 거절 모달은 '재고 부족'을 미리 고르지 않음 — 목록은 가용 재고를 모름(상세는 부족 품목이 보이면 미리 고름)
// 다른 안: 행 메뉴에서 상세로 보내 처리(모달 없이) — 명세가 행 메뉴에 승인, 거절, 취소를 둬서 안 고름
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
    view: RecoveryView // 지금 보이는 목록 조회 — 잠금은 이 목록을 받은 시각으로 판단
    user: AuthUser | null
    // 줄의 요청 지점. 코드는 처리 권한 판단(actionsFor), 이름은 모달 대상 줄. 목록 줄에 지점이 없을 수 있어(확인 대기, 신다솔 ⑫)
    // 목록이 정함: SO-04는 서버가 자기 지점 주문만 줘서 늘 자기 지점, SO-01은 줄 값(없으면 둘 다 undefined)
    branchOf: (row: SalesOrderRow) => { code: string | undefined; label: string | undefined }
}

export function useOrderRowActions({ view, user, branchOf }: Options): {
    menuItems: (row: SalesOrderRow) => RowMenuItem[]
    notices: ReactNode
    dialogs: ReactNode
} {
    const navigate = useNavigate()
    const recovery = useOrderRecovery(view)
    const [dialog, setDialog] = useState<DetailAction | null>(null)
    // 모달을 연 줄 — 닫은 뒤에도 남겨 둠(닫히는 모달이 DOM에서 빠지지 않게, OrderActionDialogs 머리 주석)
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

    // 표 위 띠 — 상세와 같은 띠에 요청번호를 붙여 어느 주문인지(#62 설계). 여러 주문이면 쌓이되 높이를 192px로 막고 띠 영역 안에서
    // 스크롤함. 띠 하나가 다 보이고 다음 띠가 조금 보여 더 있는 걸 알림. 막지 않으면 띠가 늘수록 표만 줄어 줄이 0개가 되고 페이지
    // 전체가 스크롤됨(목록 표 공통 3 '표 본문만 스크롤'과 어긋남, PR #67 리뷰). 다른 안: max-h-64(띠 둘이 다 보임) — 표가 한 줄쯤 더 줄어듦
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
