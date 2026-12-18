// SO-03 출고 처리. 본사가 승인됨 주문을 요청 수량 전량으로 출고함(출고 창고는 주문에 고정)
// 승인됨이 아니면 상세로 바로 옮기지 않고 안내를 보임(다른 사람이 먼저 출고했을 때 이유를 알게)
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

// 주소의 번호를 key로 둠. 다른 주문으로 바로 옮겨도 앞 주문의 입력이 남지 않게
export function SalesOrderShipPage() {
    const { soNumber = '' } = useParams()
    return <ShipView key={soNumber} soNumber={soNumber} />
}

// 화면 검증을 통과한 순간의 본문과 상세(모달이 열린 동안 뒤 화면은 바뀌지 않음)
type Confirming = { body: ShipSalesOrderBody; order: SalesOrderDetail }

function ShipView({ soNumber }: { soNumber: string }) {
    const user = useAuthStore((s) => s.user)
    // 들어올 때 늘 새로 받음(현재고를 화면을 연 때 값으로)
    const order = useSalesOrder(soNumber, { refetchOnMount: 'always' })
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
    // 결과를 모른 출고의 날짜(도착 본문은 이 화면에 오지 않음)
    const fixed = recovery.fixedBodyOf(soNumber)
    const fixedDate = fixed?.action === 'ship' ? fixed.body.shippedDate : null

    // 처음 값은 한 번만 만듦. 자정 처리에서 손대지 않았는지를 이 값과 비교함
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
    // 보내는 중과 막 성공했을 때는 보낸 순간의 상세로 그림. 성공하면 캐시가 먼저 출고됨으로 바뀌어
    // '출고가 끝난' 안내나 두 번 뺀 '출고 후'가 번쩍이기 때문
    const [sent, setSent] = useState<SalesOrderDetail | null>(null)

    // 400 칸으로 커서는 모달이 닫힌 뒤에 옮김. 열린 동안 뒤 화면은 inert라 focus가 무시됨
    // 닫힐 때 모달이 연 버튼으로 커서를 돌려준 뒤 이 effect가 칸으로 옮김
    const focusAfterClose = useRef(false)
    useEffect(() => {
        if (confirming || !focusAfterClose.current) return
        setFocus('shippedDate')
        focusAfterClose.current = false
    }, [confirming, setFocus])

    // 화면을 연 뒤 고정 출고일이 생기면 칸 값도 그 날짜로 맞춤(읽기 전용 칸이 다른 값이면 다시 보낼 수 없음)
    useEffect(() => {
        if (fixedDate === null || getValues('shippedDate') === fixedDate) return
        setValue('shippedDate', fixedDate)
        clearErrors('shippedDate')
    }, [fixedDate, getValues, setValue, clearErrors])

    if (!user) return null // RequireAuth 안쪽이라 오지 않음

    const drawn = (ship.isPending || ship.isSuccess) && sent ? sent : order.data
    const branchLabel = drawn && branchName && branchName !== '—' ? branchName : (drawn?.toWarehouseCode ?? '') // 소속 목록을 못 받으면 코드
    const shippable = drawn ? actionsFor(actionTargetOf(drawn), user).ship : false

    // 부족 줄은 다시 받은 상세로 그리고, 그것도 실패했을 때만 서버가 준 부족 목록을 씀
    // 승인됨 상세로만 셈(출고 뒤 상세의 현재고는 이미 줄어든 값이라 다시 빼면 틀림)
    const lineShortages = drawn && shippable ? shortageRowsOf(drawn.lines) : []
    const shortages = lineShortages.length > 0 ? lineShortages : shippable ? (recovery.conflictOf(soNumber) ?? []) : []

    // 결과를 모르거나 바뀐 상태를 아직 못 받았을 때, 부족 품목이 있을 때, 성공해서 상세로 옮기는 중일 때 잠금
    const locked = recovery.lockOf(soNumber) !== null || shortages.length > 0 || ship.isSuccess

    // 손대지 않은 채 자정을 넘긴 화면이면 오늘로 바꾼 뒤 검사(어제 날짜로 조용히 기록되지 않게)
    // 결과를 모른 출고가 있으면 그 날짜로만 보냄
    const onSubmit = (e: FormEvent<HTMLFormElement>) => {
        const today = seoulToday()
        if (fixedDate === null && getValues('shippedDate') === defaults.shippedDate && defaults.shippedDate !== today) {
            setValue('shippedDate', today)
        }
        void handleSubmit((values) => {
            if (order.data) setConfirming({ body: toShipBody({ shippedDate: fixedDate ?? values.shippedDate }), order: order.data })
        })(e)
    }

    // mutateAsync로 받아 응답 전에 화면을 나가도 결과가 기록되게 함. 그사이 사용자가 바뀌었으면 버림
    // 상세 이동과 칸 오류는 화면이 있을 때만 불리는 호출별 콜백에 둠
    const send = () => {
        if (!confirming) return
        const { body, order: snapshot } = confirming
        // 모달을 연 뒤 잠겼거나 출고일이 고정됐으면 보내지 않고 닫음. 잠금은 버튼만 막아 열린 모달까지 닿지 않음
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
                    // 400이면 칸 아래 서버 문구. 호출별 콜백이 약속보다 먼저 불려서 아래 실패 쪽이 결과를 봄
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
                    setConfirming(null) // 모달이 열려 있으면 토스트가 가려져서 먼저 닫음
                    // 422는 다른 내용으로 이미 반영됨. 처음 요청의 날짜를 몰라 고정하지 않고 결과 확인만
                    if (isAlreadyApplied(error)) {
                        showToast({ message: (error as ApiError).message })
                        recovery.start(soNumber, 'ship', 'applied')
                        return
                    }
                    const failure = failureOf(error, { changesStock: true })
                    // 서버가 받았는지 모름. 다시 보낼 때는 같은 출고일로만
                    if (failure === 'unknown') {
                        recovery.fixBody(soNumber, { action: 'ship', body })
                        recovery.start(soNumber, 'ship')
                        return
                    }
                    if (failure !== 'refused') return
                    const refused = error as ApiError
                    // 서버가 안 받았다고 확정한 답이면 고정 출고일을 풂(400, 409 재고 부족은 주문이 승인됨 그대로)
                    if (refused.code === 'VALIDATION_ERROR' || refused.code === 'STOCK_INSUFFICIENT') recovery.releaseBody(soNumber)
                    if (refused.code === 'VALIDATION_ERROR' && fieldErrorShown) return
                    // 다시 받기가 실패할 때를 대비해 서버가 준 부족 목록을 둠
                    if (refused.code === 'STOCK_INSUFFICIENT') recovery.holdConflict(soNumber, shortageRowsFromDetails(refused.details, snapshot.lines))
                    // 그 밖도 서버 문구 토스트. 재조회는 처리 훅이 함
                    showToast({ message: refusalMessage(refused) })
                },
            )
    }

    // 라우트가 본사만 들이므로 shippable이 거짓이면 승인됨이 아닌 주문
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
    // 없는 번호와 다른 지점 주문은 똑같이 숨김
    else if (order.error instanceof ApiError && order.error.status === 404) body = <OrderNotFound />
    else if (order.isError) body = <OrderLoadFailed onRetry={() => void order.refetch()} />
    else body = <DetailLoading />

    return (
        <div className="flex flex-col gap-4 px-8 pt-7 pb-8">
            {/* 뒤로는 온 곳으로, 기록이 없으면 상세로 */}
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

            {/* 출고는 주 버튼이지만, 출고 뒤 취소할 수 없고 재고가 바로 빠진다는 걸 결과 줄에 넣음 */}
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
            {/* 명세에 있는 두 칸만 둠 */}
            <Card title="발주 요약">
                <InfoGrid columns={2}>
                    <InfoCell label="수령 지점" value={branchLabel} meta={order.toWarehouseCode} />
                    {/* 이름이 없으면 코드만 값으로 */}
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
    fixed: boolean // 결과를 모른 출고의 날짜로 고정(읽기 전용)
}

// 출고일은 하한 없이 서울 기준 오늘까지. 기본 날짜 칸은 요일을 못 그려서 확인 모달에서 요일을 보임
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

// 승인됨이 아닌 주문. 출고가 끝났으면 상세로 안내하고, 그 밖은 지금 상태를 알림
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
