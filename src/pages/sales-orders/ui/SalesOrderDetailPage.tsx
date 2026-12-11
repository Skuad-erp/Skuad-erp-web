// SO-02 발주 요청 상세 — 본사 · 지점이 같은 주소, 같은 화면 하나(요청 정보 · 출고 · 도착 칸 · 품목 표는 지점 화면과 같고
// 다른 건 카드 오른쪽 안내와 버튼뿐 — 화면 명세 SO-02). 목록(SO-01 · 04)처럼 둘로 나누지 않음(12/9 설계).
// 화면 상태 4가지: 불러오는 중 · 내용 · 찾을 수 없음(404 — 없는 번호와 다른 지점 주문을 똑같이) · 조회 실패(CM-10).
// 처리 버튼(승인, 거절, 지점 취소)은 여기서 확인 모달을 거쳐 보내고(#59), 출고 처리와 도착 확인은 그 화면으로 이동
import { useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { RecoveryNotice } from '@/features/order-recovery'
import { ApiError, useSalesOrder, useTenancyName, type SalesOrderDetail } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { formatDateTime, formatNumber } from '@/shared/lib'
import { Button, Card, DetailLoading, InfoCell, InfoGrid, InfoLine, Notice } from '@/shared/ui'
import { ACTION_LABEL, actionsFor, actionTargetOf, type DetailAction } from '../model/salesOrderActions'
import {
    DIFFERENCE_REASON_LABEL,
    formatDateWithWeekday,
    fromWarehouseLabel,
    labelOf,
    personCell,
    REJECT_REASON_LABEL,
    shortageRowsFromDetails,
    shortageRowsOf,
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

// 주소의 번호를 key로 본문을 새로 만듦. 같은 라우트 안에서 다른 주문으로 바로 옮기면(브라우저 방문 기록으로 상세에서 상세로)
// React는 컴포넌트를 그대로 두어, 앞 주문의 화면 상태(열린 모달, 거절 양식)가 다음 주문에 남음(PR #65 리뷰 3차).
// 다른 안: 상태마다 주문 번호를 넣어 거르기 — 모달 상태마다 해야 해서 안 고름. 결과 확인, 처리했지만 못 받음, 재고 부족 대체 줄은
// 화면을 다시 만들어도 이어지게 주문별 복구 상태(model/orderRecovery)에 둠(#62, 리뷰 4차)
export function SalesOrderDetailPage() {
    const { soNumber = '' } = useParams()
    return <SalesOrderDetailView key={soNumber} soNumber={soNumber} />
}

function SalesOrderDetailView({ soNumber }: { soNumber: string }) {
    const user = useAuthStore((s) => s.user)
    const order = useSalesOrder(soNumber)
    const navigate = useNavigate()
    // 이 주문만 — 잠금은 이 상세를 받은 시각으로 판단(목록에서 처리했어도 이 상세를 새로 받기 전까지는 잠금)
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
    // 거절 모달을 열 때마다 바꾸는 key — 새 양식으로 시작(지난번 입력 버림, 그때의 부족 여부로 사유를 미리 고름)
    const [rejectKey, setRejectKey] = useState(0)
    const tenancyName = useTenancyName(order.data?.toWarehouseCode ?? '')

    // 승인, 취소 보내기(목록 행 메뉴와 같음). 서버가 받지 않았을 때 더 할 일은 승인 직전 재고 부족뿐 — 다시 받은 상세로 띠와
    // [승인] 잠금을 그림. 다시 받기가 실패하면 서버가 준 부족 목록으로
    const { run, pending } = useRunOrderAction(recovery, {
        close: () => setDialog(null),
        onRefused: (error) => {
            if (error.code === 'STOCK_INSUFFICIENT' && order.data) recovery.holdConflict(soNumber, shortageRowsFromDetails(error.details, order.data.lines))
            return undefined
        },
    })

    if (!user) return null // RequireAuth 안쪽이라 오지 않음
    const isHq = user.tenancyType === 'HQ'

    // 부족 줄 — 본사가 승인을 판단할 때만(요청됨). 승인됨의 부족은 SO-03 출고 화면이 다룸
    const lineShortages = order.data && isHq && order.data.status === 'REQUESTED' ? shortageRowsOf(order.data.lines) : []
    // 승인 409 뒤 상세를 다시 받지 못했을 때만 쓰는 부족 줄(12/9 설계 결정 1). 상세를 새로 받으면 그 상세로 그림
    const fallbackRows = recovery.conflictOf(soNumber)
    const fallbackShortages = fallbackRows && order.data?.status === 'REQUESTED' ? fallbackRows : []
    const shortages = lineShortages.length > 0 ? lineShortages : fallbackShortages

    // 데이터 → 오류 → 로딩 순 — 다시 불러오기가 실패해도 보던 상세를 지우지 않음(목록 DataTable과 같은 기준)
    let body: ReactNode
    if (order.data) body = <DetailBody order={order.data} isHq={isHq} shortages={shortages} />
    // 없는 번호, 다른 지점 주문 — 있는지 숨김(공통 규칙 404)
    else if (order.error instanceof ApiError && order.error.status === 404) body = <OrderNotFound />
    else if (order.isError) body = <OrderLoadFailed onRetry={() => void order.refetch()} />
    else body = <DetailLoading />

    // 버튼은 다시 불러온 상태 + 권한으로만(12/2). 잠금은 이 주문에 보낸 요청의 결과를 모를 때(CM-08), 처리는 됐는데
    // 바뀐 상태를 아직 못 받았을 때(화면의 버튼이 옛 상태 기준이라, PR #65 리뷰 1차), 재고 부족 승인뿐
    const actions = order.data ? actionsFor(actionTargetOf(order.data), user) : null
    const locked = recovery.lockOf(soNumber) !== null

    const openReject = () => {
        setRejectKey((key) => key + 1)
        setDialog('reject')
    }

    // 확인 모달 대상 줄(CM-04 1줄) — 소속 목록을 못 받으면 지점 이름 대신 코드(목록 SO-01과 같음)
    const branchLabel = order.data && tenancyName && tenancyName !== '—' ? tenancyName : (order.data?.toWarehouseCode ?? '')

    return (
        <div className="flex flex-col gap-4 px-8 pt-7 pb-8">
            <OrderHeader soNumber={soNumber} status={order.data?.status} backTo="/sales-orders">
                {/* Figma SO-02 머리: [거절](흰 바탕, 빨간 글자) 다음 [승인](맨 오른쪽, 부족 품목이 있으면 회색 잠금) */}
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
                {/* state: 출고 성공 뒤 SO-03이 뒤로 돌아오게(useReturnToDetail) */}
                {actions?.ship && (
                    <Button locked={locked} onClick={() => navigate(`/sales-orders/${soNumber}/ship`, { state: { from: 'detail' } })}>
                        출고 처리
                    </Button>
                )}
                {/* state: 도착 확인 성공 뒤 SO-06이 뒤로 돌아오게(출고 처리와 같음) */}
                {actions?.arrive && (
                    <Button locked={locked} onClick={() => navigate(`/sales-orders/${soNumber}/arrive`, { state: { from: 'detail' } })}>
                        도착 확인
                    </Button>
                )}
                {/* 새 번호로 접수되고 이 요청은 거절됨, 취소됨으로 남음(FR-SO-07, AC-11) — 빈 양식으로 감 */}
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

            {/* 모달은 상세가 있으면 늘 그려 둠(OrderActionDialogs 머리 주석) */}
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
                    <p>가용 재고는 화면을 연 때 값이며, 승인할 때 서버가 다시 확인합니다. 거절한다면 사유는 &apos;재고 부족&apos;을 골라 주세요.</p>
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

// 거절됨(빨강) · 취소됨(회색) 띠 — 맨 위(화면 명세 SO-02 지점). 다음 할 일은 지점만([발주 요청 등록]이 지점 버튼이라).
// 거절, 취소한 사람과 시각은 상세 응답에 준다는 명세가 없어 표시하지 않음(12/2). 서버 main 상세에 canceledBy, canceledAt이
// 생겨 타입에는 넣었고, 표시는 따로 이슈
function StatusNotice({ order, isHq }: { order: SalesOrderDetail; isHq: boolean }) {
    if (order.status === 'REJECTED' && order.rejectionReasonCode) {
        const { rejectionReasonCode, rejectionNote } = order
        return (
            <Notice tone="danger" title="본사에서 거절한 요청입니다">
                <p>
                    사유: <span className="text-body-strong text-text">{labelOf(REJECT_REASON_LABEL, rejectionReasonCode)}</span>
                    {rejectionNote && <span> — {rejectionNote}</span>}
                </p>
                {!isHq && <p className="mt-1">필요하면 [발주 요청 등록]으로 다시 요청해 주세요. 새 번호로 접수되고 이 요청은 거절됨으로 남습니다.</p>}
            </Notice>
        )
    }
    if (order.status === 'CANCELED') {
        return (
            <Notice tone="muted" title="지점에서 취소한 요청입니다">
                <p>승인 뒤 출고 전에 취소되어 재고는 바뀌지 않았습니다.</p>
                {!isHq && <p className="mt-1">필요하면 [발주 요청 등록]으로 다시 요청해 주세요. 새 번호로 접수되고 이 요청은 취소됨으로 남습니다.</p>}
            </Notice>
        )
    }
    return null
}

// '요청 정보' 카드 — 4칸 × 2줄 + 메모(Figma "SO-02 상태 · 본사 · 출고됨"). 요청 · 승인 담당자와 일시는 여기에(처리 이력 카드 없음)
function RequestInfoCard({ order }: { order: SalesOrderDetail }) {
    const branchName = useTenancyName(order.toWarehouseCode)
    // 담당자는 사번 문자열, 이름과 직급은 오면 씀(personCell). 요청자 보조 글자는 직급, 승인자는 승인일을 덧붙임(전과 같음)
    const requester = personCell(order.requestedBy, order.requestedByName, [order.requestedByPosition])
    const approver = personCell(order.approvedBy, order.approvedByName, [order.approvedDate])
    return (
        <Card title="요청 정보">
            <InfoGrid>
                {/* 소속 목록을 못 받으면 이름 대신 코드(목록 SO-01과 같음) */}
                <InfoCell
                    label="요청 지점"
                    value={branchName && branchName !== '—' ? branchName : order.toWarehouseCode}
                    meta={order.toWarehouseCode}
                />
                <InfoCell label="요청자" value={requester.value} meta={requester.meta} />
                {/* 시드 주문은 날짜만(D-11 — 시각을 지어내지 않음) */}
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
                {/* 이름이 없으면(확인 대기, 신다솔 ⑬) 코드만 값으로 — 보조 글자에 같은 코드를 또 쓰지 않음 */}
                <InfoCell
                    label="출고 창고 · 지점 담당 창고"
                    value={fromWarehouseLabel(order)}
                    meta={order.fromWarehouseName ? order.fromWarehouseCode : undefined}
                />
                {/* 거절됨은 승인자 없음 "—", 취소됨은 승인한 사람 그대로(화면 명세 SO-02 지점) */}
                <InfoCell label="승인자" value={approver.value} meta={approver.meta} />
                <InfoCell label="총 금액" value={<span className="text-heading">₩{formatNumber(order.totalAmount)}</span>} />
            </InfoGrid>
            <InfoLine label="메모">{order.note ?? '—'}</InfoLine>
        </Card>
    )
}

// '출고 · 도착' 칸 — 출고됨부터(화면 명세 SO-02). 출고됨은 도착일 · 도착 확인자를 "—"로 두고 '도착 확인하면 기록',
// 도착완료는 차이가 있으면 차이 사유 · 메모 줄. 오른쪽 안내만 본사 · 지점이 다름
function ShipmentCard({ order, isHq }: { order: SalesOrderDetail; isHq: boolean }) {
    const pendingMeta = order.status === 'SHIPPED' ? '도착 확인하면 기록' : undefined
    const shipper = personCell(order.shippedBy, order.shippedByName)
    const receiver = personCell(order.receivedBy, order.receivedByName)
    const { arrivalDifferenceReasonCode, arrivalDifferenceNote } = order
    return (
        <Card title="출고 · 도착" hint={shipmentHint(order, isHq)}>
            <InfoGrid>
                <InfoCell label="출고일" value={order.shippedDate ? formatDateWithWeekday(order.shippedDate) : '—'} />
                <InfoCell label="출고 담당" value={shipper.value} meta={shipper.meta} />
                <InfoCell label="도착일" value={order.receivedDate ? formatDateWithWeekday(order.receivedDate) : '—'} meta={pendingMeta} />
                <InfoCell label="도착 확인자" value={receiver.value} meta={receiver.meta ?? pendingMeta} />
            </InfoGrid>
            {arrivalDifferenceReasonCode && (
                <InfoLine label="차이 사유">
                    <span className="text-body-strong text-warning">{labelOf(DIFFERENCE_REASON_LABEL, arrivalDifferenceReasonCode)}</span>
                    {arrivalDifferenceNote && <span className="ml-2">{arrivalDifferenceNote}</span>}
                </InfoLine>
            )}
        </Card>
    )
}

// 카드 오른쪽 안내 — 본사 출고됨은 Figma 문구에서 수량만 뺌(단위가 섞이면 합이 안 됨), 나머지는 화면 명세 뜻대로 웹이 정함(결정 ④)
function shipmentHint(order: SalesOrderDetail, isHq: boolean) {
    if (order.status === 'SHIPPED') {
        return isHq
            ? `출고 때 ${fromWarehouseLabel(order)} 재고에서 빠졌어요 · 지점이 도착 확인하면 받은 수량만 지점 재고에 더해져요`
            : '도착 확인 전에는 지점 재고가 그대로예요 · 확인하면 받은 수량만 지점 재고에 더해져요'
    }
    // 도착완료 — 도착 차이는 본사 재고로 돌아오지 않음(AC-17)
    return isHq ? '도착 차이는 본사 재고로 돌아오지 않아요' : '받은 수량만 지점 재고에 더해졌어요'
}
