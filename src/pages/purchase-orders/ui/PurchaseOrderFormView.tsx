// PO-02 양식 화면(등록과 수정 공용): 화면 명세 PO-02, 설계 docs/designs/po-purchase-orders.md 3-4, 4-2, 5장 ⑧ ⑩.
// 등록과 수정은 처음 값, 머리, 저장 요청(POST, PATCH), 저장 뒤 갈 곳만 다르고 칸, 검증, 버튼은 같음.
// - [임시저장]: 화면 검증 → 저장 → 상세(PO-03)로, 토스트. 400은 칸 아래
// - [확정]: 화면 검증 + 확정 조건(품목 1줄 이상, 예정일) → 확인 모달 → 저장 → 확정을 이어 부름. 저장이 실패하면 이 화면에 남고,
//   저장 뒤 확정만 실패하면 임시저장으로 남으므로 상세로 가서 안내(명세 PO-02)
// SO-05 등록과 같은 틀(주문 정보 카드 → 주문 품목 카드 → 금액 줄)
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Link, useNavigate } from 'react-router'
import { Controller, useFieldArray, useForm, useWatch, type ControllerRenderProps } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { IconChevronDown, IconPlus } from '@tabler/icons-react'
import { failureOf, refusalMessage, type RecoveryView } from '@/features/order-recovery'
import {
    ApiError,
    useActiveVendorOptions,
    useCreatePurchaseOrder,
    useUpdatePurchaseOrder,
    useWarehouseOptions,
    type PurchaseOrderDetail,
} from '@/shared/api'
import { Button, Card, ConfirmModal, useToast } from '@/shared/ui'
import { estimatedAmount, formatNumber, oneYearLater, seoulToday, useGoBack, useReturnToDetail } from '@/shared/lib'
import { usePurchaseOrderRecovery } from '../model/orderRecovery'
import {
    MAX_LINES,
    NOTE_MAX,
    confirmProblems,
    emptyLine,
    formValuesOf,
    hqWarehouses,
    purchaseOrderFormDefaults,
    purchaseOrderFormSchema,
    savedPricesOf,
    toDraftBody,
    toFieldName,
    toPricedLine,
    toUpdateBody,
    tooLargeQuantityMessage,
    withSavedOption,
    type Option,
    type PurchaseOrderFieldName,
    type PurchaseOrderForm,
} from '../model/purchaseOrderForm'
import { useRunPurchaseOrderAction } from '../model/useRunPurchaseOrderAction'
import { PurchaseLineRow } from './PurchaseLineRow'
import { PurchaseOrderHeader } from './detailParts'

// 이 화면은 처리 잠금과 결과 확인 띠를 그리지 않고, [확정]의 결과만 복구 저장소에 넘김(띠와 잠금은 옮겨 간 PO-03이 그림).
// 그래서 복구 훅에 넘길 화면 데이터가 없음. 등록은 주문번호도 없어 어느 주문의 '확인 못 함'도 다시 시작하지 않게 빈 번호로 부름
const NO_VIEW: RecoveryView = { dataUpdatedAt: 0, isError: false, isFetching: false, refetch: () => Promise.resolve({ isError: false }) }
const NO_ORDER = ''

const PAST_SAVED_DATE = '저장된 예정일이 지났어요. 오늘부터 1년 뒤까지 다시 골라 주세요.' // 화면 명세 PO-02 문구(가운뎃점을 마침표로)

type PurchaseOrderFormViewProps = {
    order?: PurchaseOrderDetail // 수정 모드: 연 순간의 상세(임시저장). 없으면 등록
}

