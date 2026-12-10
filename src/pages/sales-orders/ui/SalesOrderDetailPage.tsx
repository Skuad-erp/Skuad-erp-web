// SO-02 발주 요청 상세 — 본사 · 지점이 같은 주소, 같은 화면 하나(요청 정보 · 출고 · 도착 칸 · 품목 표는 지점 화면과 같고
// 다른 건 카드 오른쪽 안내와 버튼뿐 — 화면 명세 SO-02). 목록(SO-01 · 04)처럼 둘로 나누지 않음(12/9 설계).
// 화면 상태 4가지: 불러오는 중 · 내용 · 찾을 수 없음(404 — 없는 번호와 다른 지점 주문을 똑같이) · 조회 실패(CM-10).
// 처리 버튼(승인, 거절, 지점 취소)은 여기서 확인 모달을 거쳐 보내고(#59), 출고 처리와 도착 확인은 그 화면으로 이동
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { IconChevronLeft } from '@tabler/icons-react'
import {
    ApiError,
    useApproveSalesOrder,
    useCancelSalesOrder,
    useSalesOrder,
    useTenancyName,
    type SalesOrderDetail,
    type SalesOrderStatus,
} from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { formatNumber } from '@/shared/lib'
import { Button, ConfirmModal, StateMessage, StatusDot, useToast } from '@/shared/ui'
import { ACTION_LABEL, actionDoneMessage, actionsFor, type DetailAction } from '../model/salesOrderActions'
import {
    DIFFERENCE_REASON_LABEL,
    formatDateWithWeekday,
    labelOf,
    orderSummaryLine,
    personMeta,
    REJECT_REASON_LABEL,
    shortageRowsFromDetails,
    shortageRowsOf,
    totalAmountOf,
    URGENCY_LABEL,
    type ShortageRow,
} from '../model/salesOrderDetail'
import { SALES_ORDER_STATUS_LABEL, SALES_ORDER_STATUS_TONE } from '../model/salesOrderList'
import { isOutcomeUnknown, useOutcomeCheck, type OutcomeCheck } from '../model/useOutcomeCheck'
import { RejectModal } from './RejectModal'
import { SalesOrderLinesCard } from './SalesOrderLinesCard'
import { ShortageTable } from './ShortageTable'

// 주소의 번호를 key로 본문을 새로 만듦. 같은 라우트 안에서 다른 주문으로 바로 옮기면(브라우저 방문 기록으로 상세에서 상세로)
// React는 컴포넌트를 그대로 두어, 앞 주문의 화면 상태(결과 확인, 열린 모달, 부족 줄)가 다음 주문에 남음(PR #65 리뷰 3차).
// 다른 안: 상태마다 주문 번호를 넣어 거르기 — 결과 확인만 고쳐지고 모달 상태 등은 남아서 안 고름
export function SalesOrderDetailPage() {
    const { soNumber = '' } = useParams()
    return <SalesOrderDetailView key={soNumber} soNumber={soNumber} />
}

