// SO-06 도착 확인 — 지점(BRANCH_MANAGER, BRANCH_STAFF — 라우트 RequireRole BRANCH)이 자기 지점의 출고됨 주문을 받은 수량으로 확정
// (화면 명세 SO-06, FR-SO-10). 주문 단위로 한 번, 받은 수량만 지점 재고에 더함(FR-IF-02).
// 화면 상태 4가지는 SO-02, SO-03과 같음: 불러오는 중, 내용, 찾을 수 없음(404), 조회 실패(CM-10). 출고됨이 아니면 양식 대신 안내
// (SO-03 결정 ⑨와 같은 이유 — 모바일이나 같은 지점의 다른 사람이 먼저 확정했으면 이유를 알려 줌).
// 바깥(ArriveView)은 조회, 복구 상태, 안내만 맡고, 양식은 상세가 출고됨으로 온 뒤 안쪽 ArriveForm으로 만듦(SO-06 설계 결정 ①)
import { useId, useState, type ReactNode } from 'react'
import { useParams } from 'react-router'
import { useForm, useWatch, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form'
import { IconChevronDown } from '@tabler/icons-react'
import { ApiError, SALES_ORDER_DIFFERENCE_REASONS, useSalesOrder, useTenancyName, type SalesOrderDetail, type SalesOrderStatus } from '@/shared/api'
import { useAuthStore, type AuthUser } from '@/shared/auth'
import { seoulToday } from '@/shared/lib'
import { Button, StateMessage } from '@/shared/ui'
import { ARRIVE_NOTE_MAX, arriveFormDefaults, arriveSummaryOf, type ArriveFormValues } from '../model/arriveForm'
import { useOrderRecovery } from '../model/orderRecovery'
import { actionsFor, actionTargetOf } from '../model/salesOrderActions'
import { DIFFERENCE_REASON_LABEL, formatDateWithWeekday, fromWarehouseLabel } from '../model/salesOrderDetail'
import { SALES_ORDER_STATUS_LABEL } from '../model/salesOrderList'
import { useReturnToDetail } from '../model/useGoBack'
import { ArriveLinesCard } from './ArriveLinesCard'
import { Card, DetailHeader, InfoCell, InfoGrid, LoadingBody, OrderLoadFailed, OrderNotFound } from './detailParts'
import { RecoveryNotice } from './RecoveryNotice'

// 주소의 번호를 key로 본문을 새로 만듦 — 방문 기록으로 다른 주문의 도착 화면으로 바로 옮겨도 앞 주문의 입력이 남지 않게(SO-02, SO-03과 같음)
export function SalesOrderArrivePage() {
    const { soNumber = '' } = useParams()
    return <ArriveView key={soNumber} soNumber={soNumber} />
}

function ArriveView({ soNumber }: { soNumber: string }) {
    const user = useAuthStore((s) => s.user)
    // 들어올 때 늘 새로 받음 — 모바일(AC-21)이나 같은 지점의 다른 사람이 먼저 확정했을 수 있어서(SO-06 설계 3-1, SO-03은 현재고 때문)
    const order = useSalesOrder(soNumber, { refetchOnMount: 'always' })
    // 이 주문만 — 결과 확인(CM-08), 처리했지만 못 받음은 SO-02, SO-04와 같은 주문별 복구 상태에서 읽음
    const recovery = useOrderRecovery(
        {
            dataUpdatedAt: order.dataUpdatedAt,
            isError: order.isError,
            isFetching: order.isFetching,
            refetch: order.refetch,
        },
        soNumber,
    )

    if (!user) return null // RequireAuth 안쪽이라 오지 않음

    // 데이터 → 오류 → 로딩 순(SO-02와 같음). 도착할 수 있는지는 상세 버튼과 같은 규칙(actionsFor: 자기 지점 + 출고됨) — 라우트가
    // 지점만 들이고 다른 지점 주문은 서버가 404라, 거짓이면 출고됨이 아닌 주문
    let body: ReactNode
    if (order.data) {
        body = actionsFor(actionTargetOf(order.data), user).arrive ? (
            <ArriveForm order={order.data} user={user} />
        ) : (
            <NotArrivable soNumber={soNumber} status={order.data.status} />
        )
    }
    // 없는 번호, 다른 지점 주문 — 있는지 숨김(공통 규칙 404)
    else if (order.error instanceof ApiError && order.error.status === 404) body = <OrderNotFound />
    else if (order.isError) body = <OrderLoadFailed onRetry={() => void order.refetch()} />
    else body = <LoadingBody />

    return (
        <div className="flex flex-col gap-4 px-8 pt-7 pb-8">
            {/* 제목 글자는 명세 화면 이름과 위치 줄대로 "도착 확인"(Figma 제목 "도착 입고 확인"과 다름, SO-06 설계 결정 ⑨).
                뒤로는 온 곳으로, 기록이 없으면 상세로(SO-03과 같음) */}
            <DetailHeader soNumber={soNumber} status={order.data?.status} page="도착 확인" backTo={`/sales-orders/${soNumber}`} />
            {recovery.notices.map(({ soNumber: key, lock }) => (
                <RecoveryNotice key={key} lock={lock} retrying={order.isFetching} onRetry={() => recovery.retry(key)} />
            ))}
            {body}
        </div>
    )
}

type ArriveFormProps = {
    order: SalesOrderDetail // 출고됨
    user: AuthUser
}

// 양식 — 이 컴포넌트가 만들어질 때(상세가 출고됨으로 처음 왔을 때) 그 줄로 처음 값을 한 번 만듦. useForm의 defaultValues는 처음 한 번만
// 읽어, 상세를 다시 받아도(창 포커스, 결과 확인) 세던 수량이 지워지지 않음(SO-06 설계 결정 ①). 다른 안(위에서 useForm, 상세가 오면 reset)은
// 다시 받을 때마다 '언제 reset하지 않을지'를 따로 지켜야 함
function ArriveForm({ order, user }: ArriveFormProps) {
    const [defaults] = useState(() => arriveFormDefaults(order))
    const {
        register,
        control,
        formState: { errors },
    } = useForm<ArriveFormValues>({ defaultValues: defaults })
    // 입력이 바뀔 때마다 다시 셈 — 줄 차이, 칩, 사유와 메모 칸 잠금, 전부 0 안내(SO-06 설계 3-2)
    const lines = useWatch({ control, name: 'lines' })
    const { differences, differenceCount, allZero } = arriveSummaryOf(order.lines, lines)
    const branchName = useTenancyName(order.toWarehouseCode)
    const branchLabel = branchName && branchName !== '—' ? branchName : order.toWarehouseCode // 소속 목록을 못 받으면 코드

    return (
        <div className="flex flex-col gap-4">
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
            <ArriveLinesCard order={order} control={control} differences={differences} differenceCount={differenceCount} />
            <ArriveInfoCard
                register={register}
                control={control}
                errors={errors}
                shippedDate={order.shippedDate}
                branchLabel={branchLabel}
                user={user}
                hasDifference={differenceCount > 0}
                allZero={allZero}
            />
        </div>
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
}

// '도착 정보' 카드 — 2열 2줄: 도착일, 확인자 / 차이 사유, 메모(Figma 18:811 배치, 명세 SO-06 칸).
// 차이가 없으면 사유와 메모 칸은 보이되 잠금. 잠금은 HTML disabled 속성만 씀 — RHF register의 disabled 옵션은 그 값을 제출 값에서 빼서,
// 고른 사유가 양식에 남아 있다가 수량을 다시 바꿔 차이가 생기면 그대로 돌아오게(SO-06 설계 결정 ③). 보낼 때는 차이가 없으면 둘 다 null
function ArriveInfoCard({ register, control, errors, shippedDate, branchLabel, user, hasDifference, allZero }: ArriveInfoCardProps) {
    const id = useId()
    const tenancyName = useTenancyName(user.tenancyCode)
    const reasonCode = useWatch({ control, name: 'arrivalDifferenceReasonCode' })
    const note = useWatch({ control, name: 'arrivalDifferenceNote' })
    const noteRequired = hasDifference && reasonCode === 'OTHER' // 기타면 메모 필수, 다른 사유면 선택(거절 양식과 같은 규칙)

    // 칸 아래 글 — 오류가 먼저. 도착일은 전부 0이면 미수령 확인일이라는 안내, 사유는 차이가 없어 잠근 이유
    let dateMessage: ReactNode = null
    if (errors.receivedDate?.message) dateMessage = <span className="text-danger">{errors.receivedDate.message}</span>
    else if (allZero) dateMessage = '받은 품목이 없으면 미수령을 확인한 날을 넣어 주세요'

    let reasonMessage: ReactNode = null
    if (errors.arrivalDifferenceReasonCode?.message) reasonMessage = <span className="text-danger">{errors.arrivalDifferenceReasonCode.message}</span>
    else if (!hasDifference) reasonMessage = '차이가 없어 고르지 않아요'

    const lockedField = 'cursor-not-allowed bg-surface-readonly text-text-secondary'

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
                        못 그려 안 만듦(SO-03과 같음) */}
                    <input
                        id={`${id}-date`}
                        type="date"
                        min={shippedDate ?? undefined}
                        max={seoulToday()}
                        aria-required
                        aria-invalid={errors.receivedDate ? true : undefined}
                        aria-describedby={dateMessage ? `${id}-date-message` : undefined}
                        {...register('receivedDate')}
                        className={`h-10 rounded-md border bg-white px-3.5 text-body text-text outline-none ${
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
                            disabled={!hasDifference}
                            aria-required={hasDifference || undefined}
                            aria-invalid={errors.arrivalDifferenceReasonCode ? true : undefined}
                            aria-describedby={reasonMessage ? `${id}-reason-message` : undefined}
                            {...register('arrivalDifferenceReasonCode')}
                            className={`h-10 w-full appearance-none rounded-md border pr-9 pl-3.5 text-body outline-none ${
                                !hasDifference ? lockedField : `cursor-pointer bg-white ${reasonCode === '' ? 'text-text-hint' : 'text-text'}`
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
                    <textarea
                        id={`${id}-note`}
                        disabled={!hasDifference}
                        maxLength={ARRIVE_NOTE_MAX}
                        rows={3}
                        placeholder="차이에 대한 자세한 내용 (사유가 '기타'면 꼭 적어 주세요)"
                        aria-required={noteRequired || undefined}
                        aria-invalid={errors.arrivalDifferenceNote ? true : undefined}
                        aria-describedby={errors.arrivalDifferenceNote ? `${id}-note-error` : undefined}
                        {...register('arrivalDifferenceNote')}
                        className={`h-18 resize-none rounded-md border px-3.5 py-2.5 text-body outline-none placeholder:text-text-hint ${
                            !hasDifference ? lockedField : 'bg-white text-text'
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
    const returnToDetail = useReturnToDetail(soNumber)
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