export function PurchaseOrderFormView({ order }: PurchaseOrderFormViewProps) {
    const navigate = useNavigate()
    const showToast = useToast()
    const createOrder = useCreatePurchaseOrder()
    const updateOrder = useUpdatePurchaseOrder()
    const vendors = useActiveVendorOptions()
    const warehouses = useWarehouseOptions()
    const goBack = useGoBack('/purchase-orders') // 등록 [취소]: 온 곳으로(보통 PO-01), 기록이 없으면 목록
    // 수정 [취소]와 저장 뒤: 상세의 [수정]으로 왔으면 뒤로, 아니면 상세로 바꿔 열기(기록에 상세가 두 번 남지 않게, SO-03과 같음)
    const returnToDetail = useReturnToDetail(`/purchase-orders/${order?.poNumber ?? ''}`)
    const leave = (poNumber: string) => (order ? returnToDetail() : navigate(`/purchase-orders/${poNumber}`, { replace: true }))

    const {
        register,
        control,
        handleSubmit,
        setError,
        setFocus,
        formState: { errors },
    } = useForm<PurchaseOrderForm>({
        // 처음 한 번만 쓰임(useForm). 수정은 저장된 값, 단가는 저장 단가
        defaultValues: order ? formValuesOf(order) : purchaseOrderFormDefaults(),
        resolver: zodResolver(purchaseOrderFormSchema),
    })
    const { fields, append, remove, update } = useFieldArray({ control, name: 'lines' })
    const lines = useWatch({ control, name: 'lines' })
    const note = useWatch({ control, name: 'note' })
    const expectedArrivalDate = useWatch({ control, name: 'expectedArrivalDate' })
    const addButtonRef = useRef<HTMLButtonElement>(null)
    const savedPrices = useMemo(() => order && savedPricesOf(order), [order])

    const today = seoulToday() // 서울 기준, 이 PC 시간대와 상관없음
    const pickedSkus = lines.flatMap((line) => (line.item ? [line.item.sku] : []))
    const amount = estimatedAmount(lines.map(toPricedLine))

    // 선택지: 받기 전이나 실패면 undefined. 이름만 보임(PO-01 공급사 필터와 같음). 수정 모드에서 저장된 값이 선택지에 없으면
    // '(비활성)' 줄을 더함(설계 5장 ⑧). 창고는 상세에 이름이 없어(5장 ⑨) 비활성 창고는 코드로
    const vendor = withSavedOption(
        vendors.data?.map((v) => ({ value: v.vendorCode, label: v.name })),
        order ? { value: order.vendorCode, label: order.vendorName } : null,
    )
    const warehouse = withSavedOption(
        warehouses.data && hqWarehouses(warehouses.data).map((w) => ({ value: w.code, label: w.name })),
        order ? { value: order.targetWarehouseCode, label: order.targetWarehouseCode } : null,
    )

    // 저장된 예정일이 오늘보다 앞서면 열 때부터 빨간 칸과 안내(화면 명세 PO-02). 날짜를 바꾸면 사라짐. 그대로 저장하면 화면 검증이 막음
    const savedDate = order?.expectedArrivalDate ?? null
    const dateMessage =
        errors.expectedArrivalDate?.message ?? (savedDate !== null && savedDate < today && expectedArrivalDate === savedDate ? PAST_SAVED_DATE : undefined)
    // 줄 묶음 오류: 서버의 '최대 100줄' 등과 확정 조건 '품목 1개 이상'. 확정 조건은 부품을 고르면 바로 숨김 — RHF는 바뀐 칸(lines.N.item)만
    // 다시 검사해 줄 묶음 오류가 다음 제출까지 남아서(SO-05와 같음)
    const linesError = errors.lines?.type === 'confirm' && pickedSkus.length > 0 ? undefined : errors.lines?.message

    const saving = createOrder.isPending || updateOrder.isPending
    // 확인 모달에 띄운 확정: 화면 검증과 확정 조건을 통과한 순간의 값(모달이 열린 동안 뒤 양식은 잠겨 바뀌지 않음)
    const [confirming, setConfirming] = useState<PurchaseOrderForm | null>(null)

    // [확정]의 두 번째 요청(확정)은 PO-03 버튼과 같은 보내기: 성공 토스트, 거절이면 서버 문구 토스트, 결과 모름이면 결과 확인(CM-08)을
    // 복구 저장소가 맡고, 옮겨 간 PO-03이 그 띠와 잠금을 그림(설계 4-2 '복구 저장소가 화면 이동 뒤에도 이어짐').
    // 응답이 오면(성공, 거절, 결과 모름 모두) 그 주문 상세로. 기다리는 사이 이 화면을 나갔으면 옮기지 않음(토스트는 앱 전체에 뜸)
    const recovery = usePurchaseOrderRecovery(NO_VIEW, order?.poNumber ?? NO_ORDER)
    const confirmedNumber = useRef<string | null>(null)
    const mounted = useRef(false)
    useEffect(() => {
        mounted.current = true
        return () => {
            mounted.current = false
        }
    }, [])
    const { run, pending } = useRunPurchaseOrderAction(recovery, () => {
        if (mounted.current && confirmedNumber.current) leave(confirmedNumber.current)
    })

    // 서버 오류 칸으로 커서는 모달이 닫힌 뒤에(SO-05와 같은 이유: 모달이 열린 동안 뒤 양식은 inert라 focus가 무시됨)
    const focusAfterClose = useRef<PurchaseOrderFieldName | null>(null)
    useEffect(() => {
        if (confirming || !focusAfterClose.current) return
        setFocus(focusAfterClose.current)
        focusAfterClose.current = null
    }, [confirming, setFocus])

    // 저장(등록 POST, 수정 PATCH). 성공이면 주문번호로 then. mutate의 콜백이라 응답 전에 이 화면을 나가면 불리지 않음(TanStack Query):
    // 나간 뒤에 확정을 이어 보내거나 화면을 옮기지 않음
    const saveDraft = (values: PurchaseOrderForm, fromModal: boolean, then: (poNumber: string) => void) => {
        const onError = (error: Error, formIndexes: readonly number[]) => {
            if (fromModal) setConfirming(null) // 모달을 닫고 알림: 열린 동안은 토스트가 dim 아래에 가려짐
            handleSaveError(error, formIndexes, fromModal)
        }
        if (order) {
            const { body, formIndexes } = toUpdateBody(values, order.version)
            updateOrder.mutate({ poNumber: order.poNumber, body }, { onSuccess: () => then(order.poNumber), onError: (e) => onError(e, formIndexes) })
        } else {
            const { body, formIndexes } = toDraftBody(values)
            createOrder.mutate(body, { onSuccess: ({ poNumber }) => then(poNumber), onError: (e) => onError(e, formIndexes) })
        }
    }

    const save = (values: PurchaseOrderForm) => {
        if (saving) return // 버튼이 잠겨 있지만, 칸에서 Enter로 다시 제출하는 경우까지 막음
        saveDraft(values, false, (poNumber) => {
            showToast({ message: `${poNumber} 구매 주문을 임시저장했습니다.` }) // 설계 4-2, 말투는 PO-03 처리 토스트와 같게
            leave(poNumber)
        })
    }

    // [확정]: 스키마(초안 기준)를 통과한 뒤 확정 조건을 더 봄(설계 5장 ⑩). 걸리면 칸 아래 오류, 커서는 위 칸부터(예정일 → 첫 줄 부품)
    const openConfirm = (values: PurchaseOrderForm) => {
        const problems = confirmProblems(values)
        if (problems.expectedArrivalDate) setError('expectedArrivalDate', { type: 'confirm', message: problems.expectedArrivalDate })
        if (problems.lines) setError('lines', { type: 'confirm', message: problems.lines })
        if (problems.expectedArrivalDate) setFocus('expectedArrivalDate')
        else if (problems.lines) setFocus('lines.0.item')
        else setConfirming(values)
    }

    // 모달의 [확정]: 저장 → 확정. 확정 응답이 오면 확정 보내기(useRunPurchaseOrderAction)가 토스트와 상세 이동을 함
    const saveAndConfirm = () => {
        if (!confirming || saving || pending.confirm) return
        saveDraft(confirming, true, (poNumber) => {
            confirmedNumber.current = poNumber
            run('confirm', poNumber)
        })
    }

    // 화면 검증 실패: 칸 오류는 RHF가 첫 칸으로 커서를 옮김. 수량이 상한을 넘은 줄은 빨간 테두리만으로 이유가 안 보여 토스트로(SO-05와 같음, #118)
    const onInvalid = () => {
        const tooLarge = tooLargeQuantityMessage(lines)
        if (tooLarge) showToast({ message: tooLarge })
    }

    const handleSaveError = (error: Error, formIndexes: readonly number[], fromModal: boolean) => {
        if (!(error instanceof ApiError)) return // 코드 버그: 콘솔에만
        // 정지, 비밀번호 변경 필요: http 인터셉터가 로그인 화면, 강제 변경 화면으로 옮김
        if (error.code === 'AUTH_ACCOUNT_SUSPENDED' || error.code === 'AUTH_PASSWORD_CHANGE_REQUIRED') return
        if (error.code === 'VALIDATION_ERROR') {
            const first = showValidationError(error, formIndexes)
            if (first && fromModal) focusAfterClose.current = first
            else if (first) setFocus(first)
            return
        }
        // 수정 중 그사이 확정, 취소(PO_STATUS_CONFLICT)나 다른 저장(PO_VERSION_CONFLICT): 서버 문구 + 상세로 가서 지금 상태를 봄
        // (명세 PO-02 오류 처리, 이슈 #85 12/12 결정 ⓐ). 상세는 수정 훅이 무효화해 다시 받음
        if (order && error.status === 409) {
            showToast({ message: error.message })
            returnToDetail()
            return
        }
        // 응답 없음, 503: 서버가 저장했는지 모름. 세션 확인 503과 의존 서비스 503(부품, 창고를 확인 못 함)은 저장 전에 막힌 답이라
        // 아래 서버 문구 토스트로(failureOf, #118)
        if (failureOf(error) === 'unknown') {
            showToast(
                order
                    ? // 수정은 다시 보내도 됨: 이미 저장됐으면 version이 올라 서버가 409로 막고, 그때 상세로 가서 저장된 내용을 봄
                      { message: '저장 결과를 확인하지 못했습니다. 다시 저장해 주세요. 그사이 저장됐다면 주문 상세로 이동합니다.' }
                    : // 등록은 다시 보내면 주문이 두 건 생길 수 있어(같은 요청을 한 번만 반영하는 장치가 명세에 없음) 목록에서 확인(SO-05와 같음)
                      {
                          message: '저장 결과를 확인하지 못했습니다. 다시 저장하기 전에 구매 목록에서 주문이 만들어졌는지 확인해 주세요.',
                          action: { label: '구매 목록', onClick: () => navigate('/purchase-orders') },
                      },
            )
            return
        }
        showToast({ message: error.message }) // 그 밖(403, 404, 5xx, 예상 밖): 서버 문구
    }

    // 400 VALIDATION_ERROR: details 키를 칸에 붙임(서버 문구 그대로). 줄 칸은 빨간 테두리라 문구가 안 보여서 첫 줄 오류는 토스트로
    // 'N번째 줄'과 함께 알림. 붙일 칸이 없으면 details의 첫 서버 문구 토스트(SO-05와 같음, #118). 커서를 옮길 첫 칸을 돌려줌
    const showValidationError = (error: ApiError, formIndexes: readonly number[]): PurchaseOrderFieldName | null => {
        const details = (error.details ?? {}) as Record<string, string>
        let first: PurchaseOrderFieldName | null = null
        let lineMessage: string | null = null
        for (const [key, message] of Object.entries(details)) {
            const field = toFieldName(key, formIndexes)
            if (!field) continue
            setError(field, { type: 'server', message })
            first ??= field === 'lines' ? 'lines.0.item' : field
            const line = /^lines\.(\d+)\./.exec(field)
            if (line && !lineMessage) lineMessage = `${Number(line[1]) + 1}번째 줄: ${message}`
        }
        if (!first) showToast({ message: refusalMessage(error) })
        else if (lineMessage) showToast({ message: lineMessage })
        return first
    }

    const removeLine = (index: number) => {
        // 마지막 한 줄은 지우지 않고 비움: 줄이 0개인 빈 표 모습을 만들지 않음(SO-05와 같음)
        if (fields.length === 1) {
            update(0, emptyLine())
            return
        }
        // 누른 삭제 버튼이 사라져 커서가 body로 빠지지 않게 [품목 추가]로. 100줄이면 그 버튼이 잠겨 있어 줄 삭제를 먼저 반영(SO-05와 같음)
        flushSync(() => remove(index))
        addButtonRef.current?.focus()
    }

    // 확인 모달 대상 줄(CM-04): 'PO-2026-0005 한라엔진부품 3개 품목, 예상 ₩1,000,000'(등록은 번호 없이). 금액은 고른 순간의 단가라 '예상'
    const confirmTarget = (values: PurchaseOrderForm) => {
        const vendorName = vendor.options?.find((option) => option.value === values.vendorCode)?.label ?? values.vendorCode
        const lineCount = values.lines.filter((line) => line.item !== null).length
        const total = estimatedAmount(values.lines.map(toPricedLine))
        return `${order ? `${order.poNumber} ` : ''}${vendorName} ${lineCount}개 품목${total === null ? '' : `, 예상 ₩${formatNumber(total)}`}`
    }

    // 머리 오른쪽 버튼(설계 3-4: [취소] [임시저장] [확정]). [확정]은 저장 중에 잠그고, [임시저장]은 확정 중에 잠금
    const buttons = (
        <>
            {/* 입력 중이어도 확인 모달 없음(설계 4-2, SO-05와 같음) */}
            <button type="button" onClick={order ? returnToDetail : goBack} className="h-10 cursor-pointer px-3 text-body text-text-secondary">
                취소
            </button>
            {/* 임시저장은 확정 전까지 고칠 수 있어 확인 모달 없이 바로 저장 */}
            <Button type="submit" variant="secondary" pending={saving && confirming === null} locked={pending.confirm} className="w-28">
                임시저장
            </Button>
            {/* handleSubmit을 누를 때 부름: 그리는 중에 부르면 react-hooks/refs에 걸림(SO-05와 같음) */}
            <Button locked={saving} onClick={() => void handleSubmit(openConfirm, onInvalid)()} className="w-24">
                확정
            </Button>
        </>
    )

    return (
        <>
            {/* noValidate: 브라우저 기본 검사 말풍선 대신 화면 문구 */}
            {/* 필요한 폭 840: 품목 표 고정 열 합 560 + 부품 열 최소 214 + 상자 테두리 2 + 좌우 여백 64(12/16). 창이 좁을 때의 하한은
                AppLayout 최소 너비(본문 1220)가 정함(12/18). SO-05와 같은 이유로 표 상자 안 스크롤은 쓰지 않음 */}
            <form noValidate onSubmit={(e) => void handleSubmit(save, onInvalid)(e)} className="flex flex-col gap-4 px-8 pt-7 pb-8">
                {order ? (
                    // 수정: 상세와 같은 머리(‹, 번호 | 주문 수정, 상태 점, 화면 명세 PO-02). 뒤로는 온 곳으로, 기록이 없으면 상세
                    <PurchaseOrderHeader poNumber={order.poNumber} status={order.status} page="주문 수정" backTo={`/purchase-orders/${order.poNumber}`}>
                        {buttons}
                    </PurchaseOrderHeader>
                ) : (
                    <CreateHeader>{buttons}</CreateHeader>
                )}

                <Card title="주문 정보" hint={order ? undefined : '주문번호는 임시저장하면 생겨요'}>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-6 px-6 pt-6 pb-6">
                        <Controller
                            control={control}
                            name="vendorCode"
                            render={({ field }) => (
                                <OptionSelect
                                    {...pickSelectProps(field)}
                                    label="공급사"
                                    placeholder="공급사를 선택해 주세요"
                                    options={vendor.options}
                                    inactive={vendor.inactive}
                                    inactiveMessage="비활성 공급사입니다. 다른 공급사를 선택해 주세요."
                                    error={errors.vendorCode?.message}
                                    loadFailed={vendors.isError}
                                    onRetry={() => void vendors.refetch()}
                                    loadErrorMessage="공급사 목록을 불러오지 못했습니다."
                                    emptyMessage="선택할 수 있는 활성 공급사가 없습니다."
                                />
                            )}
                        />
                        <Controller
                            control={control}
                            name="targetWarehouseCode"
                            render={({ field }) => (
                                <OptionSelect
                                    {...pickSelectProps(field)}
                                    label="납품 창고"
                                    placeholder="납품 창고를 선택해 주세요"
                                    options={warehouse.options}
                                    inactive={warehouse.inactive}
                                    inactiveMessage="비활성 창고입니다. 활성 본사 창고를 선택해 주세요."
                                    error={errors.targetWarehouseCode?.message}
                                    loadFailed={warehouses.isError}
                                    onRetry={() => void warehouses.refetch()}
                                    loadErrorMessage="창고 목록을 불러오지 못했습니다."
                                    emptyMessage="선택할 수 있는 활성 본사 창고가 없습니다."
                                />
                            )}
                        />

                        <div className="flex flex-col gap-1.5">
                            <FieldHead label="도착 예정일" htmlFor="expectedArrivalDate" aside="오늘부터 1년 뒤까지, 확정할 때 필수" />
                            {/* 브라우저 기본 날짜 칸(SO-05와 같음). 고를 수 있는 범위 서울 기준 오늘부터 1년 뒤 같은 날까지 */}
                            <input
                                id="expectedArrivalDate"
                                type="date"
                                min={today}
                                max={oneYearLater(today)}
                                aria-invalid={dateMessage ? true : undefined}
                                aria-describedby={dateMessage ? 'expectedArrivalDate-error' : undefined}
                                {...register('expectedArrivalDate')}
                                className={`h-10 rounded-md border bg-white px-3.5 text-body text-text outline-none ${
                                    dateMessage ? 'border-danger' : 'border-border-input focus:border-primary'
                                }`}
                            />
                            <FieldError id="expectedArrivalDate-error" message={dateMessage} />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <FieldHead label="메모" htmlFor="note" aside={`${note.length} / ${NOTE_MAX}`} />
                            <textarea
                                id="note"
                                maxLength={NOTE_MAX}
                                rows={3}
                                placeholder="구매 사유나 공급사와 나눈 내용을 적어 주세요"
                                aria-invalid={errors.note ? true : undefined}
                                aria-describedby={errors.note ? 'note-error' : undefined}
                                {...register('note')}
                                className={`h-18 resize-none rounded-md border bg-white px-3.5 py-2.5 text-body text-text outline-none placeholder:text-text-hint ${
                                    errors.note ? 'border-danger' : 'border-border-input focus:border-primary'
                                }`}
                            />
                            <FieldError id="note-error" message={errors.note?.message} />
                        </div>
                    </div>
                </Card>

                <Card
                    title="주문 품목"
                    badge={`${fields.length} / ${MAX_LINES} 품목`}
                    // 수정: 이미 담긴 품목은 담을 때 단가, 새로 담는 품목만 지금 단가(화면 명세 PO-02, FR-PO-07)
                    hint={order ? '이미 담긴 품목은 담을 때 단가 그대로예요' : '단가는 부품 단가로 들어가고 고칠 수 없어요'}
                >
                    {/* 줄 묶음 오류: 칸이 없어 표 위에 */}
                    {linesError && (
                        <p role="alert" className="px-6 pt-4 text-caption text-danger">
                            {linesError}
                        </p>
                    )}
                    <table className="w-full table-fixed">
                        {/* 부품 열이 남은 폭(검색칸 440 + 왼쪽 여백). 수량 칸은 왼쪽 여백 24 + 칸 120 */}
                        <colgroup>
                            <col />
                            <col className="w-20" />
                            <col className="w-36" />
                            <col className="w-30" />
                            <col className="w-40" />
                            <col className="w-14" />
                        </colgroup>
                        <thead className="bg-surface-subtle text-caption text-text-secondary">
                            <tr className="h-9">
                                <th scope="col" className="pl-6 text-left font-normal">부품</th>
                                <th scope="col" className="pl-6 font-normal"><span className="block w-14 text-center">단위</span></th>
                                <th scope="col" className="text-right font-normal">주문 수량</th>
                                <th scope="col" className="text-right font-normal">단가 (원)</th>
                                <th scope="col" className="pr-4 text-right font-normal">금액 (원)</th>
                                <th scope="col"><span className="sr-only">삭제</span></th>
                            </tr>
                        </thead>
                        <tbody>
                            {fields.map((field, index) => (
                                <PurchaseLineRow
                                    key={field.id}
                                    index={index}
                                    control={control}
                                    pickedSkus={pickedSkus}
                                    savedPrices={savedPrices}
                                    onRemove={() => removeLine(index)}
                                />
                            ))}
                        </tbody>
                    </table>
                    <div className="px-6 py-5">
                        <button
                            ref={addButtonRef}
                            type="button"
                            onClick={() => append(emptyLine(), { shouldFocus: false })}
                            disabled={fields.length >= MAX_LINES} // 한 주문 최대 100줄(화면 명세 PO-02)
                            className="flex h-10 w-full cursor-pointer items-center justify-center gap-1 rounded-md border border-dashed border-border-input text-body text-text-secondary disabled:cursor-default disabled:text-text-hint"
                        >
                            <IconPlus size={14} aria-hidden />
                            품목 추가
                        </button>
                    </div>
                </Card>

                <section aria-label="예상 총금액" className="flex items-center justify-between gap-8 rounded-lg border border-divider px-6 py-5">
                    <p className="text-body text-text-secondary">
                        임시저장한 주문은 확정 전까지 고칠 수 있어요. 확정하려면 품목 1개 이상과 도착 예정일이 필요해요.
                    </p>
                    {/* 예상 총금액(설계 3-4): 새로 담은 줄은 고른 순간의 부품 단가라 '예상'이고, 서버가 저장할 때 단가를 정함(FR-PO-07).
                        본문에 단가를 넣지 않음 */}
                    <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-caption text-text-secondary">예상 총금액</span>
                        <strong className="text-title text-text">{amount === null ? '—' : `₩${formatNumber(amount)}`}</strong>
                        <span className="text-caption text-text-hint">저장할 때 부품 단가로 정해져요</span>
                    </div>
                </section>
            </form>

            {/* 확정 확인 모달(설계 5장 ②, PO-03 확정 모달과 같은 제목과 말투). 저장과 확정을 이어 부르는 동안 '처리 중…' */}
            <ConfirmModal
                open={confirming !== null}
                title="구매 주문 확정"
                target={confirming ? confirmTarget(confirming) : ''}
                result="지금 내용으로 저장한 뒤 확정합니다. 확정하면 품목과 수량을 고칠 수 없습니다."
                confirmLabel="확정"
                pending={saving || pending.confirm}
                onConfirm={saveAndConfirm}
                onClose={() => setConfirming(null)}
            />
        </>
    )
}