function SalesOrderDetailView({ soNumber }: { soNumber: string }) {
    const user = useAuthStore((s) => s.user)
    const order = useSalesOrder(soNumber)
    const navigate = useNavigate()
    const showToast = useToast()
    const approve = useApproveSalesOrder()
    const cancel = useCancelSalesOrder()
    const outcome = useOutcomeCheck(soNumber, order.dataUpdatedAt, order.refetch)
    const [dialog, setDialog] = useState<DetailAction | null>(null)
    // 거절 모달을 열 때마다 바꾸는 key — 새 양식으로 시작(지난번 입력 버림, 그때의 부족 여부로 사유를 미리 고름)
    const [rejectKey, setRejectKey] = useState(0)
    // 승인 409 뒤 상세를 다시 받지 못했을 때만 쓰는 부족 줄(12/9 설계 결정 1). 그 뒤 상세를 한 번이라도 새로 받으면
    // dataUpdatedAt이 바뀌어 버려짐 — 띠는 다시 받은 상세로 그리는 게 먼저
    const [stockConflict, setStockConflict] = useState<{ rows: ShortageRow[]; dataAt: number } | null>(null)
    const tenancyName = useTenancyName(order.data?.branchCode ?? '')

    if (!user) return null // RequireAuth 안쪽이라 오지 않음
    const isHq = user.tenancyType === 'HQ'

    // 부족 줄 — 본사가 승인을 판단할 때만(요청됨). 승인됨의 부족은 SO-03 출고 화면이 다룸
    const lineShortages = order.data && isHq && order.data.status === 'REQUESTED' ? shortageRowsOf(order.data.lines) : []
    const fallbackShortages =
        stockConflict && stockConflict.dataAt === order.dataUpdatedAt && order.data?.status === 'REQUESTED' ? stockConflict.rows : []
    const shortages = lineShortages.length > 0 ? lineShortages : fallbackShortages

    // 데이터 → 오류 → 로딩 순 — 다시 불러오기가 실패해도 보던 상세를 지우지 않음(목록 DataTable과 같은 기준)
    let body: ReactNode
    if (order.data) body = <DetailBody order={order.data} isHq={isHq} shortages={shortages} />
    else if (order.error instanceof ApiError && order.error.status === 404) {
        // 없는 번호 · 다른 지점 주문 — 있는지 숨김(공통 규칙 404). 문구는 웹이 정함(12/9 SO-02 결정 ④)
        body = (
            <StateMessage
                title="발주 요청을 찾을 수 없습니다"
                description="요청번호를 다시 확인해 주세요."
                action={
                    <Button variant="secondary" onClick={() => navigate('/sales-orders')} className="w-30">
                        발주 목록
                    </Button>
                }
            />
        )
    } else if (order.isError) {
        // 조회 실패를 '없음'으로 보이지 않게(CM-10)
        body = (
            <StateMessage
                tone="danger"
                title="발주 요청을 불러오지 못했습니다"
                description="데이터가 없는 것이 아니라 조회에 실패했습니다. 다시 시도해 주세요."
                action={
                    <Button variant="secondary" onClick={() => void order.refetch()} className="w-30">
                        다시 시도
                    </Button>
                }
            />
        )
    } else body = <LoadingBody />

    // 버튼은 다시 불러온 상태 + 권한으로만(12/2). 잠금은 이 화면이 보낸 요청의 결과를 모를 때(CM-08), 처리는 됐는데
    // 바뀐 상태를 아직 못 받았을 때(화면의 버튼이 옛 상태 기준이라, PR #65 리뷰 1차), 재고 부족 승인뿐
    const actions = order.data
        ? actionsFor(
              { status: order.data.status, branchCode: order.data.branchCode, requesterEmployeeNumber: order.data.requestedBy.employeeNumber },
              user,
          )
        : null
    const locked = outcome.check !== null || outcome.stale !== null

    // 처리 요청 실패(승인, 취소) — 모달을 닫고 알림(열린 동안은 토스트가 dim 아래에 가려짐). 재조회는 훅이 이미 걸어 둠
    const onActionError = (action: DetailAction, error: Error) => {
        setDialog(null)
        if (isOutcomeUnknown(error)) {
            outcome.start(action)
            return
        }
        if (!(error instanceof ApiError)) return // 코드 버그 — 콘솔에만
        // 정지, 비밀번호 변경 필요 — http 인터셉터가 로그인 화면이나 강제 변경 화면으로 옮김
        if (error.code === 'AUTH_ACCOUNT_SUSPENDED' || error.code === 'AUTH_PASSWORD_CHANGE_REQUIRED') return
        showToast({ message: error.message })
        // 승인 직전 재고 부족 — 다시 받은 상세로 띠와 [승인] 잠금을 그림. 다시 받기가 실패하면 서버가 준 부족 목록으로
        // (훅이 건 재조회를 이 refetch가 이어받아 결과를 기다림)
        if (error.code === 'STOCK_INSUFFICIENT' && order.data) {
            const rows = shortageRowsFromDetails(error.details, order.data.lines)
            void order.refetch().then((result) => {
                if (result.isError && rows.length > 0) setStockConflict({ rows, dataAt: result.dataUpdatedAt })
            })
        }
    }

    // 성공 — 훅이 상세를 다시 받은 뒤에 불림(모달은 그때까지 '처리 중…'), 바뀐 상태와 버튼이 그려진 채로 닫고 토스트.
    // 다시 받기가 실패했으면 옛 상태가 남아 있어, 버튼을 잠그고 [다시 확인]을 보임(PR #65 리뷰 1차, 2차 — useOutcomeCheck succeed)
    const run = (action: 'approve' | 'cancel') => {
        const mutation = action === 'approve' ? approve : cancel
        mutation.mutate(soNumber, {
            onSuccess: () => {
                setDialog(null)
                showToast({ message: actionDoneMessage(action, soNumber) })
                outcome.succeed(action)
            },
            onError: (error) => onActionError(action, error),
        })
    }

    const openReject = () => {
        setRejectKey((key) => key + 1)
        setDialog('reject')
    }

    // 확인 모달 대상 줄(CM-04 1줄) — 소속 목록을 못 받으면 지점 이름 대신 코드(목록 SO-01과 같음)
    const branchLabel = order.data && tenancyName && tenancyName !== '—' ? tenancyName : (order.data?.branchCode ?? '')
    const target = order.data ? orderSummaryLine(order.data, branchLabel) : ''

    return (
        <div className="flex flex-col gap-4 px-8 pt-7 pb-8">
            <DetailHeader soNumber={soNumber} status={order.data?.status}>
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
                {actions?.ship && (
                    <Button locked={locked} onClick={() => navigate(`/sales-orders/${soNumber}/ship`)}>
                        출고 처리
                    </Button>
                )}
                {actions?.arrive && (
                    <Button locked={locked} onClick={() => navigate(`/sales-orders/${soNumber}/arrive`)}>
                        도착 확인
                    </Button>
                )}
                {/* 새 번호로 접수되고 이 요청은 거절됨, 취소됨으로 남음(FR-SO-07, AC-11) — 빈 양식으로 감 */}
                {actions?.reorder && (
                    <Button locked={locked} onClick={() => navigate('/sales-orders/new')}>
                        발주 요청 등록
                    </Button>
                )}
            </DetailHeader>
            {outcome.check && <OutcomeNotice check={outcome.check} onRetry={outcome.retry} />}
            {outcome.stale && <StaleNotice action={outcome.stale} retrying={order.isFetching} onRetry={outcome.retry} />}
            {body}

            {/* 모달은 상세가 있으면 늘 그려 둠(열림은 dialog로) — 처리 뒤 다시 받은 상태로 버튼이 사라져도 열린 모달이
                DOM에서 빠지지 않게(빠지면 커서가 연 버튼으로 돌아가지 못함) */}
            {order.data && (
                <>
                    <ConfirmModal
                        open={dialog === 'approve'}
                        title="발주 요청 승인"
                        target={target}
                        result="승인하면 출고 대기로 바뀝니다. 재고는 출고할 때 빠집니다."
                        confirmLabel="승인"
                        pending={approve.isPending}
                        onConfirm={() => run('approve')}
                        onClose={() => setDialog(null)}
                    />
                    <RejectModal
                        key={rejectKey}
                        open={dialog === 'reject'}
                        order={order.data}
                        branchLabel={branchLabel}
                        hasShortage={shortages.length > 0}
                        onClose={() => setDialog(null)}
                        onUnknownOutcome={() => outcome.start('reject')}
                        onSucceeded={() => outcome.succeed('reject')}
                    />
                    <ConfirmModal
                        open={dialog === 'cancel'}
                        title="발주 요청 취소"
                        target={target}
                        result="취소하면 되돌릴 수 없습니다. 출고 전이라 재고는 바뀌지 않습니다."
                        confirmLabel="발주 취소"
                        tone="danger"
                        pending={cancel.isPending}
                        onConfirm={() => run('cancel')}
                        onClose={() => setDialog(null)}
                    />
                </>
            )}
        </div>
    )
}

