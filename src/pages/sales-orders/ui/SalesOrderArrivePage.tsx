// SO-06 도착 확인. 지점이 출고됨 주문을 받은 수량으로 확정하고, 받은 수량만 지점 재고에 더함
// 바깥은 조회와 복구 상태, 처리 훅을 맡고, 양식은 상세가 출고됨으로 온 뒤 안쪽 ArriveForm으로 만듦
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useParams } from 'react-router'
import { Controller, useForm, useWatch, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { IconChevronDown } from '@tabler/icons-react'
import { failureOf, isAlreadyApplied, RecoveryNotice, refusalMessage, sessionGeneration } from '@/features/order-recovery'
import {
    ApiError,
    SALES_ORDER_DIFFERENCE_REASONS,
    useArriveSalesOrder,
    useSalesOrder,
    useTenancyName,
    useWarehouseName,
    type ArriveSalesOrderBody,
    type SalesOrderDetail,
    type SalesOrderStatus,
} from '@/shared/api'
import { useAuthStore, type AuthUser } from '@/shared/auth'
import { codeMeta, seoulToday, useGoBack, useReturnToDetail } from '@/shared/lib'
import { Button, Card, ConfirmModal, DateInput, DetailLoading, InfoCell, InfoGrid, StateMessage, useToast } from '@/shared/ui'
import {
    ARRIVE_NOTE_MAX,
    arriveConfirmResult,
    arriveFormDefaults,
    arriveFormSchema,
    arriveSummaryOf,
    fixedArriveFormValues,
    sameArriveBody,
    toArriveBody,
    toArriveFieldName,
    type ArriveFieldName,
    type ArriveFormValues,
} from '../model/arriveForm'
import { useOrderRecovery, type SalesOrderRecovery } from '../model/orderRecovery'
import { ACTION_LABEL, actionDoneMessage, actionsFor, actionTargetOf } from '../model/salesOrderActions'
import { DIFFERENCE_REASON_LABEL, formatDateWithWeekday, orderSummaryLine, summaryOf } from '../model/salesOrderDetail'
import { SALES_ORDER_STATUS_LABEL } from '../model/salesOrderList'
import { ArriveLinesCard } from './ArriveLinesCard'
import { OrderHeader, OrderLoadFailed, OrderNotFound } from './detailParts'

// 주소의 번호를 key로 둠. 다른 주문으로 바로 옮겨도 앞 주문의 입력이 남지 않게
export function SalesOrderArrivePage() {
    const { soNumber = '' } = useParams()
    return <ArriveView key={soNumber} soNumber={soNumber} />
}

type ArriveMutation = ReturnType<typeof useArriveSalesOrder>

function ArriveView({ soNumber }: { soNumber: string }) {
    const user = useAuthStore((s) => s.user)
    // 들어올 때 늘 새로 받음(모바일이나 다른 사람이 먼저 확정했을 수 있어서)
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
    // 성공하면 캐시가 먼저 도착완료로 바뀌어 양식이 내려가고 상세로 옮기는 콜백이 안 불림
    // 그래서 보내는 중과 막 성공했을 때는 보낸 순간의 상세(sent)로 그림
    const arrive = useArriveSalesOrder()
    const [sent, setSent] = useState<SalesOrderDetail | null>(null)

    if (!user) return null // RequireAuth 안쪽이라 오지 않음

    const drawn = (arrive.isPending || arrive.isSuccess) && sent ? sent : order.data

    // 라우트가 지점만 들이고 다른 지점 주문은 404라, arrive가 거짓이면 출고됨이 아닌 주문
    let body: ReactNode
    if (drawn) {
        body = actionsFor(actionTargetOf(drawn), user).arrive ? (
            <ArriveForm order={drawn} user={user} recovery={recovery} arrive={arrive} onSend={setSent} />
        ) : (
            <NotArrivable soNumber={soNumber} status={drawn.status} />
        )
    }
    // 없는 번호와 다른 지점 주문은 똑같이 숨김
    else if (order.error instanceof ApiError && order.error.status === 404) body = <OrderNotFound />
    else if (order.isError) body = <OrderLoadFailed onRetry={() => void order.refetch()} />
    else body = <DetailLoading />

    return (
        <div className="flex flex-col gap-4 px-8 pt-7 pb-8">
            {/* 뒤로는 온 곳으로, 기록이 없으면 상세로 */}
            <OrderHeader soNumber={soNumber} status={drawn?.status} side="BRANCH" page="도착 확인" backTo={`/sales-orders/${soNumber}`} />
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
        </div>
    )
}

// 화면 검증을 통과한 순간의 본문과 상세(모달이 열린 동안 뒤 화면은 바뀌지 않음)
type Confirming = { body: ArriveSalesOrderBody; order: SalesOrderDetail }

type ArriveFormProps = {
    order: SalesOrderDetail // 출고됨
    user: AuthUser
    recovery: SalesOrderRecovery
    arrive: ArriveMutation
    onSend: (snapshot: SalesOrderDetail) => void // 보낸 순간의 상세를 바깥에 남김
}

// defaultValues는 처음 한 번만 읽어서 상세를 다시 받아도(창 포커스, 결과 확인) 세던 수량이 지워지지 않음
function ArriveForm({ order, user, recovery, arrive, onSend }: ArriveFormProps) {
    const { soNumber } = order
    const showToast = useToast()
    const goBack = useGoBack(`/sales-orders/${soNumber}`)
    const returnToDetail = useReturnToDetail(`/sales-orders/${soNumber}`)
    // 결과를 모른 도착의 본문(출고 본문은 이 화면에 오지 않음)
    const fixed = recovery.fixedBodyOf(soNumber)
    const fixedBody = fixed?.action === 'arrive' ? fixed.body : null

    // 처음 값과 스키마는 한 번만 만듦. today는 자정 처리에서 손대지 않았는지 볼 때 씀(고정 본문이면 없음)
    const [initial] = useState(() =>
        fixedBody ? { values: fixedArriveFormValues(fixedBody), today: null } : { values: arriveFormDefaults(order), today: seoulToday() },
    )
    const [schema] = useState(() => arriveFormSchema(order))
    const {
        register,
        control,
        handleSubmit,
        getValues,
        setValue,
        setError,
        setFocus,
        reset,
        formState: { errors },
    } = useForm<ArriveFormValues>({ defaultValues: initial.values, resolver: zodResolver(schema) })

    const lines = useWatch({ control, name: 'lines' })
    const { differences, differenceCount, allZero } = arriveSummaryOf(order.lines, lines)
    // 받는 창고와 출고 창고 이름. 창고 목록을 못 받으면 코드
    const warehouseName = useWarehouseName()
    const branchLabel = warehouseName(order.toWarehouseCode)
    const fromName = warehouseName(order.fromWarehouseCode)

    const [confirming, setConfirming] = useState<Confirming | null>(null)

    // 400 칸으로 커서는 모달이 닫힌 뒤에 옮김. 열린 동안 뒤 화면은 inert라 focus가 무시됨
    // 닫힐 때 모달이 연 버튼으로 커서를 돌려준 뒤 이 effect가 칸으로 옮김
    const focusAfterClose = useRef<ArriveFieldName | null>(null)
    useEffect(() => {
        if (confirming || !focusAfterClose.current) return
        setFocus(focusAfterClose.current)
        focusAfterClose.current = null
    }, [confirming, setFocus])

    // 양식을 만든 뒤 고정 본문이 생기면 양식 전체를 그 본문으로 맞춤(읽기 전용 칸이 다른 값이면 다시 보낼 수 없음)
    useEffect(() => {
        if (fixedBody) reset(fixedArriveFormValues(fixedBody))
    }, [fixedBody, reset])

    // 결과를 모르거나 바뀐 상태를 아직 못 받았을 때, 성공해서 상세로 옮기는 중일 때 잠금
    const locked = recovery.lockOf(soNumber) !== null || arrive.isSuccess

    // 손대지 않은 채 자정을 넘긴 화면이면 오늘로 바꾼 뒤 검사(어제 날짜로 조용히 기록되지 않게)
    // 결과를 모른 도착이 있으면 그 본문으로만 보냄
    const onSubmit = (e: FormEvent<HTMLFormElement>) => {
        const today = seoulToday()
        if (fixedBody === null && initial.today !== null && initial.today !== today && getValues('receivedDate') === initial.today) {
            setValue('receivedDate', today)
        }
        void handleSubmit((values) => setConfirming({ body: fixedBody ?? toArriveBody(values, order.lines), order }))(e)
    }

    // mutateAsync로 받아 응답 전에 화면을 나가도 결과가 기록되게 함. 그사이 사용자가 바뀌었으면 버림
    // 상세 이동과 칸 오류는 화면이 있을 때만 불리는 호출별 콜백에 둠
    const send = () => {
        if (!confirming) return
        const { body, order: snapshot } = confirming
        // 모달을 연 뒤 잠겼거나 다른 본문으로 고정됐으면 보내지 않고 닫음(뒤의 띠와 읽기 전용 칸이 이유를 알림)
        if (recovery.lockOf(soNumber) !== null || (fixedBody !== null && !sameArriveBody(body, fixedBody))) {
            setConfirming(null)
            return
        }
        const session = sessionGeneration()
        let fieldErrorShown = false
        onSend(snapshot)
        void arrive
            .mutateAsync(
                { soNumber, body },
                {
                    onSuccess: returnToDetail,
                    // 400이면 details 키를 칸에 붙임. 붙일 칸이 없으면 아래에서 토스트
                    // 호출별 콜백이 약속보다 먼저 불려서 아래 실패 쪽이 결과를 봄
                    onError: (error) => {
                        if (!(error instanceof ApiError) || error.code !== 'VALIDATION_ERROR') return
                        let first: ArriveFieldName | null = null
                        for (const [key, message] of Object.entries((error.details ?? {}) as Record<string, unknown>)) {
                            const field = toArriveFieldName(key, snapshot.lines.length)
                            if (!field || typeof message !== 'string') continue
                            setError(field, { type: 'server', message })
                            first ??= field
                        }
                        if (!first) return
                        focusAfterClose.current = first
                        fieldErrorShown = true
                    },
                },
            )
            .then(
                ({ refreshFrom }) => {
                    if (sessionGeneration() !== session) return
                    setConfirming(null)
                    showToast({ message: actionDoneMessage('arrive', soNumber) })
                    recovery.succeed(soNumber, 'arrive', refreshFrom) // 고정 본문도 여기서 풂
                },
                (error: unknown) => {
                    if (sessionGeneration() !== session) return
                    setConfirming(null) // 모달이 열려 있으면 토스트가 가려져서 먼저 닫음
                    // 422는 다른 내용으로 이미 반영됨. 처음 요청의 본문을 몰라 고정하지 않고 결과 확인만
                    if (isAlreadyApplied(error)) {
                        showToast({ message: (error as ApiError).message })
                        recovery.start(soNumber, 'arrive', 'applied')
                        return
                    }
                    const failure = failureOf(error, { changesStock: true })
                    // 서버가 받았는지 모름. 다시 보낼 때는 같은 수량과 도착일로만
                    if (failure === 'unknown') {
                        recovery.fixBody(soNumber, { action: 'arrive', body })
                        recovery.start(soNumber, 'arrive')
                        return
                    }
                    if (failure !== 'refused') return
                    const refused = error as ApiError
                    // 고정 본문은 400(서버가 안 받았다고 확정)일 때만 풂. 409 SO_STATUS_CONFLICT는 '처리 중'과
                    // '다른 내용'에도 같은 코드로 와서, 풀면 앞 요청이 끝나기 전에 다른 값으로 보낼 수 있음
                    if (refused.code === 'VALIDATION_ERROR') recovery.releaseBody(soNumber)
                    if (refused.code === 'VALIDATION_ERROR' && fieldErrorShown) return
                    // 그 밖은 서버 문구 토스트. 재조회는 처리 훅이 함(다시 받은 상태가 도착완료면 '끝난' 안내로 바뀜)
                    showToast({ message: refusalMessage(refused) })
                },
            )
    }

    return (
        <>
            <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
                {/* 명세에 있는 세 칸만 둠 */}
                <Card title="발주 요약">
                    <InfoGrid columns={3}>
                        {/* 출고됨이면 출고일이 늘 있어야 함 */}
                        <InfoCell label="본사 출고일" value={order.shippedDate ? formatDateWithWeekday(order.shippedDate) : '—'} />
                        <InfoCell label="출고 창고" value={fromName} meta={codeMeta(fromName, order.fromWarehouseCode)} />
                        <InfoCell label="받는 창고 (주문에 고정)" value={branchLabel} meta={codeMeta(branchLabel, order.toWarehouseCode)} />
                    </InfoGrid>
                </Card>
                <ArriveLinesCard order={order} control={control} differences={differences} differenceCount={differenceCount} fixed={fixedBody !== null} />
                <ArriveInfoCard
                    register={register}
                    control={control}
                    errors={errors}
                    shippedDate={order.shippedDate}
                    branchLabel={branchLabel}
                    user={user}
                    hasDifference={differenceCount > 0}
                    allZero={allZero}
                    fixed={fixedBody !== null}
                />
                <div className="flex justify-end gap-2">
                    <Button variant="secondary" onClick={goBack} className="w-24">
                        취소
                    </Button>
                    <Button type="submit" locked={locked} className="w-30">
                        도착 확정
                    </Button>
                </div>
            </form>

            {/* 도착은 위험 동작이 아니라 주 버튼. 주문당 한 번이라 '고칠 수 없습니다'를 결과 줄에 넣음 */}
            <ConfirmModal
                open={confirming !== null}
                title="발주 요청 도착 확인"
                target={confirming ? orderSummaryLine(summaryOf(confirming.order), branchLabel) : ''}
                result={confirming ? arriveConfirmResult(confirming.body, confirming.order.lines, branchLabel) : ''}
                confirmLabel="도착 확정"
                pending={arrive.isPending}
                onConfirm={send}
                onClose={() => setConfirming(null)}
            />
        </>
    )
}

type ArriveInfoCardProps = {
    register: UseFormRegister<ArriveFormValues>
    control: Control<ArriveFormValues>
    errors: FieldErrors<ArriveFormValues>
    shippedDate: string | null
    branchLabel: string
    user: AuthUser
    hasDifference: boolean // 차이가 있으면 사유와 메모 칸을 엶
    allZero: boolean
    fixed: boolean // 결과를 모른 도착의 본문으로 고정(모든 칸 읽기 전용)
}

// 차이가 없으면 사유와 메모 칸은 잠금. RHF disabled 옵션은 값을 제출에서 빼서 HTML disabled 속성만 씀
// (고른 사유가 양식에 남아 있다가 차이가 다시 생기면 그대로 돌아오게)
function ArriveInfoCard({ register, control, errors, shippedDate, branchLabel, user, hasDifference, allZero, fixed }: ArriveInfoCardProps) {
    const id = useId()
    const tenancyName = useTenancyName(user.tenancyCode)
    const reasonCode = useWatch({ control, name: 'arrivalDifferenceReasonCode' })
    const note = useWatch({ control, name: 'arrivalDifferenceNote' })
    const noteRequired = hasDifference && reasonCode === 'OTHER' // 기타면 메모 필수, 다른 사유면 선택
    const reasonLocked = !hasDifference || fixed // select는 readOnly가 없어 고정일 때도 disabled(속성만이라 값은 남음)

    // 칸 아래 글은 오류가 먼저, 그다음 고정 안내, 전부 0 안내
    let dateMessage: ReactNode = null
    if (errors.receivedDate?.message) dateMessage = <span className="text-danger">{errors.receivedDate.message}</span>
    else if (fixed) dateMessage = '응답을 받지 못한 도착 확인과 같은 내용으로만 다시 보낼 수 있습니다.'
    else if (allZero) dateMessage = '받은 품목이 없으면 미수령을 확인한 날을 넣어 주세요'

    let reasonMessage: ReactNode = null
    if (errors.arrivalDifferenceReasonCode?.message) reasonMessage = <span className="text-danger">{errors.arrivalDifferenceReasonCode.message}</span>
    else if (!hasDifference) reasonMessage = '차이 없음'

    const lockedField = 'bg-surface-readonly text-text-secondary'

    return (
        <Card title="도착 정보" hint={`받은 수량만 ${branchLabel} 재고에 반영, 확정 후 수정 불가`}>
            <div className="grid grid-cols-2 gap-x-6 gap-y-5 px-6 py-5">
                <div className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between">
                        <label htmlFor={`${id}-date`} className="text-caption-strong text-text-secondary">
                            도착일<span className="text-danger" aria-hidden> *</span>
                        </label>
                        <span className="text-caption text-text-hint">{shippedDate ? `출고일 ${shippedDate}부터 오늘까지` : '오늘까지'}</span>
                    </div>
                    {/* 날짜 칸에는 요일이 없어서 확인 모달에서 요일을 보임 */}
                    <Controller
                        name="receivedDate"
                        control={control}
                        render={({ field }) => (
                            <DateInput
                                id={`${id}-date`}
                                label="도착일"
                                required
                                value={field.value}
                                onChange={field.onChange}
                                onBlur={field.onBlur}
                                ref={field.ref}
                                min={shippedDate ?? undefined}
                                max={seoulToday()}
                                readOnly={fixed}
                                invalid={!!errors.receivedDate}
                                describedBy={dateMessage ? `${id}-date-message` : undefined}
                            />
                        )}
                    />
                    {dateMessage && (
                        <p id={`${id}-date-message`} className="text-caption text-text-secondary">
                            {dateMessage}
                        </p>
                    )}
                </div>

                {/* 확인자는 표시용(서버가 토큰으로 기록). 직급은 로그인 응답에 없어 뺌 */}
                <div className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between">
                        <span className="text-caption-strong text-text-secondary">확인자</span>
                        <span className="text-caption text-text-hint">로그인 사용자</span>
                    </div>
                    <p className="flex h-10 items-center gap-2 rounded-md border border-border-input bg-surface-readonly px-3.5">
                        <span className="text-body-strong text-text">{user.name}</span>
                        <span className="truncate text-caption text-text-secondary">
                            {tenancyName && tenancyName !== '—' ? `${user.employeeNumber}, ${tenancyName}` : user.employeeNumber}
                        </span>
                    </p>
                </div>

                <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${id}-reason`} className="text-caption-strong text-text-secondary">
                        차이 사유{hasDifference && <span className="text-danger" aria-hidden> *</span>}
                    </label>
                    {/* 사유는 주문에 하나 */}
                    <div className="relative">
                        <select
                            id={`${id}-reason`}
                            disabled={reasonLocked}
                            aria-required={hasDifference || undefined}
                            aria-invalid={errors.arrivalDifferenceReasonCode ? true : undefined}
                            aria-describedby={reasonMessage ? `${id}-reason-message` : undefined}
                            {...register('arrivalDifferenceReasonCode')}
                            className={`h-10 w-full appearance-none rounded-md border pr-9 pl-3.5 text-body outline-none ${
                                reasonLocked ? `cursor-not-allowed ${lockedField}` : `cursor-pointer bg-white ${reasonCode === '' ? 'text-text-hint' : 'text-text'}`
                            } ${errors.arrivalDifferenceReasonCode ? 'border-danger' : 'border-border-input focus:border-primary'}`}
                        >
                            {/* 고르기 전 자리. 다시 고를 수는 없게 disabled */}
                            <option value="" disabled>
                                사유를 선택해 주세요
                            </option>
                            {SALES_ORDER_DIFFERENCE_REASONS.map((code) => (
                                <option key={code} value={code} className="text-text">
                                    {DIFFERENCE_REASON_LABEL[code]}
                                </option>
                            ))}
                        </select>
                        <IconChevronDown size={14} aria-hidden className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-text-secondary" />
                    </div>
                    {reasonMessage && (
                        <p id={`${id}-reason-message`} className="text-caption text-text-secondary">
                            {reasonMessage}
                        </p>
                    )}
                </div>

                <div className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between">
                        <label htmlFor={`${id}-note`} className="text-caption-strong text-text-secondary">
                            메모{noteRequired && <span className="text-danger" aria-hidden> *</span>}
                        </label>
                        <span className="text-caption text-text-hint">
                            {note.length} / {ARRIVE_NOTE_MAX}
                        </span>
                    </div>
                    {/* 차이가 없으면 disabled, 고정이면 readOnly(글은 그대로 읽히게) */}
                    <textarea
                        id={`${id}-note`}
                        disabled={!hasDifference}
                        readOnly={fixed}
                        maxLength={ARRIVE_NOTE_MAX}
                        rows={3}
                        placeholder="차이에 대한 자세한 내용 (사유가 '기타'면 꼭 적어 주세요)"
                        aria-required={noteRequired || undefined}
                        aria-invalid={errors.arrivalDifferenceNote ? true : undefined}
                        aria-describedby={errors.arrivalDifferenceNote ? `${id}-note-error` : undefined}
                        {...register('arrivalDifferenceNote')}
                        className={`h-18 resize-none rounded-md border px-3.5 py-2.5 text-body outline-none placeholder:text-text-hint ${
                            !hasDifference ? `cursor-not-allowed ${lockedField}` : fixed ? `${lockedField}` : 'bg-white text-text'
                        } ${errors.arrivalDifferenceNote ? 'border-danger' : 'border-border-input focus:border-primary'}`}
                    />
                    {errors.arrivalDifferenceNote && (
                        <p id={`${id}-note-error`} className="text-caption text-danger">
                            {errors.arrivalDifferenceNote.message}
                        </p>
                    )}
                </div>
            </div>
        </Card>
    )
}

// 출고됨이 아닌 주문. 도착 확인이 끝났으면 상세로 안내하고, 그 밖은 지금 상태를 알림
function NotArrivable({ soNumber, status }: { soNumber: string; status: SalesOrderStatus }) {
    const returnToDetail = useReturnToDetail(`/sales-orders/${soNumber}`)
    const received = status === 'RECEIVED'
    return (
        <StateMessage
            title={received ? '도착 확인이 끝난 발주 요청입니다' : '도착 확인할 수 없는 발주 요청입니다'}
            description={
                received
                    ? '도착일과 받은 수량은 발주 상세에서 볼 수 있습니다.'
                    : `지금 상태는 ${SALES_ORDER_STATUS_LABEL[status]}입니다. 도착 확인은 출고됨 상태에서만 할 수 있습니다.`
            }
            action={
                <Button variant="secondary" onClick={returnToDetail} className="w-30">
                    발주 상세
                </Button>
            }
        />
    )
}
