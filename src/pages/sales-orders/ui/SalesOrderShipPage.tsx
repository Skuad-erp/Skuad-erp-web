// SO-03 출고 처리 — 본사(ADMIN, HQ_MANAGER, HQ_STAFF — 라우트 RequireRole HQ, P/S D-01)가 승인됨 주문을 요청 수량 전량으로 출고
// (화면 명세 SO-03, FR-SO-09). 출고 창고는 주문에 고정이고 수량 입력은 없음(FR-SO-08, AC-19, AC-20).
// 화면 상태 4가지는 SO-02와 같음: 불러오는 중, 내용, 찾을 수 없음(404), 조회 실패(CM-10). 승인됨이 아니면 양식 대신 안내
// (SO-03 설계 결정 ⑨ — 바로 SO-02로 옮기면 다른 사람이 먼저 출고한 때 화면이 말없이 바뀌어 이유를 모름).
// [출고 확정]: 화면 검증 → 확인 모달(CM-04) → 출고(SO-API-07) → 성공이면 토스트와 SO-02로, 실패면 칸 오류, 부족 띠, 토스트, 결과 확인(CM-08)
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useParams } from 'react-router'
import { useForm, type FieldError, type UseFormRegisterReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { failureOf, isAlreadyApplied, RecoveryNotice, refusalMessage, sessionGeneration } from '@/features/order-recovery'
import {
    ApiError,
    useSalesOrder,
    useShipSalesOrder,
    useTenancyName,
    type SalesOrderDetail,
    type SalesOrderStatus,
    type ShipSalesOrderBody,
} from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { seoulToday, useGoBack, useReturnToDetail } from '@/shared/lib'
import { Button, Card, ConfirmModal, DetailLoading, InfoCell, InfoGrid, Notice, StateMessage, useToast } from '@/shared/ui'
import { useOrderRecovery } from '../model/orderRecovery'
import { ACTION_LABEL, actionDoneMessage, actionsFor, actionTargetOf } from '../model/salesOrderActions'
import {
    formatDateWithWeekday,
    fromWarehouseLabel,
    orderSummaryLine,
    shortageRowsFromDetails,
    shortageRowsOf,
    summaryOf,
    type ShortageRow,
} from '../model/salesOrderDetail'
import { SALES_ORDER_STATUS_LABEL } from '../model/salesOrderList'
import { shipFormDefaults, shipFormSchema, toShipBody, type ShipForm } from '../model/shipForm'
import { OrderHeader, OrderLoadFailed, OrderNotFound } from './detailParts'
import { ShipLinesCard } from './ShipLinesCard'
import { ShortageTable } from './ShortageTable'

// 주소의 번호를 key로 본문을 새로 만듦 — 방문 기록으로 다른 주문의 출고 화면으로 바로 옮겨도 앞 주문의 입력이 남지 않게(SO-02와 같은 이유)
export function SalesOrderShipPage() {
    const { soNumber = '' } = useParams()
    return <ShipView key={soNumber} soNumber={soNumber} />
}

// 확인 모달에 띄운 출고 — 화면 검증을 통과한 순간의 본문과 상세(모달이 열린 동안 뒤 화면은 잠겨 바뀌지 않음)
type Confirming = { body: ShipSalesOrderBody; order: SalesOrderDetail }

function ShipView({ soNumber }: { soNumber: string }) {
    const user = useAuthStore((s) => s.user)
    // 들어올 때 늘 새로 받음 — 현재고를 화면을 연 때 값으로(SO-03 설계 결정 ⑩)
    const order = useSalesOrder(soNumber, { refetchOnMount: 'always' })
    // 이 주문만 — 결과 확인(CM-08), 처리했지만 못 받음, 출고 409 대체 줄, 고정 출고일은 SO-02, SO-01과 같은 주문별 복구 상태에서 읽음
    const recovery = useOrderRecovery(
        {
            dataUpdatedAt: order.dataUpdatedAt,
            isError: order.isError,
            isFetching: order.isFetching,
            refetch: order.refetch,
        },
        soNumber,
    )
    const ship = useShipSalesOrder()
    const showToast = useToast()
    const goBack = useGoBack(`/sales-orders/${soNumber}`)
    const returnToDetail = useReturnToDetail(`/sales-orders/${soNumber}`)
    const branchName = useTenancyName(order.data?.toWarehouseCode ?? '')
    // 결과를 모른 출고의 날짜 — 고정 본문이 출고 것일 때만(도착 본문은 출고됨 뒤에만 생겨 이 화면에 오지 않음)
    const fixed = recovery.fixedBodyOf(soNumber)
    const fixedDate = fixed?.action === 'ship' ? fixed.body.shippedDate : null

    // 처음 값은 화면을 만들 때 한 번(고정 출고일 또는 오늘) — 자정 처리에서 '손대지 않았는지'를 이 값과 비교함
    const [defaults] = useState(() => shipFormDefaults(fixedDate))
    const {
        register,
        handleSubmit,
        getValues,
        setValue,
        setError,
        clearErrors,
        setFocus,
        formState: { errors },
    } = useForm<ShipForm>({ defaultValues: defaults, resolver: zodResolver(shipFormSchema) })

    const [confirming, setConfirming] = useState<Confirming | null>(null)
    // 보낸 순간의 상세 — 보내는 중과 막 성공했을 때는 이것으로 그림. 성공하면 처리 훅이 다시 받기를 기다리는 동안 캐시가 먼저
    // 출고됨으로 바뀌어, 이동 전에 '출고가 끝난' 안내나 두 번 뺀 '출고 후'가 번쩍이기 때문(SO-03 설계 3-1)
    const [sent, setSent] = useState<SalesOrderDetail | null>(null)

    // 서버 400 칸으로 커서는 모달이 닫힌 뒤에 옮김 — 열린 동안 뒤 화면은 inert라 focus가 무시되고, 닫히면 dialog가 연 버튼으로
    // 커서를 돌려줌. 모달(자식)의 effect가 먼저 돈 뒤 이 effect가 칸으로 옮김(SO-05와 같은 방식)
    const focusAfterClose = useRef(false)
    useEffect(() => {
        if (confirming || !focusAfterClose.current) return
        setFocus('shippedDate')
        focusAfterClose.current = false
    }, [confirming, setFocus])

    // 고정 출고일이 화면을 연 뒤에 생기면(응답 전에 나갔다 다시 연 화면에서 앞 요청이 503으로 끝남) 칸 값도 그 날짜로 — 칸이 읽기
    // 전용이라 빈칸이나 다른 날짜로 남으면 검사에 걸려 다시 보낼 수 없음(PR #70 리뷰). 고정이 풀리면 값은 그대로 두고 다시 고르게 함
    useEffect(() => {
        if (fixedDate === null || getValues('shippedDate') === fixedDate) return
        setValue('shippedDate', fixedDate)
        clearErrors('shippedDate')
    }, [fixedDate, getValues, setValue, clearErrors])

    if (!user) return null // RequireAuth 안쪽이라 오지 않음

    const drawn = (ship.isPending || ship.isSuccess) && sent ? sent : order.data
    const branchLabel = drawn && branchName && branchName !== '—' ? branchName : (drawn?.toWarehouseCode ?? '') // 소속 목록을 못 받으면 코드
    const shippable = drawn ? actionsFor(actionTargetOf(drawn), user).ship : false

    // 부족 줄 — 들어올 때 이미 부족하거나 출고 409 뒤 다시 받은 상세로. 다시 받기도 실패했을 때만 서버가 준 부족 목록(SO-03 설계 결정 ④).
    // 승인됨 상세로만 셈 — 출고 뒤 상세의 현재고는 이미 줄어든 값이라 다시 빼면 틀림
    const lineShortages = drawn && shippable ? shortageRowsOf(drawn.lines) : []
    const shortages = lineShortages.length > 0 ? lineShortages : shippable ? (recovery.conflictOf(soNumber) ?? []) : []

    // [출고 확정] 잠금 — 이 주문의 결과를 모르거나 바뀐 상태를 아직 못 받음(같은 주문 전체, CM 공통), 부족 품목이 있음,
    // 이 화면이 보낸 출고가 성공해 상세로 옮기는 중. 버튼은 다시 불러온 상태 + 권한으로만 그림(12/2)
    const locked = recovery.lockOf(soNumber) !== null || shortages.length > 0 || ship.isSuccess

    // 확정을 누름 — 손대지 않은 채 자정을 넘긴 화면이면 오늘로 바꾼 뒤 검사(어제 날짜로 조용히 기록되지 않게, SO-03 설계 3-2).
    // 결과를 모른 출고가 있으면 그 날짜로만(칸도 그 값이고 읽기 전용)
    const onSubmit = (e: FormEvent<HTMLFormElement>) => {
        const today = seoulToday()
        if (fixedDate === null && getValues('shippedDate') === defaults.shippedDate && defaults.shippedDate !== today) {
            setValue('shippedDate', today)
        }
        void handleSubmit((values) => {
            if (order.data) setConfirming({ body: toShipBody({ shippedDate: fixedDate ?? values.shippedDate }), order: order.data })
        })(e)
    }

    // 결과는 mutateAsync의 약속으로 받음 — 응답 전에 화면을 나가도 토스트, 잠금, 결과 확인이 기록되게(useRunOrderAction 주석).
    // 상세로 옮기기와 칸 오류는 호출별 콜백에 — 화면이 있을 때만 불림(TanStack Query). 그사이 사용자가 바뀌었으면 결과를 버림
    const send = () => {
        if (!confirming) return
        const { body, order: snapshot } = confirming
        // 모달을 연 뒤에 이 주문이 잠겼거나(다른 화면에서 보낸 출고의 결과를 모름 등) 출고일이 고정됐으면 보내지 않고 닫음 — 잠금은
        // [출고 확정]만 막아 이미 열린 모달까지 닿지 않음. 닫으면 뒤의 띠와 읽기 전용 칸이 이유를 알림(PR #70 리뷰)
        if (recovery.lockOf(soNumber) !== null || (fixedDate !== null && body.shippedDate !== fixedDate)) {
            setConfirming(null)
            return
        }
        const session = sessionGeneration()
        let fieldErrorShown = false
        setSent(snapshot)
        void ship
            .mutateAsync(
                { soNumber, body },
                {
                    onSuccess: returnToDetail,
                    // 400 — 칸 아래 서버 문구. 호출별 콜백은 약속보다 먼저 불려(같은 처리 안에서) 아래 실패 쪽이 결과를 봄
                    onError: (error) => {
                        const message = error instanceof ApiError && error.code === 'VALIDATION_ERROR' ? (error.details as Record<string, unknown> | null)?.shippedDate : undefined
                        if (typeof message !== 'string') return
                        setError('shippedDate', { type: 'server', message })
                        focusAfterClose.current = true
                        fieldErrorShown = true
                    },
                },
            )
            .then(
                ({ refreshFrom }) => {
                    if (sessionGeneration() !== session) return
                    setConfirming(null)
                    showToast({ message: actionDoneMessage('ship', soNumber) })
                    recovery.succeed(soNumber, 'ship', refreshFrom) // 고정 출고일도 여기서 풂
                },
                (error: unknown) => {
                    if (sessionGeneration() !== session) return
                    setConfirming(null) // 닫고 알림 — 열린 동안은 토스트가 dim 아래에 가려짐
                    // 422 다른 내용으로 이미 반영됨 — 서버 문구 토스트, 다시 보내지 않고 결과 확인(SO-03 설계 결정 ⑤, #118). 처음 요청의
                    // 날짜를 몰라 출고일은 고정하지 않음
                    if (isAlreadyApplied(error)) {
                        showToast({ message: (error as ApiError).message })
                        recovery.start(soNumber, 'ship', 'applied')
                        return
                    }
                    const failure = failureOf(error, { changesStock: true })
                    // 응답 없음, 503, 5xx — 서버가 받았는지 모름. 다시 보낼 때 같은 출고일로만(명세 SO-03, SO-03 설계 결정 ②)
                    if (failure === 'unknown') {
                        recovery.fixBody(soNumber, { action: 'ship', body })
                        recovery.start(soNumber, 'ship')
                        return
                    }
                    if (failure !== 'refused') return
                    const refused = error as ApiError
                    // 서버가 그 본문을 받지 않았다고 확정한 답 — 고정 출고일을 풂(400 칸 오류, 409 재고 부족은 주문이 승인됨 그대로)
                    if (refused.code === 'VALIDATION_ERROR' || refused.code === 'STOCK_INSUFFICIENT') recovery.releaseBody(soNumber)
                    if (refused.code === 'VALIDATION_ERROR' && fieldErrorShown) return
                    // 재고 부족 — 다시 받은 상세로 띠를 그리고, 그것도 실패하면 서버가 준 부족 목록으로(SO-02 승인과 같음)
                    if (refused.code === 'STOCK_INSUFFICIENT') recovery.holdConflict(soNumber, shortageRowsFromDetails(refused.details, snapshot.lines))
                    // 그 밖(상태 충돌, 수령 지점 비활성, 권한 등)도 서버 문구 토스트. 칸 없는 400은 details의 서버 문구(Inventory가 넘긴 줄
                    // 사유 등, #118). 재조회는 처리 훅이 걸어 둠(12/2)
                    showToast({ message: refusalMessage(refused) })
                },
            )
    }

    // 데이터 → 오류 → 로딩 순(SO-02와 같음). 출고할 수 있는지는 상세 버튼과 같은 규칙(actionsFor) — 라우트가 본사만 들이므로
    // 거짓이면 승인됨이 아닌 주문
    let body: ReactNode
    if (drawn) {
        body = shippable ? (
            <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
                <ShipBody order={drawn} branchLabel={branchLabel} shortages={shortages} reloading={order.isFetching} onReload={() => void order.refetch()} />
                <ShipDateCard field={register('shippedDate')} error={errors.shippedDate} fixed={fixedDate !== null} />
                <div className="flex justify-end gap-2">
                    <Button variant="secondary" onClick={goBack} className="w-24">
                        취소
                    </Button>
                    <Button type="submit" locked={locked} className="w-30">
                        출고 확정
                    </Button>
                </div>
            </form>
        ) : (
            <NotShippable soNumber={soNumber} status={drawn.status} />
        )
    }
    // 없는 번호, 다른 지점 주문 — 있는지 숨김(공통 규칙 404)
    else if (order.error instanceof ApiError && order.error.status === 404) body = <OrderNotFound />
    else if (order.isError) body = <OrderLoadFailed onRetry={() => void order.refetch()} />
    else body = <DetailLoading />

    return (
        <div className="flex flex-col gap-4 px-8 pt-7 pb-8">
            {/* 뒤로는 온 곳으로, 기록이 없으면 상세로(SO-03 설계 결정 ⑪ — Figma 레이어 이름 'SO-02로'와 다름) */}
            <OrderHeader soNumber={soNumber} status={drawn?.status} page="출고 처리" backTo={`/sales-orders/${soNumber}`} />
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

            {/* CM-04 확인 모달 — 문구는 명세에 없어 웹이 정함(SO-03 설계 3-3). 대상 줄은 승인, 취소 모달과 같은 꼴. 출고는 위험 동작이
                아니라 주 버튼(ConfirmModal 기준)이지만, 출고 뒤에는 취소할 수 없다는 것(AC-16)과 재고가 바로 빠진다는 것(AC-17)을 결과 줄에 */}
            <ConfirmModal
                open={confirming !== null}
                title="발주 요청 출고"
                target={confirming ? orderSummaryLine(summaryOf(confirming.order), branchLabel) : ''}
                result={
                    confirming
                        ? `출고일 ${formatDateWithWeekday(confirming.body.shippedDate)}로 처리하면 ${fromWarehouseLabel(confirming.order)} 재고에서 바로 빠집니다. 출고한 뒤에는 취소할 수 없습니다.`
                        : ''
                }
                confirmLabel="출고 확정"
                pending={ship.isPending}
                onConfirm={send}
                onClose={() => setConfirming(null)}
            />
        </div>
    )
}

type ShipBodyProps = {
    order: SalesOrderDetail // 승인됨
    branchLabel: string
    shortages: readonly ShortageRow[]
    reloading: boolean
    onReload: () => void
}

function ShipBody({ order, branchLabel, shortages, reloading, onReload }: ShipBodyProps) {
    return (
        <>
            {shortages.length > 0 && (
                <Notice tone="danger" title="재고가 부족한 품목이 있어 출고할 수 없습니다">
                    <p>
                        현재고는 {fromWarehouseLabel(order)} 값이며, 출고할 때 서버가 다시 확인합니다. 주문은 승인됨 그대로입니다. 재고를 채운 뒤
                        [현재고 다시 불러오기]를 눌러 주세요.
                    </p>
                    <div className="mt-3 overflow-hidden rounded-md border border-divider">
                        <ShortageTable rows={shortages} labels={{ requested: '출고 수량', available: '현재고' }} />
                    </div>
                    {/* 상세만 다시 받음(출고 요청은 보내지 않음). 받는 동안 잠금 */}
                    <Button variant="secondary" locked={reloading} onClick={onReload} className="mt-3">
                        현재고 다시 불러오기
                    </Button>
                </Notice>
            )}
            {/* 명세 SO-03 '담당 출고 창고(고정), 수령 지점' 두 칸. Figma의 도착 희망일, 승인자, 요청 안내는 명세에 없어 안 만듦(결정 ⑦) */}
            <Card title="발주 요약">
                <InfoGrid columns={2}>
                    <InfoCell label="수령 지점" value={branchLabel} meta={order.toWarehouseCode} />
                    {/* 이름이 없으면(확인 대기, 신다솔 ⑬) 코드만 값으로(SO-02 요청 정보와 같음) */}
                    <InfoCell
                        label="출고 창고 (주문에 고정)"
                        value={fromWarehouseLabel(order)}
                        meta={order.fromWarehouseName ? order.fromWarehouseCode : undefined}
                    />
                </InfoGrid>
            </Card>
            <ShipLinesCard order={order} />
        </>
    )
}

type ShipDateCardProps = {
    field: UseFormRegisterReturn<'shippedDate'>
    error?: FieldError
    fixed: boolean // 결과를 모른 출고의 날짜로 고정 — 읽기 전용
}

// '출고 정보' 카드 — 출고일 칸 하나(명세 용어 '출고일', Figma는 '출고 일자'). 브라우저 기본 날짜 칸, 고를 수 있는 끝은 서울 기준 오늘,
// 하한 없음. 요일과 '오늘' 표시는 기본 날짜 칸으로 못 그려 안 만듦(SO-05와 같음) — 확인 모달 결과 줄에 요일을 보임
function ShipDateCard({ field, error, fixed }: ShipDateCardProps) {
    const id = useId()
    const messageId = `${id}-message`
    let message = '오늘 또는 지난 날짜만 고를 수 있어요'
    if (fixed) message = '응답을 받지 못한 출고와 같은 날짜로만 다시 보낼 수 있습니다. 이 탭을 새로 고치거나 로그아웃하면 풀립니다.'
    if (error?.message) message = error.message
    return (
        <Card title="출고 정보" hint="출고일은 실제로 내보낸 날이고, 처리 시각은 서버가 따로 남겨요">
            <div className="flex flex-col gap-1.5 px-6 py-5">
                <label htmlFor={id} className="text-caption-strong text-text-secondary">
                    출고일<span className="text-danger" aria-hidden> *</span>
                </label>
                <input
                    id={id}
                    type="date"
                    max={seoulToday()}
                    readOnly={fixed}
                    aria-required
                    aria-invalid={error ? true : undefined}
                    aria-describedby={messageId}
                    {...field}
                    className={`h-10 w-70 rounded-md border px-3.5 text-body text-text outline-none ${fixed ? 'bg-surface-readonly' : 'bg-white'} ${
                        error ? 'border-danger' : 'border-border-input focus:border-primary'
                    }`}
                />
                <p id={messageId} className={`text-caption ${error ? 'text-danger' : 'text-text-secondary'}`}>
                    {message}
                </p>
            </div>
        </Card>
    )
}

// 승인됨이 아닌 주문 — 출고가 끝났으면 결과는 상세에서, 그 밖(요청됨, 거절됨, 취소됨)은 지금 상태와 출고할 수 있는 상태를 알림
function NotShippable({ soNumber, status }: { soNumber: string; status: SalesOrderStatus }) {
    const returnToDetail = useReturnToDetail(`/sales-orders/${soNumber}`)
    const shipped = status === 'SHIPPED' || status === 'RECEIVED'
    return (
        <StateMessage
            title={shipped ? '출고가 끝난 발주 요청입니다' : '출고할 수 없는 발주 요청입니다'}
            description={
                shipped
                    ? '출고일과 출고 담당은 발주 상세에서 볼 수 있습니다.'
                    : `지금 상태는 ${SALES_ORDER_STATUS_LABEL[status]}입니다. 출고는 승인됨 상태에서만 할 수 있습니다.`
            }
            action={
                <Button variant="secondary" onClick={returnToDetail} className="w-30">
                    발주 상세
                </Button>
            }
        />
    )
}