// 처리 결과 확인 중(CM-08) 띠 — 머리 바로 아래. 확인이 끝나면 사라지고 결과는 토스트로(완료 또는 처리되지 않음).
// 다시 받기도 실패하면 잠금을 두고 [다시 확인] — 확인 전에 같은 요청을 다시 보내지 않게
function OutcomeNotice({ check, onRetry }: { check: OutcomeCheck; onRetry: () => void }) {
    const label = ACTION_LABEL[check.action]
    return (
        <div role="status">
            {check.failed ? (
                <Notice tone="warning" title="처리 결과를 확인하지 못했습니다">
                    <p>{label} 요청이 반영됐는지 아직 모릅니다. 연결 상태를 확인한 뒤 [다시 확인]을 눌러 주세요. 확인될 때까지 버튼을 잠가 둡니다.</p>
                    <Button variant="secondary" onClick={onRetry} className="mt-3 w-30">
                        다시 확인
                    </Button>
                </Notice>
            ) : (
                <Notice tone="warning" title="처리 결과를 확인하고 있습니다">
                    <p>{label} 요청의 응답을 받지 못해 발주 상태를 다시 불러오고 있습니다. 확인될 때까지 버튼을 잠가 둡니다.</p>
                </Notice>
            )}
        </div>
    )
}

