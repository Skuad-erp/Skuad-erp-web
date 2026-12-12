// PO-02 구매 등록(/purchase-orders/new)과 수정(/purchase-orders/:poNumber/edit): 화면 명세 PO-02, 설계 docs/designs/po-purchase-orders.md 3-4, 4-2.
// 등록: 양식 → [임시저장]: 화면 검증 → 초안 작성(PO-API-04) → 성공이면 PO-03으로 바꿔 열고 토스트, 400은 칸 아래.
// SO-05 등록과 같은 틀(주문 정보 카드 → 주문 품목 카드 → 금액 줄). 수정 모드와 [확정]은 이슈 #85 ③에서 더함
import { useRef } from 'react'
import { flushSync } from 'react-dom'
import { Link, useNavigate, useParams } from 'react-router'
import { Controller, useFieldArray, useForm, useWatch, type ControllerRenderProps } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { IconChevronDown, IconPlus } from '@tabler/icons-react'
import { ApiError, useActiveVendorOptions, useCreatePurchaseOrder, useWarehouseOptions } from '@/shared/api'
import { Button, Card, useToast } from '@/shared/ui'
import { estimatedAmount, formatNumber, oneYearLater, seoulToday, useGoBack } from '@/shared/lib'
import {
    MAX_LINES,
    NOTE_MAX,
    emptyLine,
    hqWarehouses,
    purchaseOrderFormDefaults,
    purchaseOrderFormSchema,
    toDraftBody,
    toFieldName,
    toPricedLine,
    type PurchaseOrderFieldName,
    type PurchaseOrderForm,
} from '../model/purchaseOrderForm'
import { PurchaseLineRow } from './PurchaseLineRow'

export function PurchaseOrderFormPage() {
    const { poNumber } = useParams()
    // 수정 모드(저장된 값으로 열기, 지난 예정일 경고, 비활성 공급사와 창고 표시)는 #85 ③. 그때까지 PO-03 [수정]은 이 제목만 보임
    if (poNumber) return <h1 className="px-8 pt-7 text-title text-text">구매 주문 수정</h1>
    return <PurchaseOrderCreateView />
}

