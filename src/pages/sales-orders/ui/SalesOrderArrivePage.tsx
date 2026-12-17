// SO-06 도착 확인 — 지점(BRANCH_MANAGER, BRANCH_STAFF — 라우트 RequireRole BRANCH)이 자기 지점의 출고됨 주문을 받은 수량으로 확정
// (화면 명세 SO-06, FR-SO-10). 주문 단위로 한 번, 받은 수량만 지점 재고에 더함(FR-IF-02).
// 화면 상태 4가지는 SO-02, SO-03과 같음: 불러오는 중, 내용, 찾을 수 없음(404), 조회 실패(CM-10). 출고됨이 아니면 양식 대신 안내
// (SO-03 결정 ⑨와 같은 이유 — 모바일이나 같은 지점의 다른 사람이 먼저 확정했으면 이유를 알려 줌).
// 바깥(ArriveView)은 조회, 복구 상태, 처리 훅, 안내만 맡고, 양식은 상세가 출고됨으로 온 뒤 안쪽 ArriveForm으로 만듦(SO-06 설계 결정 ①).
// [도착 확정]: 화면 검증 → 확인 모달(CM-04) → 도착(SO-API-08) → 성공이면 토스트와 SO-02로, 실패면 칸 오류, 토스트, 결과 확인(CM-08)
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useParams } from 'react-router'
import { useForm, useWatch, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { IconChevronDown } from '@tabler/icons-react'
import { failureOf, isAlreadyApplied, RecoveryNotice, refusalMessage, sessionGeneration } from '@/features/order-recovery'
import {
    ApiError,
    SALES_ORDER_DIFFERENCE_REASONS,
    useArriveSalesOrder,
    useSalesOrder,
    useTenancyName,
    type ArriveSalesOrderBody,
    type SalesOrderDetail,
    type SalesOrderStatus,
} from '@/shared/api'
import { useAuthStore, type AuthUser } from '@/shared/auth'
import { seoulToday, useGoBack, useReturnToDetail } from '@/shared/lib'
import { Button, Card, ConfirmModal, DetailLoading, InfoCell, InfoGrid, StateMessage, useToast } from '@/shared/ui'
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
import { DIFFERENCE_REASON_LABEL, formatDateWithWeekday, fromWarehouseLabel, orderSummaryLine, summaryOf } from '../model/salesOrderDetail'
import { SALES_ORDER_STATUS_LABEL } from '../model/salesOrderList'
import { ArriveLinesCard } from './ArriveLinesCard'
import { OrderHeader, OrderLoadFailed, OrderNotFound } from './detailParts'

// 주소의 번호를 key로 본문을 새로 만듦 — 방문 기록으로 다른 주문의 도착 화면으로 바로 옮겨도 앞 주문의 입력이 남지 않게(SO-02, SO-03과 같음)
export function SalesOrderArrivePage() {
    const { soNumber = '' } = useParams()
    return <ArriveView key={soNumber} soNumber={soNumber} />
}

type ArriveMutation = ReturnType<typeof useArriveSalesOrder>

function ArriveView({ soNumber }: { soNumber: string }) {
    const user = useAuthStore((s) => s.user)
    // 들어올 때 늘 새로 받음 — 모바일(AC-21)이나 같은 지점의 다른 사람이 먼저 확정했을 수 있어서(SO-06 설계 3-1, SO-03은 현재고 때문)
    const order = useSalesOrder(soNumber, { refetchOnMount: 'always' })
    // 이 주문만 — 결과 확인(CM-08), 처리했지만 못 받음, 고정 본문은 SO-02, SO-04와 같은 주문별 복구 상태에서 읽음
    const recovery = useOrderRecovery(
        {
            dataUpdatedAt: order.dataUpdatedAt,
            isError: order.isError,
            isFetching: order.isFetching,
            refetch: order.refetch,
        },
        soNumber,
    )
    // 처리 훅과 보낸 순간의 상세는 바깥에 둠 — 성공하면 처리 훅이 다시 받기를 기다리는 동안 캐시가 먼저 도착완료로 바뀌는데, 그 상세로
    // 그리면 이동 전에 '끝난' 안내가 번쩍이고 안쪽 양식이 내려가 SO-02로 옮기는 호출별 콜백이 불리지 않음. 그래서 보내는 중과 막 성공했을
    // 때는 보낸 순간의 상세(sent)로 그려 양식을 그대로 둠(SO-03 설계 3-1과 같은 이유)
    const arrive = useArriveSalesOrder()
    const [sent, setSent] = useState<SalesOrderDetail | null>(null)

    if (!user) return null // RequireAuth 안쪽이라 오지 않음

    const drawn = (arrive.isPending || arrive.isSuccess) && sent ? sent : order.data

    // 데이터 → 오류 → 로딩 순(SO-02와 같음). 도착할 수 있는지는 상세 버튼과 같은 규칙(actionsFor: 자기 지점 + 출고됨) — 라우트가
    // 지점만 들이고 다른 지점 주문은 서버가 404라, 거짓이면 출고됨이 아닌 주문
    let body: ReactNode
    if (drawn) {
        body = actionsFor(actionTargetOf(drawn), user).arrive ? (
            <ArriveForm order={drawn} user={user} recovery={recovery} arrive={arrive} onSend={setSent} />
        ) : (
            <NotArrivable soNumber={soNumber} status={drawn.status} />
        )
    }
    // 없는 번호, 다른 지점 주문 — 있는지 숨김(공통 규칙 404)
    else if (order.error instanceof ApiError && order.error.status === 404) body = <OrderNotFound />
    else if (order.isError) body = <OrderLoadFailed onRetry={() => void order.refetch()} />
    else body = <DetailLoading />

    return (
        <div className="flex flex-col gap-4 px-8 pt-7 pb-8">
            {/* 제목 글자는 명세 화면 이름과 위치 줄대로 "도착 확인"(Figma 제목 "도착 입고 확인"과 다름, SO-06 설계 결정 ⑨).
                뒤로는 온 곳으로, 기록이 없으면 상세로(SO-03과 같음) */}
            <OrderHeader soNumber={soNumber} status={drawn?.status} page="도착 확인" backTo={`/sales-orders/${soNumber}`} />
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

// 확인 모달에 띄운 도착 — 화면 검증을 통과한 순간의 본문과 상세(모달이 열린 동안 뒤 화면은 잠겨 바뀌지 않음)
type Confirming = { body: ArriveSalesOrderBody; order: SalesOrderDetail }

type ArriveFormProps = {
    order: SalesOrderDetail // 출고됨
    user: AuthUser
    recovery: SalesOrderRecovery
    arrive: ArriveMutation
    onSend: (snapshot: SalesOrderDetail) => void // 보낸 순간의 상세를 바깥에 남김
}

// 양식 — 이 컴포넌트가 만들어질 때(상세가 출고됨으로 처음 왔을 때) 그 줄로 처음 값을 한 번 만듦. useForm의 defaultValues는 처음 한 번만
// 읽어, 상세를 다시 받아도(창 포커스, 결과 확인) 세던 수량이 지워지지 않음(SO-06 설계 결정 ①). 다른 안(위에서 useForm, 상세가 오면 reset)은
// 다시 받을 때마다 '언제 reset하지 않을지'를 따로 지켜야 함
function ArriveForm({ order, user, recovery, arrive, onSend }: ArriveFormProps) {
    const { soNumber } = order
    const showToast = useToast()
    const goBack = useGoBack(`/sales-orders/${soNumber}`)
    const returnToDetail = useReturnToDetail(`/sales-orders/${soNumber}`)
    // 결과를 모른 도착의 본문 — 고정 본문이 도착 것일 때만(출고 본문은 출고됨이 되기 전 것이라 이 화면에 오지 않음)
    const fixed = recovery.fixedBodyOf(soNumber)
    const fixedBody = fixed?.action === 'arrive' ? fixed.body : null

    // 처음 값은 한 번(고정 본문 또는 출고 수량과 오늘). today는 자정 처리에서 '손대지 않았는지'를 볼 때 쓰는 처음 날짜 — 고정 본문으로 시작했으면 없음.
    // 스키마도 한 번: 출고일과 줄 출고 수량은 출고됨 주문에서 바뀌지 않음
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

    // 입력이 바뀔 때마다 다시 셈 — 줄 차이, 칩, 사유와 메모 칸 잠금, 전부 0 안내(SO-06 설계 3-2)
    const lines = useWatch({ control, name: 'lines' })
    const { differences, differenceCount, allZero } = arriveSummaryOf(order.lines, lines)
    const branchName = useTenancyName(order.toWarehouseCode)
    const branchLabel = branchName && branchName !== '—' ? branchName : order.toWarehouseCode // 소속 목록을 못 받으면 코드

    const [confirming, setConfirming] = useState<Confirming | null>(null)

    // 서버 400 칸으로 커서는 모달이 닫힌 뒤에 옮김 — 열린 동안 뒤 화면은 inert라 focus가 무시되고, 닫히면 dialog가 연 버튼으로
    // 커서를 돌려줌. 모달(자식)의 effect가 먼저 돈 뒤 이 effect가 칸으로 옮김(SO-03, SO-05와 같은 방식)
    const focusAfterClose = useRef<ArriveFieldName | null>(null)
    useEffect(() => {
        if (confirming || !focusAfterClose.current) return
        setFocus(focusAfterClose.current)
        focusAfterClose.current = null
    }, [confirming, setFocus])

    // 고정 본문이 양식을 만든 뒤에 생기면(응답 전에 나갔다 다시 연 화면에서 앞 요청이 503으로 끝남) 양식 전체를 그 본문으로 — 칸이
    // 읽기 전용이라 다른 값으로 남으면 다시 보낼 수 없음(SO-03 고정 출고일과 같은 이유, PR #70 리뷰). 고정이 풀리면 값은 그대로 두고 고치게 함
    useEffect(() => {
        if (fixedBody) reset(fixedArriveFormValues(fixedBody))
    }, [fixedBody, reset])

    // [도착 확정] 잠금 — 이 주문의 결과를 모르거나 바뀐 상태를 아직 못 받음(같은 주문 전체, CM 공통), 이 화면이 보낸 도착이 성공해
    // 상세로 옮기는 중. 버튼은 다시 불러온 상태 + 권한으로만 그림(12/2)
    const locked = recovery.lockOf(soNumber) !== null || arrive.isSuccess

    // 확정을 누름 — 손대지 않은 채 자정을 넘긴 화면이면 오늘로 바꾼 뒤 검사(어제 날짜로 조용히 기록되지 않게, SO-03 설계 3-2와 같음).
    // 결과를 모른 도착이 있으면 그 본문으로만(칸도 그 값이고 읽기 전용)
    const onSubmit = (e: FormEvent<HTMLFormElement>) => {
        const today = seoulToday()
        if (fixedBody === null && initial.today !== null && initial.today !== today && getValues('receivedDate') === initial.today) {
            setValue('receivedDate', today)
        }
        void handleSubmit((values) => setConfirming({ body: fixedBody ?? toArriveBody(values, order.lines), order }))(e)
    }

    // 결과는 mutateAsync의 약속으로 받음 — 응답 전에 화면을 나가도 토스트, 잠금, 결과 확인이 기록되게(useRunOrderAction 주석).
    // 상세로 옮기기와 칸 오류는 호출별 콜백에 — 화면이 있을 때만 불림(TanStack Query). 그사이 사용자가 바뀌었으면 결과를 버림(SO-03과 같음)
    const send = () => {
        if (!confirming) return
        const { body, order: snapshot } = confirming
        // 모달을 연 뒤에 이 주문이 잠겼거나 본문이 고정됐는데 다른 본문이면 보내지 않고 닫음 — 닫으면 뒤의 띠와 읽기 전용 칸이 이유를 알림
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
                    // 400 — details 키를 칸에 붙여 칸 아래 서버 문구(줄 키는 그 줄 칸, 결정 ⑪). 붙일 칸이 없으면 아래에서 토스트.
                    // 호출별 콜백은 약속보다 먼저 불려(같은 처리 안에서) 아래 실패 쪽이 결과를 봄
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
                    setConfirming(null) // 닫고 알림 — 열린 동안은 토스트가 dim 아래에 가려짐
                    // 422 다른 내용으로 이미 반영됨 — 서버 문구 토스트, 다시 보내지 않고 결과 확인(SO-03 설계 결정 ⑤, #118). 처음 요청의
                    // 본문을 몰라 고정하지 않음
                    if (isAlreadyApplied(error)) {
                        showToast({ message: (error as ApiError).message })
                        recovery.start(soNumber, 'arrive', 'applied')
                        return
                    }
                    const failure = failureOf(error, { changesStock: true })
                    // 응답 없음, 503, 5xx — 서버가 받았는지 모름. 다시 보낼 때 같은 수량과 도착일로만(명세 SO-06, SO-06 설계 결정 ⑤)
                    if (failure === 'unknown') {
                        recovery.fixBody(soNumber, { action: 'arrive', body })
                        recovery.start(soNumber, 'arrive')
                        return
                    }
                    if (failure !== 'refused') return
                    const refused = error as ApiError
                    // 서버가 그 본문을 받지 않았다고 확정한 답(400 칸 오류)일 때만 고정 본문을 풂(SO-03과 같은 기준).
                    // 409 SO_STATUS_CONFLICT는 풀지 않음: 출고됨이 아님 말고도 '이미 도착 처리 중'(앞 요청이 아직 처리 중)과
                    // '처음 요청과 다른 내용'에 같은 코드로 와서(Sales SalesOrderService.arriveSalesOrder), 풀면 앞 요청이 끝나기 전에
                    // 다른 값으로 보낼 수 있고 그 뒤로는 처음 값을 몰라 409만 받음(#112). 출고됨이 아님이면 다시 받은 상태로 '끝난' 안내
                    if (refused.code === 'VALIDATION_ERROR') recovery.releaseBody(soNumber)
                    if (refused.code === 'VALIDATION_ERROR' && fieldErrorShown) return
                    // 그 밖(409 상태 충돌, 받는 창고 비활성, 권한 등)은 서버 문구 토스트. 칸에 못 붙인 400은 details의 서버 문구(Inventory가
                    // 넘긴 줄 사유 등, #118). 재조회는 처리 훅이 걸어 둠(12/2) — 다시 받은 상태가 도착완료면 '끝난' 안내로 바뀜
                    showToast({ message: refusalMessage(refused) })
                },
            )
    }

    return (
        <>
            <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
                {/* 명세 SO-06 '본사 출고일, 출고 창고, 받는 창고(고정)' 세 칸. Figma의 요청과 승인 줄, 도착 희망일은 명세에 없어 안 만듦(결정 ⑦) */}
                <Card title="발주 요약">
                    <InfoGrid columns={3}>
                        {/* 출고됨이면 출고일이 늘 있음. 없으면(서버 오류) "—" */}
                        <InfoCell label="본사 출고일" value={order.shippedDate ? formatDateWithWeekday(order.shippedDate) : '—'} />
                        {/* 이름이 없으면(확인 대기, 신다솔 ⑬) 코드만 값으로(SO-03과 같음) */}
                        <InfoCell label="출고 창고" value={fromWarehouseLabel(order)} meta={order.fromWarehouseName ? order.fromWarehouseCode : undefined} />
                        <InfoCell label="받는 창고 (주문에 고정)" value={branchLabel} meta={order.toWarehouseCode} />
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

            {/* CM-04 확인 모달 — 문구는 명세에 없어 웹이 정함(SO-06 설계 3-5, 결정 ⑥). 대상 줄은 승인, 취소, 출고 모달과 같은 꼴.
                도착은 위험 동작이 아니라 주 버튼이고, 주문당 한 번이라 '고칠 수 없습니다'를 결과 줄에(FR-SO-10, AC-17) */}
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
    hasDifference: boolean // 셀 수 있는 줄 중 차이가 있음 — 사유와 메모 칸을 엶
    allZero: boolean
    fixed: boolean // 결과를 모른 도착의 본문으로 고정 — 모든 칸 읽기 전용
}

// '도착 정보' 카드 — 2열 2줄: 도착일, 확인자 / 차이 사유, 메모(Figma 18:811 배치, 명세 SO-06 칸).
// 차이가 없으면 사유와 메모 칸은 보이되 잠금. 잠금은 HTML disabled 속성만 씀 — RHF register의 disabled 옵션은 그 값을 제출 값에서 빼서,
// 고른 사유가 양식에 남아 있다가 수량을 다시 바꿔 차이가 생기면 그대로 돌아오게(SO-06 설계 결정 ③). 보낼 때는 차이가 없으면 둘 다 null
function ArriveInfoCard({ register, control, errors, shippedDate, branchLabel, user, hasDifference, allZero, fixed }: ArriveInfoCardProps) {
    const id = useId()
    const tenancyName = useTenancyName(user.tenancyCode)
    const reasonCode = useWatch({ control, name: 'arrivalDifferenceReasonCode' })
    const note = useWatch({ control, name: 'arrivalDifferenceNote' })
    const noteRequired = hasDifference && reasonCode === 'OTHER' // 기타면 메모 필수, 다른 사유면 선택(거절 양식과 같은 규칙)
    const reasonLocked = !hasDifference || fixed // select는 readOnly가 없어 고정일 때도 disabled(속성만이라 값은 남음)

    // 칸 아래 글 — 오류가 먼저. 도착일은 고정 안내(양식 전체가 읽기 전용인 이유), 전부 0이면 미수령 확인일이라는 안내
    let dateMessage: ReactNode = null
    if (errors.receivedDate?.message) dateMessage = <span className="text-danger">{errors.receivedDate.message}</span>
    else if (fixed) dateMessage = '응답을 받지 못한 도착 확인과 같은 내용으로만 다시 보낼 수 있습니다. 이 탭을 새로 고치거나 로그아웃하면 풀립니다.'
    else if (allZero) dateMessage = '받은 품목이 없으면 미수령을 확인한 날을 넣어 주세요'

    let reasonMessage: ReactNode = null
    if (errors.arrivalDifferenceReasonCode?.message) reasonMessage = <span className="text-danger">{errors.arrivalDifferenceReasonCode.message}</span>
    else if (!hasDifference) reasonMessage = '차이가 없어 고르지 않아요'

    const lockedField = 'bg-surface-readonly text-text-secondary'

    return (
        <Card title="도착 정보" hint={`확정하면 받은 수량만 ${branchLabel} 재고에 더해지고, 주문당 한 번만 확정할 수 있어요`}>
            <div className="grid grid-cols-2 gap-x-6 gap-y-5 px-6 py-5">
                <div className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between">
                        <label htmlFor={`${id}-date`} className="text-caption-strong text-text-secondary">
                            도착일<span className="text-danger" aria-hidden> *</span>
                        </label>
                        <span className="text-caption text-text-hint">{shippedDate ? `출고일 ${shippedDate}부터 오늘까지` : '오늘까지'}</span>
                    </div>
                    {/* 브라우저 기본 날짜 칸. 고를 수 있는 범위는 출고일부터 서울 기준 오늘(FR-SO-10). 요일과 '오늘' 표시는 기본 날짜 칸으로
                        못 그려 안 만듦(SO-03과 같음) — 확인 모달 결과 줄에 요일을 보임 */}
                    <input
                        id={`${id}-date`}
                        type="date"
                        min={shippedDate ?? undefined}
                        max={seoulToday()}
                        readOnly={fixed}
                        aria-required
                        aria-invalid={errors.receivedDate ? true : undefined}
                        aria-describedby={dateMessage ? `${id}-date-message` : undefined}
                        {...register('receivedDate')}
                        className={`h-10 rounded-md border px-3.5 text-body text-text outline-none ${fixed ? 'bg-surface-readonly' : 'bg-white'} ${
                            errors.receivedDate ? 'border-danger' : 'border-border-input focus:border-primary'
                        }`}
                    />
                    {dateMessage && (
                        <p id={`${id}-date-message`} className="text-caption text-text-secondary">
                            {dateMessage}
                        </p>
                    )}
                </div>

                {/* 확인자 — 보내지 않는 표시용(서버가 토큰으로 기록). 로그인 정보의 이름과 사번, 소속 이름. 직급은 로그인 응답에 없어 뺌
                    (SO-06 설계 결정 ⑧ — 다른 안 MY-01 내 정보 API는 요청 하나와 그 실패 처리가 늘어남) */}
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
                    {/* 브라우저 기본 <select>(거절 양식과 같은 이유 — 필터 줄 Select는 '전체'가 있는 필터용). 사유는 주문에 하나(FR-SO-10) */}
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
                            {/* 고르기 전 자리 — 다시 고를 수는 없게 disabled */}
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
                    {/* 차이가 없으면 disabled(사유와 같은 이유), 고정이면 readOnly(글은 그대로 읽히게) */}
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

// 출고됨이 아닌 주문 — 도착 확인이 끝났으면 결과는 상세에서, 그 밖(요청됨, 승인됨, 거절됨, 취소됨)은 지금 상태와 도착 확인할 수 있는 상태를 알림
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