// 처리는 됐는데 바뀐 상태를 못 받음(PR #65 리뷰 1차) — 성공 토스트는 이미 떴고(서버가 처리함), 화면은 옛 상태라 버튼을 잠금.
// [다시 확인]은 상세만 다시 받음(처리 요청은 다시 보내지 않음). 받는 동안은 잠금 — disabled가 아니라 커서가 버튼에 남음
function StaleNotice({ action, retrying, onRetry }: { action: DetailAction; retrying: boolean; onRetry: () => void }) {
    return (
        <div role="status">
            <Notice tone="warning" title={`${ACTION_LABEL[action]}했지만 바뀐 상태를 불러오지 못했습니다`}>
                <p>화면은 아직 처리 전 상태입니다. [다시 확인]을 눌러 새 상태를 받아 주세요. 받을 때까지 버튼을 잠가 둡니다.</p>
                <Button variant="secondary" locked={retrying} onClick={onRetry} className="mt-3 w-30">
                    다시 확인
                </Button>
            </Notice>
        </div>
    )
}

// 머리 — 위치(발주 요청 / 번호) · 뒤로 · 번호 · 상태(Figma SO-02). 번호는 주소에서 — 불러오는 중 · 오류에도 어느 주문인지 보이게
function DetailHeader({ soNumber, status, children }: { soNumber: string; status?: SalesOrderStatus; children: ReactNode }) {
    const navigate = useNavigate()
    // 이 탭에서 앱이 쌓은 이전 기록이 있으면 뒤로(목록의 검색 · 기간 · 페이지 유지), 없으면 목록으로.
    // location.key로는 못 가림 — 새 탭에서 SO-05 제출 뒤 replace로 들어와도 새 key가 생겨 '앱 안에서 옴'으로 보임(PR #63 리뷰).
    // React Router가 history.state에 적는 순번 idx(push면 +1, replace면 그대로)를 봄. 내부 값이라 없으면 목록으로
    const back = () => {
        const idx = (window.history.state as { idx?: unknown } | null)?.idx
        if (typeof idx === 'number' && idx > 0) navigate(-1)
        else navigate('/sales-orders')
    }

    return (
        <div className="flex flex-col gap-1">
            <nav aria-label="위치" className="text-caption text-text-secondary">
                <Link to="/sales-orders" className="hover:underline">
                    발주 요청
                </Link>
                <span aria-hidden> / </span>
                <span aria-current="page">{soNumber}</span>
            </nav>
            <div className="flex h-10 items-center gap-3">
                <button
                    type="button"
                    onClick={back}
                    aria-label="뒤로"
                    className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border-input bg-white text-text"
                >
                    <IconChevronLeft size={16} aria-hidden />
                </button>
                <h1 className="text-title text-text">{soNumber}</h1>
                {status && <DetailStatus status={status} />}
                <div className="ml-auto flex items-center gap-2">{children}</div>
            </div>
        </div>
    )
}