function PurchaseOrderCreateView() {
    const navigate = useNavigate()
    const goBack = useGoBack('/purchase-orders') // [취소]: 온 곳으로(보통 PO-01, 목록의 검색과 페이지 유지), 기록이 없으면 목록(설계 3-4)
    const showToast = useToast()
    const createOrder = useCreatePurchaseOrder()
    const vendors = useActiveVendorOptions()
    const warehouses = useWarehouseOptions()

    const {
        register,
        control,
        handleSubmit,
        setError,
        setFocus,
        formState: { errors },
    } = useForm<PurchaseOrderForm>({ defaultValues: purchaseOrderFormDefaults(), resolver: zodResolver(purchaseOrderFormSchema) })
    const { fields, append, remove, update } = useFieldArray({ control, name: 'lines' })
    const lines = useWatch({ control, name: 'lines' })
    const note = useWatch({ control, name: 'note' })
    const addButtonRef = useRef<HTMLButtonElement>(null)

    const today = seoulToday() // 서울 기준, 이 PC 시간대와 상관없음
    const pickedSkus = lines.flatMap((line) => (line.item ? [line.item.sku] : []))
    const amount = estimatedAmount(lines.map(toPricedLine))
    // 선택지: 받기 전이나 실패면 undefined(칸에 고를 줄이 없음). 이름만 보임(PO-01 공급사 필터와 같음)
    const vendorOptions = vendors.data?.map((v) => ({ value: v.vendorCode, label: v.name }))
    const warehouseOptions = warehouses.data && hqWarehouses(warehouses.data).map((w) => ({ value: w.warehouseCode, label: w.name }))

    const save = (values: PurchaseOrderForm) => {
        if (createOrder.isPending) return // 버튼이 잠겨 있지만, 칸에서 Enter로 다시 제출하는 경우까지 막음
        const { body, formIndexes } = toDraftBody(values)
        createOrder.mutate(body, {
            // 만든 주문의 상세로: 뒤로 가기로 빈 양식에 돌아오지 않게 replace(SO-05와 같음). 토스트는 설계 4-2, 말투는 PO-03 처리 토스트와 같게
            onSuccess: ({ poNumber }) => {
                showToast({ message: `${poNumber} 구매 주문을 임시저장했습니다.` })
                navigate(`/purchase-orders/${poNumber}`, { replace: true })
            },
            onError: (error) => {
                if (!(error instanceof ApiError)) return // 코드 버그: 콘솔에만
                // 정지, 비밀번호 변경 필요: http 인터셉터가 로그인 화면, 강제 변경 화면으로 옮김
                if (error.code === 'AUTH_ACCOUNT_SUSPENDED' || error.code === 'AUTH_PASSWORD_CHANGE_REQUIRED') return
                if (error.code === 'VALIDATION_ERROR') {
                    showValidationError(error, formIndexes)
                    return
                }
                // 응답 없음, 503: 서버가 만들었는지 모름. 다시 보내면 주문이 두 건 생길 수 있어(작성은 같은 요청을 한 번만 반영하는 장치가
                // 명세에 없음) 다시 보내지 않고 목록에서 확인하라고 안내, 입력값은 남김(SO-05 제출과 같음)
                if (error.status === 0 || error.status === 503) {
                    showToast({
                        message: '저장 결과를 확인하지 못했습니다. 다시 저장하기 전에 구매 목록에서 주문이 만들어졌는지 확인해 주세요.',
                        action: { label: '구매 목록', onClick: () => navigate('/purchase-orders') },
                    })
                    return
                }
                showToast({ message: error.message }) // 그 밖(403, 5xx, 예상 밖): 서버 문구, 다시 저장은 [임시저장]으로
            },
        })
    }

    // 400 VALIDATION_ERROR: details 키를 칸에 붙임(서버 문구 그대로). 줄 칸은 빨간 테두리라 문구가 안 보여서 첫 줄 오류는 토스트로
    // 'N번째 줄'과 함께 알림. 붙일 칸이 없으면 서버 문구 토스트(SO-05와 같음). 확인 모달이 없어 커서는 바로 첫 오류 칸으로
    const showValidationError = (error: ApiError, formIndexes: readonly number[]) => {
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
        if (!first) {
            showToast({ message: error.message })
            return
        }
        if (lineMessage) showToast({ message: lineMessage })
        setFocus(first)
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

    return (
        // noValidate: 브라우저 기본 검사 말풍선 대신 화면 문구
        <form noValidate onSubmit={(e) => void handleSubmit(save)(e)} className="flex flex-col gap-4 px-8 pt-7 pb-8">
            <div className="flex flex-col gap-1">
                {/* 위치 줄: 수정 모드의 상세 머리('구매 주문 / 번호 / 주문 수정')와 같은 꼴(설계 3-4) */}
                <nav aria-label="위치" className="text-caption text-text-secondary">
                    <Link to="/purchase-orders" className="hover:underline">
                        구매 주문
                    </Link>
                    <span aria-hidden> / </span>
                    <span aria-current="page">새 구매 등록</span>
                </nav>
                <div className="flex h-10 items-center justify-between">
                    <h1 className="text-title text-text">새 구매 등록</h1>
                    <div className="flex items-center gap-4">
                        {/* 입력 중이어도 확인 모달 없음(설계 4-2, SO-05와 같음) */}
                        <button type="button" onClick={goBack} className="h-10 cursor-pointer px-3 text-body text-text-secondary">
                            취소
                        </button>
                        {/* 임시저장은 확정 전까지 고칠 수 있어 확인 모달 없이 바로 저장 */}
                        <Button type="submit" pending={createOrder.isPending} className="w-35">
                            임시저장
                        </Button>
                    </div>
                </div>
            </div>

            <Card title="주문 정보" hint="주문번호는 임시저장하면 생겨요">
                <div className="grid grid-cols-2 gap-x-6 gap-y-6 px-6 pt-6 pb-6">
                    <Controller
                        control={control}
                        name="vendorCode"
                        render={({ field }) => (
                            <OptionSelect
                                {...pickSelectProps(field)}
                                label="공급사"
                                placeholder="공급사를 선택해 주세요"
                                options={vendorOptions}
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
                                options={warehouseOptions}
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
                            aria-invalid={errors.expectedArrivalDate ? true : undefined}
                            aria-describedby={errors.expectedArrivalDate ? 'expectedArrivalDate-error' : undefined}
                            {...register('expectedArrivalDate')}
                            className={`h-10 rounded-md border bg-white px-3.5 text-body text-text outline-none ${
                                errors.expectedArrivalDate ? 'border-danger' : 'border-border-input focus:border-primary'
                            }`}
                        />
                        <FieldError id="expectedArrivalDate-error" message={errors.expectedArrivalDate?.message} />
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

            <Card title="주문 품목" badge={`${fields.length} / ${MAX_LINES} 품목`} hint="단가는 부품 단가로 들어가고 고칠 수 없어요">
                {/* 줄 묶음 오류(서버의 '최대 100줄' 등): 칸이 없어 표 위에. 화면 검증에는 줄 묶음 오류가 없음(임시저장은 0줄도 됨) */}
                {errors.lines?.message && (
                    <p role="alert" className="px-6 pt-4 text-caption text-danger">
                        {errors.lines.message}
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
                {/* 예상 총금액(설계 3-4): 고른 순간의 부품 단가라 '예상'이고, 서버가 저장할 때 그때 단가로 정함(FR-PO-07). 본문에 단가를 넣지 않음 */}
                <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-caption text-text-secondary">예상 총금액</span>
                    <strong className="text-title text-text">{amount === null ? '—' : `₩${formatNumber(amount)}`}</strong>
                    <span className="text-caption text-text-hint">저장할 때 부품 단가로 정해져요</span>
                </div>
            </section>
        </form>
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
    options: readonly { value: string; label: string }[] | undefined // 받기 전이나 실패면 undefined
    error?: string // 화면 검증이나 서버 400 문구
    loadFailed: boolean
    onRetry: () => void
    loadErrorMessage: string
    emptyMessage: string // 받았는데 0곳
}

// 공급사, 납품 창고 칸: 브라우저 기본 <select>(RejectModal 사유 칸과 같은 이유: 필터 줄 Select는 '전체'가 있는 필터용).
// 값을 RHF가 쥐는 제어 칸(Controller): 선택지가 늦게 와도 고른 값(수정 모드에서는 저장된 값)이 그 줄에 맞춰 보이게.
// 선택지를 못 받으면 0곳으로 보이지 않게 칸 아래 실패 문구와 [다시 시도](공통 규칙 '조회 실패를 0건으로 보이지 않음')
function OptionSelect({
    name,
    value,
    onChange,
    onBlur,
    ref,
    label,
    placeholder,
    options,
    error,
    loadFailed,
    onRetry,
    loadErrorMessage,
    emptyMessage,
}: OptionSelectProps) {
    const messageId = `${name}-message`
    const empty = options !== undefined && options.length === 0
    const hasMessage = error !== undefined || loadFailed || empty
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
                    aria-invalid={error ? true : undefined}
                    aria-describedby={hasMessage ? messageId : undefined}
                    className={`h-10 w-full cursor-pointer appearance-none rounded-md border bg-white pr-9 pl-3.5 text-body outline-none ${
                        value === '' ? 'text-text-hint' : 'text-text'
                    } ${error ? 'border-danger' : 'border-border-input focus:border-primary'}`}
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
            {error ? (
                <FieldError id={messageId} message={error} />
            ) : loadFailed ? (
                <p id={messageId} className="flex items-center gap-2 text-caption text-danger">
                    {loadErrorMessage}
                    <button type="button" onClick={onRetry} className="cursor-pointer text-caption-strong text-primary underline">
                        다시 시도
                    </button>
                </p>
            ) : empty ? (
                <p id={messageId} className="text-caption text-text-hint">
                    {emptyMessage}
                </p>
            ) : null}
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