// 등록 머리: 위치 줄('구매 주문 / 새 구매 등록', 수정 모드의 상세 머리와 같은 꼴, 설계 3-4) + 제목 + 버튼
function CreateHeader({ children }: { children: ReactNode }) {
    return (
        <div className="flex flex-col gap-1">
            <nav aria-label="위치" className="text-caption text-text-secondary">
                <Link to="/purchase-orders" className="hover:underline">
                    구매 주문
                </Link>
                <span aria-hidden> / </span>
                <span aria-current="page">새 구매 등록</span>
            </nav>
            <div className="flex h-10 items-center justify-between">
                <h1 className="text-title text-text">새 구매 등록</h1>
                <div className="flex items-center gap-2">{children}</div>
            </div>
        </div>
    )
}

type SelectFieldName = 'vendorCode' | 'targetWarehouseCode'
type SelectFieldProps = Pick<ControllerRenderProps<PurchaseOrderForm, SelectFieldName>, 'name' | 'value' | 'onChange' | 'onBlur' | 'ref'>

// Controller가 준 field에서 칸에 쓸 것만 꺼내 따로 넘김: field 객체를 통째로 넘기면 ref가 든 객체라 React 린트(react-hooks/refs)가
// 그리는 중에 field.value를 읽는 것까지 ref 읽기로 봄
const pickSelectProps = ({ name, value, onChange, onBlur, ref }: SelectFieldProps): SelectFieldProps => ({ name, value, onChange, onBlur, ref })