// 상태 — 목록과 같은 점 + 글자. 취소됨만 회색 글자 · 입력칸 테두리색 점(화면 명세 SO-02 지점 취소됨 — 끝난 회색 상태)
function DetailStatus({ status }: { status: SalesOrderStatus }) {
    if (status === 'CANCELED') {
        return (
            <span className="inline-flex items-center gap-1.5 text-body whitespace-nowrap text-text-hint">
                <span aria-hidden className="size-2 shrink-0 rounded-full bg-border-input" />
                {SALES_ORDER_STATUS_LABEL[status]}
            </span>
        )
    }
    return <StatusDot tone={SALES_ORDER_STATUS_TONE[status]}>{SALES_ORDER_STATUS_LABEL[status]}</StatusDot>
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
// 거절 · 취소한 사람 · 시각은 상세 응답에 준다는 명세가 없어 표시하지 않음(12/2)
function StatusNotice({ order, isHq }: { order: SalesOrderDetail; isHq: boolean }) {
    if (order.status === 'REJECTED' && order.rejection) {
        const { reasonCode, memo } = order.rejection
        return (
            <Notice tone="danger" title="본사에서 거절한 요청입니다">
                <p>
                    사유: <span className="text-body-strong text-text">{labelOf(REJECT_REASON_LABEL, reasonCode)}</span>
                    {memo && <span> — {memo}</span>}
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

const NOTICE_TONE = {
    danger: { box: 'border-danger bg-white', title: 'text-danger' },
    warning: { box: 'border-warning bg-white', title: 'text-warning' },
    muted: { box: 'border-divider bg-surface-subtle', title: 'text-text' },
} as const

function Notice({ tone, title, children }: { tone: keyof typeof NOTICE_TONE; title: string; children: ReactNode }) {
    return (
        <section aria-label={title} className={`rounded-lg border px-6 py-4 ${NOTICE_TONE[tone].box}`}>
            <h2 className={`text-body-strong ${NOTICE_TONE[tone].title}`}>{title}</h2>
            <div className="mt-1 text-body text-text-secondary">{children}</div>
        </section>
    )
}

// '요청 정보' 카드 — 4칸 × 2줄 + 메모(Figma "SO-02 상태 · 본사 · 출고됨"). 요청 · 승인 담당자와 일시는 여기에(처리 이력 카드 없음)
function RequestInfoCard({ order }: { order: SalesOrderDetail }) {
    const branchName = useTenancyName(order.branchCode)
    const { requestedBy, approvedBy } = order
    const requestTimeKnown = order.requestedAt.length > 10 // 시드 주문은 날짜만(D-11 — 시각을 지어내지 않음)
    return (
        <Card title="요청 정보">
            <InfoGrid>
                {/* 소속 목록을 못 받으면 이름 대신 코드(목록 SO-01과 같음) */}
                <InfoCell label="요청 지점" value={branchName && branchName !== '—' ? branchName : order.branchCode} meta={order.branchCode} />
                <InfoCell label="요청자" value={requestedBy.name} meta={personMeta(requestedBy)} />
                <InfoCell label="요청일" value={order.requestedAt} meta={requestTimeKnown ? undefined : '시드 주문은 요청 시각 없음'} />
                <InfoCell
                    label="도착 희망일"
                    value={order.desiredArrivalDate ?? '—'}
                    meta={order.desiredArrivalDate ? undefined : '시드 주문은 희망일 없음'}
                />
                <InfoCell label="긴급도" value={URGENCY_LABEL[order.urgency]} />
                <InfoCell label="출고 창고 · 지점 담당 창고" value={order.fromWarehouseName} meta={order.fromWarehouseCode} />
                {/* 거절됨은 승인자 없음 "—", 취소됨은 승인한 사람 그대로(화면 명세 SO-02 지점) */}
                <InfoCell
                    label="승인자"
                    value={approvedBy?.name ?? '—'}
                    meta={approvedBy ? [approvedBy.employeeNumber, order.approvedAt?.slice(0, 10)].filter(Boolean).join(' · ') : undefined}
                />
                <InfoCell label="총 금액" value={<span className="text-heading">₩{formatNumber(totalAmountOf(order))}</span>} />
            </InfoGrid>
            <InfoLine label="메모">{order.memo ?? '—'}</InfoLine>
        </Card>
    )
}

// '출고 · 도착' 칸 — 출고됨부터(화면 명세 SO-02). 출고됨은 도착일 · 도착 확인자를 "—"로 두고 '도착 확인하면 기록',
// 도착완료는 차이가 있으면 차이 사유 · 메모 줄. 오른쪽 안내만 본사 · 지점이 다름
function ShipmentCard({ order, isHq }: { order: SalesOrderDetail; isHq: boolean }) {
    const pendingMeta = order.status === 'SHIPPED' ? '도착 확인하면 기록' : undefined
    const { shippedBy, arrivedBy, difference } = order
    return (
        <Card title="출고 · 도착" hint={shipmentHint(order, isHq)}>
            <InfoGrid>
                <InfoCell label="출고일" value={order.shippedDate ? formatDateWithWeekday(order.shippedDate) : '—'} />
                <InfoCell label="출고 담당" value={shippedBy?.name ?? '—'} meta={shippedBy?.employeeNumber} />
                <InfoCell label="도착일" value={order.arrivedDate ? formatDateWithWeekday(order.arrivedDate) : '—'} meta={pendingMeta} />
                <InfoCell label="도착 확인자" value={arrivedBy?.name ?? '—'} meta={arrivedBy?.employeeNumber ?? pendingMeta} />
            </InfoGrid>
            {difference && (
                <InfoLine label="차이 사유">
                    <span className="text-body-strong text-warning">{labelOf(DIFFERENCE_REASON_LABEL, difference.reasonCode)}</span>
                    {difference.memo && <span className="ml-2">{difference.memo}</span>}
                </InfoLine>
            )}
        </Card>
    )
}

// 카드 오른쪽 안내 — 본사 출고됨은 Figma 문구에서 수량만 뺌(단위가 섞이면 합이 안 됨), 나머지는 화면 명세 뜻대로 웹이 정함(결정 ④)
function shipmentHint(order: SalesOrderDetail, isHq: boolean) {
    if (order.status === 'SHIPPED') {
        return isHq
            ? `출고 때 ${order.fromWarehouseName} 재고에서 빠졌어요 · 지점이 도착 확인하면 받은 수량만 지점 재고에 더해져요`
            : '도착 확인 전에는 지점 재고가 그대로예요 · 확인하면 받은 수량만 지점 재고에 더해져요'
    }
    // 도착완료 — 도착 차이는 본사 재고로 돌아오지 않음(AC-17)
    return isHq ? '도착 차이는 본사 재고로 돌아오지 않아요' : '받은 수량만 지점 재고에 더해졌어요'
}

function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
    return (
        <section aria-label={title} className="rounded-lg border border-divider bg-white">
            <div className="flex h-13 items-center gap-4 border-b border-divider px-6">
                <h2 className="text-body-strong text-text">{title}</h2>
                {hint && <p className="ml-auto text-caption text-text-secondary">{hint}</p>}
            </div>
            {children}
        </section>
    )
}

// 4칸 격자 — 칸 사이 세로선 · 줄 사이 가로선(Figma). 줄 끝(4번째) 칸은 오른쪽 선 없음, 둘째 줄부터 위 선
function InfoGrid({ children }: { children: ReactNode }) {
    return (
        <dl className="grid grid-cols-4 border-b border-divider [&>*]:border-divider [&>*:not(:nth-child(4n))]:border-r [&>*:nth-child(n+5)]:border-t">
            {children}
        </dl>
    )
}

function InfoCell({ label, value, meta }: { label: string; value: ReactNode; meta?: string }) {
    return (
        <div className="flex min-w-0 flex-col gap-1.5 px-6 py-4">
            <dt className="text-caption text-text-secondary">{label}</dt>
            <dd className="flex min-w-0 items-baseline gap-2">
                <span className="truncate text-body-strong text-text">{value}</span>
                {meta && <span className="truncate text-caption text-text-secondary">{meta}</span>}
            </dd>
        </div>
    )
}

// 격자 아래 한 줄 칸(메모 · 차이 사유) — 이름이 왼쪽, 값이 옆(Figma)
function InfoLine({ label, children }: { label: string; children: ReactNode }) {
    return (
        <dl className="flex items-baseline gap-4 px-6 py-3">
            <dt className="w-14 shrink-0 text-caption text-text-secondary">{label}</dt>
            <dd className="min-w-0 text-body text-text">{children}</dd>
        </dl>
    )
}

// 불러오는 중 — 카드 자리에 회색 줄(목록 CM-09와 같은 모양)
function LoadingBody() {
    return (
        <>
            <p role="status" className="sr-only">
                불러오는 중
            </p>
            {[0, 1].map((i) => (
                <div key={i} aria-hidden className="flex flex-col gap-3 rounded-lg border border-divider bg-white px-6 py-5">
                    <div className="h-3 w-1/4 rounded-xs bg-divider" />
                    <div className="h-3 w-full rounded-xs bg-divider" />
                    <div className="h-3 w-7/8 rounded-xs bg-divider" />
                </div>
            ))}
        </>
    )
}
