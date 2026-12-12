// PO-03 구매 주문 상세(본사 세 역할): 머리(번호, 상태, 상태별 버튼) + 처리 결과 띠 + 주문 정보 카드 + 주문 품목 카드.
// SO-02 상세와 같은 틀(설계 3-2). 화면 상태 4가지: 불러오는 중, 내용, 찾을 수 없음(404), 조회 실패(CM-10).
// 확정과 취소는 확인 모달을 거쳐 보내고(SO-02 승인, 취소와 같은 흐름), 입고는 입고 모달(ReceiveModal), 수정은 PO-02 수정 모드로 이동
import { useEffect, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { RecoveryNotice } from '@/features/order-recovery'
import { ApiError, usePurchaseOrder, type PurchaseOrderDetail } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { formatDateTime, formatNumber, seoulToday } from '@/shared/lib'
import { Button, Card, DetailLoading, InfoCell, InfoGrid, InfoLine, UnitChip } from '@/shared/ui'
import { usePurchaseOrderRecovery } from '../model/orderRecovery'
import { ACTION_LABEL, actionsFor, type PurchaseOrderAction } from '../model/purchaseOrderActions'
import { delayedDaysOf, useWarehouseName } from '../model/purchaseOrderDetail'
import { useRunPurchaseOrderAction } from '../model/useRunPurchaseOrderAction'
import { PurchaseOrderHeader, PurchaseOrderLoadFailed, PurchaseOrderNotFound } from './detailParts'
import { PurchaseOrderActionDialogs } from './PurchaseOrderActionDialogs'
import { ReceiveModal } from './ReceiveModal'

// 주소의 번호를 key로 본문을 새로 만듦: 방문 기록으로 상세에서 다른 상세로 바로 옮기면 React가 컴포넌트를 그대로 두어
// 앞 주문의 화면 상태(열린 모달)가 다음 주문에 남음(SO-02와 같은 이유, PR #65 리뷰). 결과 확인과 잠금은 화면을 다시 만들어도
// 이어지게 주문별 복구 상태(model/orderRecovery)에 둠
export function PurchaseOrderDetailPage() {
    const { poNumber = '' } = useParams()
    return <PurchaseOrderDetailView key={poNumber} poNumber={poNumber} />
}

function PurchaseOrderDetailView({ poNumber }: { poNumber: string }) {
    const user = useAuthStore((s) => s.user)
    const order = usePurchaseOrder(poNumber)
    const navigate = useNavigate()
    // 이 주문만: 잠금은 이 상세를 받은 시각으로 판단(목록에서 처리했어도 이 상세를 새로 받기 전까지는 잠금, SO-02와 같음)
    const recovery = usePurchaseOrderRecovery(
        {
            dataUpdatedAt: order.dataUpdatedAt,
            isError: order.isError,
            isFetching: order.isFetching,
            refetch: order.refetch,
        },
        poNumber,
    )
    const [dialog, setDialog] = useState<PurchaseOrderAction | null>(null)
    // 입고 모달을 열 때마다 바꾸는 key: 새 양식으로 시작(지난번 입력 버림, 그때의 고정 입고일을 읽음)
    const [receiveKey, setReceiveKey] = useState(0)
    const { run, pending } = useRunPurchaseOrderAction(recovery, () => setDialog(null))

    // 목록 행 메뉴 '입고 처리'로 왔는지(history state { receive: true }, 설계 5장 ⑦). 처음 그릴 때 한 번 읽어 두고 기록의 state는 바로 지움:
    // 새로고침이나 뒤로, 앞으로 가기로 이 기록에 다시 와도 모달이 또 열리지 않게. 다른 안: 주소 쿼리 ?receive=1(새로고침, 주소 공유 때 또 열림)
    const location = useLocation()
    const [receiveRequested, setReceiveRequested] = useState(() => isReceiveRequest(location.state))
    useEffect(() => {
        if (isReceiveRequest(location.state)) void navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
    }, [location, navigate])

    if (!user) return null // RequireAuth 안쪽이라 오지 않음

    const openReceive = () => {
        setReceiveKey((key) => key + 1)
        setDialog('receive')
    }

    // 상세를 받은 첫 그리기에서 한 번만 판단: 입고할 수 있고(확정, 권한) 잠금이 없으면 모달을 엶. 아니면(그사이 입고됨, 결과 확인 중) 버림.
    // effect가 아니라 그리는 중에 상태를 고침(React 문서 '이전 렌더의 정보 저장하기'): effect에서 고치면 한 번 닫힌 채 그린 뒤 다시 그려서
    if (receiveRequested && order.data) {
        setReceiveRequested(false)
        if (actionsFor(order.data.status, user).receive && recovery.lockOf(poNumber) === null) openReceive()
    }

    // 데이터 → 오류 → 로딩 순: 다시 불러오기가 실패해도 보던 상세를 지우지 않음(SO-02, 목록 DataTable과 같은 기준).
    // 404면 shared/api가 캐시를 null로 비워 여기서 '찾을 수 없음'
    let body: ReactNode
    if (order.data) body = <DetailBody order={order.data} />
    else if (order.error instanceof ApiError && order.error.status === 404) body = <PurchaseOrderNotFound />
    else if (order.isError) body = <PurchaseOrderLoadFailed onRetry={() => void order.refetch()} />
    else body = <DetailLoading />

    // 버튼은 다시 불러온 상태 + 권한으로만(12/2). 잠금은 이 주문에 보낸 요청의 결과를 모를 때(CM-08)와, 처리는 됐는데 바뀐 상태를
    // 아직 못 받았을 때(화면의 버튼이 옛 상태 기준이라, SO-02와 같음)
    const actions = order.data ? actionsFor(order.data.status, user) : null
    const locked = recovery.lockOf(poNumber) !== null

    return (
        <div className="flex flex-col gap-4 px-8 pt-7 pb-8">
            <PurchaseOrderHeader poNumber={poNumber} status={order.data?.status} backTo="/purchase-orders">
                {/* 순서는 SO-02처럼 되돌릴 수 없는 처리(빨간 글자)가 왼쪽, 주 처리가 맨 오른쪽(설계 3-2: 취소, 수정, 확정).
                    글자는 '주문 취소': 모달의 닫기 버튼과 PO-02의 [취소](나가기)와 헷갈리지 않게(SO-02 '발주 취소'와 같은 이유) */}
                {actions?.cancel && (
                    <Button variant="danger-outline" locked={locked} onClick={() => setDialog('cancel')}>
                        주문 취소
                    </Button>
                )}
                {/* PO-02 수정 모드(설계 3-4). 상세에서 왔다고 알려(state.from) 저장 뒤, [취소] 때 뒤로 돌아오게: 상세로 바꿔 열면 기록에 상세가
                    두 번 남아 상세의 뒤로가 한 번 헛돎(SO-02 → SO-03 출고 처리와 같은 이유, useReturnToDetail) */}
                {actions?.edit && (
                    <Button
                        variant="secondary"
                        locked={locked}
                        onClick={() => navigate(`/purchase-orders/${poNumber}/edit`, { state: { from: 'detail' } })}
                        className="w-24"
                    >
                        수정
                    </Button>
                )}
                {actions?.confirm && (
                    <Button locked={locked} onClick={() => setDialog('confirm')} className="w-24">
                        확정
                    </Button>
                )}
                {actions?.receive && (
                    <Button locked={locked} onClick={openReceive}>
                        입고 처리
                    </Button>
                )}
            </PurchaseOrderHeader>
            {recovery.notices.map(({ orderNumber: key, lock }) => (
                <RecoveryNotice
                    key={key}
                    lock={lock}
                    actionLabel={ACTION_LABEL[lock.action]}
                    subject="구매 주문"
                    retrying={order.isFetching}
                    onRetry={() => recovery.retry(key)}
                />
            ))}
            {body}

            {/* 모달은 상세가 있으면 늘 그려 둠(PurchaseOrderActionDialogs 머리 주석) */}
            {order.data && (
                <>
                    <PurchaseOrderActionDialogs
                        dialog={dialog}
                        order={{ ...order.data, lineCount: order.data.lines.length }}
                        pending={pending}
                        onConfirm={(action) => run(action, poNumber)}
                        onClose={() => setDialog(null)}
                    />
                    <ReceiveModal
                        key={receiveKey}
                        open={dialog === 'receive'}
                        order={order.data}
                        recovery={recovery}
                        onClose={() => setDialog(null)}
                    />
                </>
            )}
        </div>
    )
}

// 목록 행 메뉴가 넘긴 '입고 모달 열기' 요청인지(history state는 아무 값이나 올 수 있어 모양을 확인)
const isReceiveRequest = (state: unknown) => (state as { receive?: unknown } | null)?.receive === true

function DetailBody({ order }: { order: PurchaseOrderDetail }) {
    return (
        <>
            <OrderInfoCard order={order} />
            <LinesCard order={order} />
        </>
    )
}

// '주문 정보' 카드: 4칸 x 2줄 + 메모(설계 3-2, SO-02 요청 정보와 같은 꼴). 작성, 확정, 입고 담당자와 일시도 여기에(처리 이력 카드 없음, 명세 PO-03).
// 담당자는 사번만(상세에 이름 칸이 없음, 설계 2장)
function OrderInfoCard({ order }: { order: PurchaseOrderDetail }) {
    const warehouseName = useWarehouseName(order.targetWarehouseCode) // 못 찾으면 코드만(설계 5장 ⑨)
    const delayedDays = delayedDaysOf(order, seoulToday())
    return (
        <Card title="주문 정보">
            <InfoGrid>
                {/* 공급사 이름은 주문할 때 저장한 이름, 코드는 지금 공급사 코드(설계 2장) */}
                <InfoCell label="공급사" value={order.vendorName} meta={order.vendorCode} />
                <InfoCell
                    label="납품 창고"
                    value={warehouseName ?? order.targetWarehouseCode}
                    meta={warehouseName ? order.targetWarehouseCode : undefined}
                />
                {/* 지연이면 빨간 글자와 며칠 지났는지(목록의 '지연'과 같은 기준) */}
                <InfoCell
                    label="도착 예정일"
                    value={
                        delayedDays > 0 ? (
                            <span className="text-danger">
                                {order.expectedArrivalDate} <span className="text-label">지연 {formatNumber(delayedDays)}일</span>
                            </span>
                        ) : (
                            (order.expectedArrivalDate ?? '—')
                        )
                    }
                />
                {/* 실제 입고일(업무일)은 입고 완료만 있음 */}
                <InfoCell label="실제 입고일" value={order.receivedDate ?? '—'} />
                {/* 일시가 없으면(실제 서버의 시드 주문, handoff 7장 신다솔 ⑧) 사번만 */}
                <InfoCell label="작성" value={order.createdBy} meta={order.createdAt ? formatDateTime(order.createdAt) : undefined} />
                {/* 시드 주문은 확정 시각 없이 확정일만 있어서 그 날짜를(D-11, 시각을 지어내지 않음) */}
                <InfoCell
                    label="확정"
                    value={order.confirmedBy ?? '—'}
                    meta={order.confirmedAt ? formatDateTime(order.confirmedAt) : (order.confirmedDate ?? undefined)}
                />
                <InfoCell label="입고" value={order.receivedBy ?? '—'} meta={order.receivedAt ? formatDateTime(order.receivedAt) : undefined} />
                <InfoCell label="총금액" value={<span className="text-heading">₩{formatNumber(order.totalAmount)}</span>} />
            </InfoGrid>
            {/* 메모는 여러 줄일 수 있어 줄바꿈을 그대로 보임 */}
            <InfoLine label="메모">
                <span className="whitespace-pre-line">{order.note ?? '—'}</span>
            </InfoLine>
        </Card>
    )
}

// '주문 품목' 카드: 부품(이름, SKU), 단위, 단가, 주문 수량, 입고 수량, 금액(설계 3-2). 표 모양은 SO-02 요청 품목 카드와 같음.
// 입고 수량은 입고 완료일 때만 값(서버는 입고 전에도 0을 줘서, 0과 '아직 안 들어옴'이 섞이지 않게 "—")
function LinesCard({ order }: { order: PurchaseOrderDetail }) {
    const received = order.status === 'RECEIVED'
    return (
        <Card title="주문 품목" badge={`${order.lines.length}품목`}>
            <table className="w-full table-fixed border-collapse">
                <colgroup>
                    <col />
                    <col className="w-20" />
                    <col className="w-32" />
                    <col className="w-28" />
                    <col className="w-28" />
                    <col className="w-36" />
                </colgroup>
                <thead className="bg-surface-subtle text-caption text-text-secondary">
                    <tr className="h-9">
                        <th scope="col" className="pl-6 text-left font-normal">
                            부품
                        </th>
                        <th scope="col" className="text-center font-normal">
                            단위
                        </th>
                        <th scope="col" className="text-right font-normal">
                            단가 (원)
                        </th>
                        <th scope="col" className="text-right font-normal">
                            주문 수량
                        </th>
                        <th scope="col" className="text-right font-normal">
                            입고 수량
                        </th>
                        <th scope="col" className="pr-6 text-right font-normal">
                            금액 (원)
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {order.lines.map((line) => (
                        <tr key={line.lineNo} className="h-14 border-b border-divider">
                            <td className="truncate pl-6">
                                <p className="truncate text-body-strong text-text">{line.itemName}</p>
                                <p className="truncate text-caption text-text-secondary">{line.sku}</p>
                            </td>
                            <td className="text-center">
                                <UnitChip unit={line.unit} />
                            </td>
                            {/* 단가는 주문할 때 저장한 값(AC-06) */}
                            <td className="text-right text-body text-text">{formatNumber(line.unitPrice)}</td>
                            <td className="text-right text-body-strong text-text">{formatNumber(line.orderedQuantity)}</td>
                            <td className="text-right text-body text-text">
                                {received ? formatNumber(line.receivedQuantity) : <span className="text-text-hint">—</span>}
                            </td>
                            <td className="pr-6 text-right text-body-strong text-text">₩{formatNumber(line.lineAmount)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            {/* 아래 줄: 품목 수와 총금액(SO-02 품목 카드 아래 줄과 같은 자리) */}
            <div className="flex h-12 items-center justify-between px-6">
                <p className="text-caption text-text-secondary">총 {order.lines.length}품목</p>
                <p className="flex items-baseline gap-2">
                    <span className="text-caption text-text-secondary">총금액</span>
                    <span className="text-heading text-text">₩{formatNumber(order.totalAmount)}</span>
                </p>
            </div>
        </Card>
    )
}
