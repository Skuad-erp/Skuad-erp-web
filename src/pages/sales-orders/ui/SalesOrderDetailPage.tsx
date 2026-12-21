// SO-02 발주 요청 상세. 본사와 지점이 같은 화면을 쓰고 안내와 버튼만 다름
// 승인, 거절, 취소는 여기서 확인 모달로 보내고 출고와 도착 확인은 그 화면으로 이동
import { useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { RecoveryNotice } from '@/features/order-recovery'
import { ApiError, useSalesOrder, useWarehouseName, type SalesOrderDetail } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { codeMeta, formatDateTime, formatNumber, personCell } from '@/shared/lib'
import { Button, Card, DetailLoading, InfoCell, InfoGrid, InfoLine, Notice, StatusDot } from '@/shared/ui'
import { ACTION_LABEL, actionsFor, actionTargetOf, type DetailAction } from '../model/salesOrderActions'
import {
    DIFFERENCE_REASON_LABEL,
    formatDateWithWeekday,
    formatLeadTime,
    labelOf,
    REJECT_REASON_LABEL,
    shortageRowsFromDetails,
    shortageRowsOf,
    SHIP_TARGET_HOURS,
    shipLeadTimeOf,
    summaryOf,
    URGENCY_LABEL,
    type ShortageRow,
} from '../model/salesOrderDetail'
import { useOrderRecovery } from '../model/orderRecovery'
import { useRunOrderAction } from '../model/useRunOrderAction'
import { OrderHeader, OrderLoadFailed, OrderNotFound } from './detailParts'
import { OrderActionDialogs } from './OrderActionDialogs'
import { SalesOrderLinesCard } from './SalesOrderLinesCard'
import { ShortageTable } from './ShortageTable'

// 주소의 번호를 key로 둠. 상세에서 상세로 바로 옮기면 앞 주문의 모달과 거절 양식 상태가 남아서
// 이어져야 하는 결과 확인 상태는 주문별 복구 상태에 따로 둠
export function SalesOrderDetailPage() {
    const { soNumber = '' } = useParams()
    return <SalesOrderDetailView key={soNumber} soNumber={soNumber} />
}

function SalesOrderDetailView({ soNumber }: { soNumber: string }) {
    const user = useAuthStore((s) => s.user)
    const order = useSalesOrder(soNumber)
    const navigate = useNavigate()
    // 잠금은 이 상세를 받은 시각으로 판단(목록에서 처리했어도 새로 받기 전까지는 잠금)
    const recovery = useOrderRecovery(
        {
            dataUpdatedAt: order.dataUpdatedAt,
            isError: order.isError,
            isFetching: order.isFetching,
            refetch: order.refetch,
        },
        soNumber,
    )
    const [dialog, setDialog] = useState<DetailAction | null>(null)
    // 열 때마다 바꿔 새 양식으로 시작(그때의 부족 여부로 사유를 미리 고름)
    const [rejectKey, setRejectKey] = useState(0)
    const warehouseName = useWarehouseName()

    // 승인 직전 재고 부족이면 다시 받은 상세로 띠와 잠금을 그림. 다시 받기가 실패하면 서버가 준 부족 목록으로
    const { run, pending } = useRunOrderAction(recovery, {
        close: () => setDialog(null),
        onRefused: (error) => {
            if (error.code === 'STOCK_INSUFFICIENT' && order.data) recovery.holdConflict(soNumber, shortageRowsFromDetails(error.details, order.data.lines))
            return undefined
        },
    })

    if (!user) return null // RequireAuth 안쪽이라 오지 않음
    const isHq = user.tenancyType === 'HQ'

    // 부족 줄은 본사가 승인을 판단할 때만. 승인됨의 부족은 출고 화면이 다룸
    const lineShortages = order.data && isHq && order.data.status === 'REQUESTED' ? shortageRowsOf(order.data.lines) : []
    const fallbackRows = recovery.conflictOf(soNumber)
    const fallbackShortages = fallbackRows && order.data?.status === 'REQUESTED' ? fallbackRows : []
    const shortages = lineShortages.length > 0 ? lineShortages : fallbackShortages

    // 데이터를 먼저 봄. 다시 불러오기가 실패해도 보던 상세를 지우지 않으려고
    let body: ReactNode
    if (order.data) body = <DetailBody order={order.data} isHq={isHq} shortages={shortages} />
    // 없는 번호와 다른 지점 주문은 똑같이 숨김
    else if (order.error instanceof ApiError && order.error.status === 404) body = <OrderNotFound />
    else if (order.isError) body = <OrderLoadFailed onRetry={() => void order.refetch()} />
    else body = <DetailLoading />

    // 잠금은 결과를 모를 때와, 처리는 됐는데 바뀐 상태를 아직 못 받았을 때(버튼이 옛 상태 기준이라)
    const actions = order.data ? actionsFor(actionTargetOf(order.data), user) : null
    const locked = recovery.lockOf(soNumber) !== null

    const openReject = () => {
        setRejectKey((key) => key + 1)
        setDialog('reject')
    }

    // 창고 목록을 못 받으면 지점 이름 대신 코드
    const branchLabel = order.data ? warehouseName(order.data.toWarehouseCode) : ''

    return (
        <div className="flex flex-col gap-4 px-8 pt-7 pb-8">
            <OrderHeader soNumber={soNumber} status={order.data?.status} side={user.tenancyType} backTo="/sales-orders">
                {/* 부족 품목이 있으면 승인은 잠금 */}
                {actions?.reject && (
                    <Button variant="danger-outline" locked={locked} onClick={openReject} className="w-24">
                        거절
                    </Button>
                )}
                {actions?.approve && (
                    <Button locked={locked || shortages.length > 0} onClick={() => setDialog('approve')} className="w-24">
                        승인
                    </Button>
                )}
                {actions?.cancel && (
                    <Button variant="danger-outline" locked={locked} onClick={() => setDialog('cancel')}>
                        발주 취소
                    </Button>
                )}
                {/* state: 성공 뒤 상세로 돌아오게 */}
                {actions?.ship && (
                    <Button locked={locked} onClick={() => navigate(`/sales-orders/${soNumber}/ship`, { state: { from: 'detail' } })}>
                        출고 처리
                    </Button>
                )}
                {actions?.arrive && (
                    <Button locked={locked} onClick={() => navigate(`/sales-orders/${soNumber}/arrive`, { state: { from: 'detail' } })}>
                        도착 확인
                    </Button>
                )}
                {/* 새 번호로 접수되니 빈 양식으로 감 */}
                {actions?.reorder && (
                    <Button locked={locked} onClick={() => navigate('/sales-orders/new')}>
                        발주 요청 등록
                    </Button>
                )}
            </OrderHeader>
            {recovery.notices.map(({ orderNumber: key, lock }) => (
                <RecoveryNotice
                    key={key}
                    lock={lock}
                    actionLabel={ACTION_LABEL[lock.action]}
                    subject="발주"
                    retrying={order.isFetching}
                    onRetry={() => recovery.retry(key)}
                />
            ))}
            {body}

            {/* 모달은 상세가 있으면 늘 그려 둠 */}
            {order.data && (
                <OrderActionDialogs
                    dialog={dialog}
                    order={summaryOf(order.data)}
                    branchLabel={branchLabel}
                    hasShortage={shortages.length > 0}
                    rejectKey={rejectKey}
                    pending={pending}
                    onConfirm={(action) => run(action, soNumber)}
                    onClose={() => setDialog(null)}
                    onRejectUnknown={() => recovery.start(soNumber, 'reject')}
                    onRejectSucceeded={(refreshFrom) => recovery.succeed(soNumber, 'reject', refreshFrom)}
                />
            )}
        </div>
    )
}

function DetailBody({ order, isHq, shortages }: { order: SalesOrderDetail; isHq: boolean; shortages: readonly ShortageRow[] }) {
    return (
        <>
            <StatusNotice order={order} isHq={isHq} />
            {shortages.length > 0 && (
                <Notice tone="warning" title="재고가 부족한 품목이 있어 승인할 수 없습니다">
                    <p>거절한다면 사유는 &apos;재고 부족&apos;을 골라 주세요.</p>
                    <div className="mt-3 overflow-hidden rounded-md border border-divider">
                        <ShortageTable rows={shortages} />
                    </div>
                </Notice>
            )}
            <RequestInfoCard order={order} />
            {(order.status === 'SHIPPED' || order.status === 'RECEIVED') && <ShipmentCard order={order} isHq={isHq} />}
            <SalesOrderLinesCard order={order} isHq={isHq} />
        </>
    )
}

// 거절됨, 취소됨 띠. 다음 할 일 안내는 지점만([발주 요청 등록]이 지점 버튼이라)
// 거절, 취소한 사람과 시각은 명세에 없어 표시하지 않음
// TODO: 서버 상세에 canceledBy, canceledAt이 생겨 타입에는 있음. 표시할지는 명세 확인 뒤
function StatusNotice({ order, isHq }: { order: SalesOrderDetail; isHq: boolean }) {
    if (order.status === 'REJECTED' && order.rejectionReasonCode) {
        const { rejectionReasonCode, rejectionNote } = order
        return (
            <Notice tone="danger" title="본사에서 거절한 요청입니다">
                <p>
                    사유: <span className="text-body-strong text-text">{labelOf(REJECT_REASON_LABEL, rejectionReasonCode)}</span>
                    {rejectionNote && <span> — {rejectionNote}</span>}
                </p>
                {!isHq && <p className="mt-1">필요하면 [발주 요청 등록]으로 다시 요청해 주세요.</p>}
            </Notice>
        )
    }
    if (order.status === 'CANCELED') {
        return (
            <Notice tone="muted" title="지점에서 취소한 요청입니다">
                <p>재고는 바뀌지 않았습니다.</p>
                {!isHq && <p className="mt-1">필요하면 [발주 요청 등록]으로 다시 요청해 주세요.</p>}
            </Notice>
        )
    }
    return null
}

// 요청, 승인 담당자와 일시는 여기에 둠(처리 이력 카드 없음)
function RequestInfoCard({ order }: { order: SalesOrderDetail }) {
    // 지점과 출고 창고 모두 창고 코드라 같은 창고 목록에서 이름을 찾음(못 찾으면 코드)
    const warehouseName = useWarehouseName()
    const branchName = warehouseName(order.toWarehouseCode)
    const fromName = warehouseName(order.fromWarehouseCode)
    // 승인자 뒤에 승인 일시(PO 상세 확정자와 같음). 시드 주문은 일시가 없어 승인일
    const requester = personCell(order.requestedBy, order.requesterName)
    const approver = personCell(order.approvedBy, order.approvedByName, [
        order.approvedAt ? formatDateTime(order.approvedAt) : order.approvedDate,
    ])
    return (
        <Card title="요청 정보">
            <InfoGrid>
                <InfoCell label="요청 지점" value={branchName} meta={codeMeta(branchName, order.toWarehouseCode)} />
                <InfoCell label="요청자" value={requester.value} meta={requester.meta} />
                {/* 시드 주문은 날짜만(시각을 지어내지 않음) */}
                <InfoCell
                    label="요청일"
                    value={order.requestedAt ? formatDateTime(order.requestedAt) : order.requestedDate}
                    meta={order.requestedAt ? undefined : '시드 주문은 요청 시각 없음'}
                />
                <InfoCell
                    label="도착 희망일"
                    value={order.requestedDeliveryDate ?? '—'}
                    meta={order.requestedDeliveryDate ? undefined : '시드 주문은 희망일 없음'}
                />
                <InfoCell label="긴급도" value={URGENCY_LABEL[order.urgency]} />
                <InfoCell label="출고 창고 · 지점 담당 창고" value={fromName} meta={codeMeta(fromName, order.fromWarehouseCode)} />
                {/* 거절됨은 승인자 없음, 취소됨은 승인한 사람 그대로 */}
                <InfoCell label="승인자" value={approver.value} meta={approver.meta} />
                <InfoCell label="총 금액 (원)" value={<span className="text-heading">{formatNumber(order.totalAmount)}</span>} />
            </InfoGrid>
            <InfoLine label="메모">{order.note ?? '—'}</InfoLine>
        </Card>
    )
}

// 출고와 도착 카드(출고됨부터). 차이가 있으면 차이 사유와 메모 줄을 더함
function ShipmentCard({ order, isHq }: { order: SalesOrderDetail; isHq: boolean }) {
    const fromName = useWarehouseName()(order.fromWarehouseCode)
    const pendingMeta = order.status === 'SHIPPED' ? '도착 확인하면 기록' : undefined
    // 담당자 뒤에 처리 일시(업무일인 출고일, 도착일과 따로). 시드 주문은 일시가 없어 사번까지만
    const shipper = personCell(order.shippedBy, order.shippedByName, [order.shippedAt && formatDateTime(order.shippedAt)])
    const receiver = personCell(order.receivedBy, order.receivedByName, [order.receivedAt && formatDateTime(order.receivedAt)])
    const { arrivalDifferenceReasonCode, arrivalDifferenceNote } = order
    return (
        <Card title="출고 · 도착" hint={shipmentHint(order, isHq, fromName)}>
            <InfoGrid>
                <InfoCell label="출고일" value={order.shippedDate ? formatDateWithWeekday(order.shippedDate) : '—'} />
                <InfoCell label="출고 담당" value={shipper.value} meta={shipper.meta} />
                <InfoCell label="도착일" value={order.receivedDate ? formatDateWithWeekday(order.receivedDate) : '—'} meta={pendingMeta} />
                <InfoCell label="도착 확인자" value={receiver.value} meta={receiver.meta ?? pendingMeta} />
            </InfoGrid>
            <LeadTimeLine order={order} />
            {arrivalDifferenceReasonCode && (
                <InfoLine label="차이 사유">
                    <span className="text-body-strong text-warning">{labelOf(DIFFERENCE_REASON_LABEL, arrivalDifferenceReasonCode)}</span>
                    {arrivalDifferenceNote && <span className="ml-2">{arrivalDifferenceNote}</span>}
                </InfoLine>
            )}
        </Card>
    )
}

// KPI 1 처리 시간(요청부터 출고 처리까지)과 목표 안 여부. 출고 처리 시각은 여기서만 보임(위 격자는 업무일인 출고일)
function LeadTimeLine({ order }: { order: SalesOrderDetail }) {
    const { requestedAt, shippedAt } = order
    const lead = shipLeadTimeOf(requestedAt, shippedAt)
    return (
        <InfoLine label="처리 시간">
            {lead && requestedAt && shippedAt ? (
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-body-strong">{formatLeadTime(lead.minutes)}</span>
                    <StatusDot tone={lead.withinTarget ? 'success' : 'warning'}>
                        {SHIP_TARGET_HOURS}시간 {lead.withinTarget ? '이내' : '초과'}
                    </StatusDot>
                    <span className="text-caption text-text-secondary">
                        요청 {formatDateTime(requestedAt)}부터 출고 처리 {formatDateTime(shippedAt)}까지
                    </span>
                </span>
            ) : (
                // 시드 주문은 날짜만 있어 KPI 표본에서 뺌(백엔드 요구사항 2.3)
                <span className="text-text-secondary">— 요청이나 출고 처리 시각이 없는 시드 주문이라 계산에서 제외</span>
            )}
        </InfoLine>
    )
}

// 카드 오른쪽 안내. 단위가 섞이면 합이 안 돼서 수량은 넣지 않음
function shipmentHint(order: SalesOrderDetail, isHq: boolean, fromName: string) {
    if (order.status === 'SHIPPED') {
        return isHq
            ? `출고 시 ${fromName} 재고에서 차감`
            : '도착 확인 시 받은 수량만 지점 재고에 반영'
    }
    return isHq ? '도착 차이는 본사 재고로 돌아오지 않음' : '받은 수량만 지점 재고에 반영'
}