type OptionSelectProps = SelectFieldProps & {
    label: string
    placeholder: string
    options: readonly Option[] | undefined // 받기 전이나 실패면 undefined
    inactive: string | null // 수정 모드: 비활성이 된 저장 값(선택지에 '(비활성)'으로 더한 줄)
    inactiveMessage: string // 그 값이 골라져 있을 때 칸 아래 문구
    error?: string // 화면 검증이나 서버 400 문구
    loadFailed: boolean
    onRetry: () => void
    loadErrorMessage: string
    emptyMessage: string // 받았는데 0곳
}

// 공급사, 납품 창고 칸: 브라우저 기본 <select>(RejectModal 사유 칸과 같은 이유: 필터 줄 Select는 '전체'가 있는 필터용).
// 값을 RHF가 쥐는 제어 칸(Controller): 선택지가 늦게 와도 고른 값(수정 모드에서는 저장된 값)이 그 줄에 맞춰 보이게.
// 선택지를 못 받으면 0곳으로 보이지 않게 칸 아래 실패 문구와 [다시 시도](공통 규칙 '조회 실패를 0건으로 보이지 않음').
// 칸 오류와 실패 안내는 따로 보임: 선택지를 받기 전에 저장을 눌러 '선택해 주세요'가 뜬 뒤 조회가 실패하면, 칸 오류만 보여서는
// 고를 선택지도 [다시 시도]도 없어 막힘(PR #86 리뷰)
function OptionSelect({
    name,
    value,
    onChange,
    onBlur,
    ref,
    label,
    placeholder,
    options,
    inactive,
    inactiveMessage,
    error,
    loadFailed,
    onRetry,
    loadErrorMessage,
    emptyMessage,
}: OptionSelectProps) {
    const problem = error ?? (inactive !== null && value === inactive ? inactiveMessage : undefined) // 빨간 칸과 문구
    const empty = options !== undefined && options.length === 0
    const showEmpty = empty && problem === undefined // 0곳 안내는 칸 오류가 없을 때만(오류 문구가 같은 내용을 더 구체적으로 말함)
    const describedBy = [problem && `${name}-error`, loadFailed && `${name}-load-error`, showEmpty && `${name}-empty`].filter(Boolean).join(' ') || undefined
    return (
        <div className="flex flex-col gap-1.5">
            <FieldHead label={label} htmlFor={name} required />
            <div className="relative">
                <select
                    ref={ref}
                    id={name}
                    name={name}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    onBlur={onBlur}
                    aria-required
                    aria-invalid={problem ? true : undefined}
                    aria-describedby={describedBy}
                    className={`h-10 w-full cursor-pointer appearance-none rounded-md border bg-white pr-9 pl-3.5 text-body outline-none ${
                        value === '' ? 'text-text-hint' : 'text-text'
                    } ${problem ? 'border-danger' : 'border-border-input focus:border-primary'}`}
                >
                    {/* 고르기 전 자리: 다시 고를 수는 없게 disabled. 받는 중이면 그렇게 알림 */}
                    <option value="" disabled>
                        {options === undefined && !loadFailed ? '불러오는 중…' : placeholder}
                    </option>
                    {options?.map((option) => (
                        <option key={option.value} value={option.value} className="text-text">
                            {option.label}
                        </option>
                    ))}
                </select>
                <IconChevronDown size={14} aria-hidden className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-text-secondary" />
            </div>
            <FieldError id={`${name}-error`} message={problem} />
            {loadFailed && (
                <p id={`${name}-load-error`} className="flex items-center gap-2 text-caption text-danger">
                    {loadErrorMessage}
                    <button type="button" onClick={onRetry} className="cursor-pointer text-caption-strong text-primary underline">
                        다시 시도
                    </button>
                </p>
            )}
            {showEmpty && (
                <p id={`${name}-empty`} className="text-caption text-text-hint">
                    {emptyMessage}
                </p>
            )}
        </div>
    )
}

// 칸 아래 오류 문구(TextField와 같은 모양). 아래 두 부품은 SO-05 등록 화면에도 같은 것이 있음: pages끼리 import할 수 없어 한 벌 더 둠
// (세 번째로 쓰는 양식이 생기면 shared/ui로 뺌, PO-01 총 수량 칸과 같은 기준)
function FieldError({ id, message }: { id: string; message?: string }) {
    if (!message) return null
    return (
        <p id={id} className="text-caption text-danger">
            {message}
        </p>
    )
}

type FieldHeadProps = { label: string; htmlFor: string; required?: boolean; aside?: string }

function FieldHead({ label, htmlFor, required = false, aside }: FieldHeadProps) {
    return (
        <div className="flex items-baseline justify-between">
            <label htmlFor={htmlFor} className="text-caption-strong text-text-secondary">
                {label}
                {required && <span className="text-danger" aria-hidden> *</span>}
            </label>
            {aside && <span className="text-caption text-text-hint">{aside}</span>}
        </div>
    )
}
