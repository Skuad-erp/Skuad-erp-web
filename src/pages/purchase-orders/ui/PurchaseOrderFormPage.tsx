// PO-02 구매 등록(/purchase-orders/new)과 수정(/purchase-orders/:poNumber/edit). 수정은 임시저장일 때만 양식, 아니면 안내
import { useState, type ReactNode } from 'react'
import { useParams } from 'react-router'
import { ApiError, usePurchaseOrder, type PurchaseOrderDetail } from '@/shared/api'
import { Button, DetailLoading, StateMessage } from '@/shared/ui'
import { useReturnToDetail } from '@/shared/lib'
import { usePurchaseOrderRecovery } from '../model/orderRecovery'
import { ACTION_LABEL } from '../model/purchaseOrderActions'
import { PURCHASE_ORDER_STATUS_LABEL } from '../model/purchaseOrderList'
import { PurchaseOrderHeader, PurchaseOrderLoadFailed, PurchaseOrderNotFound } from './detailParts'
import { PurchaseOrderFormView } from './PurchaseOrderFormView'

export function PurchaseOrderFormPage() {
    const { poNumber } = useParams()
    // 번호가 바뀌면 새로 만듦: 앞 주문의 양식과 붙잡은 상세가 다음 주문에 남지 않게
    if (poNumber) return <PurchaseOrderEditView key={poNumber} poNumber={poNumber} />
    return <PurchaseOrderFormView />
}

function PurchaseOrderEditView({ poNumber }: { poNumber: string }) {
    const order = usePurchaseOrder(poNumber)
    // 결과를 모르는 처리가 있으면 주소로 직접 와도 양식을 열지 않음(열면 저장 뒤 확정까지 다시 보낼 수 있어서).
    // 잠금이 풀리면 그때 엶. 양식이 열린 동안 걸리는 잠금은 자기 [확정]뿐이라 여는 순간만 봄
    const recovery = usePurchaseOrderRecovery(
        { dataUpdatedAt: order.dataUpdatedAt, isError: order.isError, isFetching: order.isFetching, refetch: order.refetch },
        poNumber,
    )
    const lock = recovery.lockOf(poNumber)
    // 연 순간의 상세를 붙잡아 한 번 채우고 그 version으로 저장. 그사이 바뀌었으면 저장할 때 서버가 409로 알려 줌.
    // 받는 중이거나 다시 받기가 실패했으면 붙잡지 않음(옛 version이나 캐시에 남은 옛 상세로 양식이 열리지 않게)
    const [opened, setOpened] = useState<PurchaseOrderDetail | null>(null)
    if (opened === null && order.data && !order.isFetching && !order.isError && lock === null) setOpened(order.data)

    if (opened?.status === 'DRAFT') return <PurchaseOrderFormView order={opened} />

    let body: ReactNode
    if (opened)
        body = (
            <EditBlocked
                poNumber={poNumber}
                title="임시저장 주문만 고칠 수 있습니다"
                description={`지금 상태는 ${PURCHASE_ORDER_STATUS_LABEL[opened.status]}입니다. 확정한 뒤에는 품목과 수량을 고칠 수 없습니다.`}
            />
        )
    // 바뀐 상태를 아직 못 받은 잠금(stale)은 받는 중이면 곧 풀려서 불러오는 중으로 둠
    else if (lock && (lock.kind !== 'stale' || !order.isFetching))
        body = (
            <EditBlocked
                poNumber={poNumber}
                title="지금은 고칠 수 없습니다"
                description={
                    lock.kind === 'stale'
                        ? `${ACTION_LABEL[lock.action]} 처리가 반영됐지만 바뀐 상태를 아직 받지 못했습니다. 주문 상세에서 다시 불러와 주세요.`
                        : `앞서 보낸 ${ACTION_LABEL[lock.action]} 요청의 결과를 아직 확인하지 못했습니다. 주문 상세에서 결과를 확인해 주세요.`
                }
            />
        )
    // 없는 번호: shared/api가 캐시를 null로 비우고 404 오류
    else if (order.error instanceof ApiError && order.error.status === 404) body = <PurchaseOrderNotFound />
    else if (order.isError) body = <PurchaseOrderLoadFailed onRetry={() => void order.refetch()} />
    else body = <DetailLoading />

    return (
        <div className="flex flex-col gap-4 px-8 pt-7 pb-8">
            <PurchaseOrderHeader poNumber={poNumber} status={opened?.status} page="주문 수정" backTo={`/purchase-orders/${poNumber}`} />
            {body}
        </div>
    )
}

// 양식 대신 안내와 [주문 상세]: 임시저장이 아닌 주문과 처리 결과를 아직 모르는 주문. 문구는 명세에 없어 정함
function EditBlocked({ poNumber, title, description }: { poNumber: string; title: string; description: string }) {
    const returnToDetail = useReturnToDetail(`/purchase-orders/${poNumber}`)
    return (
        <StateMessage
            title={title}
            description={description}
            action={
                <Button variant="secondary" onClick={returnToDetail} className="w-30">
                    주문 상세
                </Button>
            }
        />
    )
}
