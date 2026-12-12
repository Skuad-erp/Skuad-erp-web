// PO-02 구매 등록(/purchase-orders/new)과 수정(/purchase-orders/:poNumber/edit): 화면 명세 PO-02, 설계 docs/designs/po-purchase-orders.md 3-4.
// 등록은 빈 양식, 수정은 상세를 받아 임시저장일 때만 양식(PurchaseOrderFormView), 아니면 안내.
// 수정의 화면 상태는 PO-03과 같음: 불러오는 중, 내용, 찾을 수 없음(404), 조회 실패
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
    // 번호가 바뀌면 새로 만듦: 앞 주문의 양식과 붙잡은 상세가 다음 주문에 남지 않게(PO-03과 같은 이유)
    if (poNumber) return <PurchaseOrderEditView key={poNumber} poNumber={poNumber} />
    return <PurchaseOrderFormView />
}

function PurchaseOrderEditView({ poNumber }: { poNumber: string }) {
    const order = usePurchaseOrder(poNumber)
    // 이 주문에 보낸 처리의 결과를 모르면(CM-08) PO-03은 [수정]을 잠금. 주소를 직접 넣거나 앞으로 가기로 와도 같게 양식을 열지 않음:
    // 열면 저장 뒤 확정까지 다시 보낼 수 있어서(PR #86 리뷰). 잠금 판단은 PO-03과 같이 이 상세를 받은 시각으로.
    // 확인 못 한 채 나갔다 온 것이면 이 훅이 결과 확인을 다시 시작하고, 끝나 잠금이 풀리면 그때 엶(임시저장이면 양식, 아니면 안내).
    // 잠금은 이 탭의 처리만 걸고, 양식이 열린 동안 걸리는 것은 양식 자신의 [확정]뿐(그때는 상세로 옮겨 감)이라 여는 순간만 봄
    const recovery = usePurchaseOrderRecovery(
        { dataUpdatedAt: order.dataUpdatedAt, isError: order.isError, isFetching: order.isFetching, refetch: order.refetch },
        poNumber,
    )
    const lock = recovery.lockOf(poNumber)
    // 연 순간의 상세를 붙잡음: 양식은 그 값으로 한 번 채우고 그 version으로 저장. 쓰는 동안 상세를 다시 받아도(창 포커스, 다른 화면의 무효화)
    // 양식을 갈아엎거나 '고칠 수 없음'으로 바꾸지 않음. 그사이 다른 저장, 확정, 취소가 있었으면 저장할 때 서버가 409로 알려 줌.
    // 받는 중(캐시가 오래돼 다시 받는 중 포함)에는 붙잡지 않음: 옛 version으로 열면 저장이 409가 됨.
    // 다시 받기가 실패했을 때도 붙잡지 않음: 캐시에 남은 옛 상세(그사이 확정됐을 수 있음)로 양식이 열리지 않게, 아래 '불러오지 못함'과
    // [다시 시도]를 보임(PR #86 2차 리뷰, #93). 다시 받으면 그때 엶.
    // effect가 아니라 그리는 중에 상태를 고침(PO-03 입고 모달 열기와 같은 방식, React 문서 '이전 렌더의 정보 저장하기')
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
    // 처리는 됐는데 바뀐 상태를 아직 못 받은 잠금(stale)은 받는 중이면 곧 풀려서 불러오는 중으로 둠(PO-03 띠와 같은 기준)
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
    // 없는 번호: shared/api가 캐시를 null로 비우고 404 오류(PO-03과 같음)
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

// 양식 대신 안내와 [주문 상세](설계 3-4, SO-06의 '출고됨이 아님'과 같은 꼴): 임시저장이 아닌 주문(주소를 직접 넣었거나, 상세를 본 뒤
// 다른 사람이 확정, 취소)과 처리 결과를 아직 모르는 주문. 문구는 명세에 없어 정함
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
