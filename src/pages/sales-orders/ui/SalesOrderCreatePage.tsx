// SO-05 발주 요청 등록(지점)
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router'
import { Controller, useFieldArray, useForm, useWatch, type FieldErrors } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { IconBuildingWarehouse, IconPlus } from '@tabler/icons-react'
import { failureOf, refusalMessage } from '@/features/order-recovery'
import { useAuthStore } from '@/shared/auth'
import { ApiError, useCreateSalesOrder, useTenancyName, type CreateSalesOrderBody } from '@/shared/api'
import { Button, ConfirmModal, DateInput, useToast } from '@/shared/ui'
import { addDays, estimatedAmount, formatNumber, seoulToday } from '@/shared/lib'
import {
    DESIRED_DATE_MAX_DAYS,
    MAX_LINES,
    MEMO_MAX,
    URGENCY_OPTIONS,
    emptyLine,
    formatTotals,
    requestFormDefaults,
    requestFormSchema,
    toFieldName,
    toPricedLine,
    toRequestBody,
    tooLargeQuantityMessage,
    totalsByUnit,
    type RequestFieldName,
    type RequestForm,
} from '../model/requestForm'
import { RequestLineRow } from './RequestLineRow'

export function SalesOrderCreatePage() {
    const user = useAuthStore((s) => s.user)
    if (!user) return null // 가드 안이라 늘 있음. 타입만 좁힘
    return <RequestFormView name={user.name} employeeNumber={user.employeeNumber} tenancyCode={user.tenancyCode} />
}

type RequestFormViewProps = { name: string; employeeNumber: string; tenancyCode: string }

function RequestFormView({ name, employeeNumber, tenancyCode }: RequestFormViewProps) {
    const navigate = useNavigate()
    // 받는 창고는 서버가 로그인 소속으로 정해서 요청에 넣지 않음
    const tenancyName = useTenancyName(tenancyCode)
    const branchLabel = tenancyName && tenancyName !== '—' ? tenancyName : tenancyCode // 이름을 못 받으면 코드로

    const showToast = useToast()
    const createOrder = useCreateSalesOrder()
    const {
        register,
        control,
        handleSubmit,
        setError,
        setFocus,
        formState: { errors },
    } = useForm<RequestForm>({ defaultValues: requestFormDefaults(), resolver: zodResolver(requestFormSchema) })
    const { fields, append, remove, update } = useFieldArray({ control, name: 'lines' })
    const lines = useWatch({ control, name: 'lines' })
    const memo = useWatch({ control, name: 'memo' })
    const addButtonRef = useRef<HTMLButtonElement>(null)

    const today = seoulToday() // 이 PC 시간대와 상관없이 서울 기준
    const pickedSkus = lines.flatMap((line) => (line.item ? [line.item.sku] : []))
    const totals = totalsByUnit(lines)
    const amount = estimatedAmount(lines.map(toPricedLine))
    // 화면 검증 오류는 errors.lines.root, 서버 오류는 errors.lines에 옴
    // root 오류는 RHF가 다음 제출까지 남겨서 부품을 고르면 바로 숨김
    const linesError = errors.lines?.message ?? (pickedSkus.length === 0 ? errors.lines?.root?.message : undefined)

    // 화면 검증을 통과한 순간의 본문(모달이 열린 동안 뒤 양식은 바뀌지 않음)
    const [pending, setPending] = useState<{ body: CreateSalesOrderBody; formIndexes: number[] } | null>(null)

    // 서버 오류 칸으로 커서는 모달이 닫힌 뒤에 옮김. 열린 동안 뒤 양식은 inert라 focus가 무시됨
    // 닫힐 때 모달이 연 버튼으로 커서를 돌려준 뒤 이 effect가 칸으로 옮김
    const focusAfterClose = useRef<RequestFieldName | null>(null)
    useEffect(() => {
        if (pending || !focusAfterClose.current) return
        setFocus(focusAfterClose.current)
        focusAfterClose.current = null
    }, [pending, setFocus])

    const openConfirm = (values: RequestForm) => setPending(toRequestBody(values))

    // 고른 품목이 없으면 칸이 없어 첫 줄 부품 칸으로 커서. 상한을 넘은 수량은 이유가 안 보여 토스트로
    const onInvalid = (invalid: FieldErrors<RequestForm>) => {
        if (invalid.lines?.root && !invalid.desiredArrivalDate) setFocus('lines.0.item')
        const tooLarge = tooLargeQuantityMessage(lines)
        if (tooLarge) showToast({ message: tooLarge })
    }

    const submit = () => {
        if (!pending) return
        const { body, formIndexes } = pending
        createOrder.mutate(body, {
            // 뒤로 가기로 빈 양식에 돌아오지 않게 replace, 성공 토스트 없음
            onSuccess: ({ soNumber }) => navigate(`/sales-orders/${soNumber}`, { replace: true }),
            onError: (error) => {
                setPending(null) // 모달이 열려 있으면 토스트가 가려져서 먼저 닫음
                if (!(error instanceof ApiError)) return // 코드 버그라 콘솔에만
                // 정지, 비밀번호 변경 필요는 http 인터셉터가 화면을 옮김
                if (error.code === 'AUTH_ACCOUNT_SUSPENDED' || error.code === 'AUTH_PASSWORD_CHANGE_REQUIRED') return
                if (error.code === 'VALIDATION_ERROR') {
                    showValidationError(error, formIndexes)
                    return
                }
                // 서버가 받았는지 모름. 등록은 중복 반영을 막는 장치가 없어 다시 보내면 두 건이 생길 수 있음
                // 그래서 다시 시도하라는 서버 문구 대신 목록에서 확인하라고 안내함. 입력값은 남김
                if (failureOf(error) === 'unknown') {
                    showToast({
                        message: '제출 결과를 확인하지 못했습니다. 다시 제출하기 전에 발주 목록에서 접수됐는지 확인해 주세요.',
                        action: { label: '발주 목록', onClick: () => navigate('/sales-orders') },
                    })
                    return
                }
                showToast({ message: error.message }) // 그 밖은 서버 문구, 다시 제출은 [요청 제출]로
            },
        })
    }

    // 400이면 details 키를 칸에 붙임. 줄 칸은 문구가 안 보여 첫 줄 오류는 토스트로 'N번째 줄'과 함께 알림
    // 붙일 칸이 없으면 details의 첫 서버 문구 토스트(맨 위 문구만으로는 이유가 안 보여서)
    const showValidationError = (error: ApiError, formIndexes: readonly number[]) => {
        const details = (error.details ?? {}) as Record<string, string>
        let first: RequestFieldName | null = null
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
            showToast({ message: refusalMessage(error) })
            return
        }
        if (lineMessage) showToast({ message: lineMessage })
        focusAfterClose.current = first
    }

    const removeLine = (index: number) => {
        // 마지막 한 줄은 지우지 않고 비움
        if (fields.length === 1) {
            update(0, emptyLine())
            return
        }
        // 누른 삭제 버튼이 사라져 커서가 body로 빠지지 않게 [+ 품목 추가]로 옮김
        // 100줄일 때는 그 버튼이 잠겨 있어서 flushSync로 삭제를 먼저 반영한 뒤 focus함
        flushSync(() => remove(index))
        addButtonRef.current?.focus()
    }

    return (
        // handleSubmit은 렌더 중이 아니라 제출 때 부름(렌더에서 부르면 react-hooks/refs 규칙에 걸림)
        <>
        {/* 표 상자 안 스크롤은 부품 검색 목록이 잘려서 안 씀 */}
        <form noValidate onSubmit={(e) => void handleSubmit(openConfirm, onInvalid)(e)} className="flex flex-col gap-4 px-8 pt-7 pb-8">
            <div className="flex h-10 items-center justify-between">
                <h1 className="text-title text-text">발주 요청 등록</h1>
                {/* [취소]는 흰 네모(PO-02, SO-03, SO-06 머리와 같은 모양). 입력 중이어도 확인 모달 없음(명세에 없음) */}
                <div className="flex items-center gap-2">
                    <Button variant="secondary" onClick={() => navigate('/sales-orders')} className="w-24">
                        취소
                    </Button>
                    <Button type="submit" className="w-35">요청 제출</Button>
                </div>
            </div>

            <section className="rounded-lg border border-divider">
                <CardHead title="요청 정보">
                    <span className="text-caption text-text-secondary">
                        요청자 {name} ({employeeNumber}), 제출 시 요청번호 발급
                    </span>
                </CardHead>
                <div className="grid grid-cols-2 gap-x-6 gap-y-6 px-6 pt-6 pb-6">
                    <div className="flex flex-col gap-1.5">
                        <FieldHead label="요청 지점 · 받는 창고" aside="로그인 소속 자동" />
                        <div className="flex h-10 items-center gap-2 rounded-md bg-surface-readonly px-4">
                            <IconBuildingWarehouse size={16} className="text-text-secondary" aria-hidden />
                            <span className="text-body-strong text-text">{tenancyName}</span>
                            <span className="text-caption text-text-secondary">{tenancyCode}</span>
                        </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <FieldHead label="도착 희망일" htmlFor="desiredArrivalDate" required aside={`오늘 ~ ${DESIRED_DATE_MAX_DAYS}일 뒤`} />
                        <Controller
                            name="desiredArrivalDate"
                            control={control}
                            render={({ field }) => (
                                <DateInput
                                    id="desiredArrivalDate"
                                    label="도착 희망일"
                                    required
                                    value={field.value}
                                    onChange={field.onChange}
                                    onBlur={field.onBlur}
                                    ref={field.ref}
                                    min={today}
                                    max={addDays(today, DESIRED_DATE_MAX_DAYS)}
                                    invalid={!!errors.desiredArrivalDate}
                                    describedBy={errors.desiredArrivalDate ? 'desiredArrivalDate-error' : undefined}
                                />
                            )}
                        />
                        <FieldError id="desiredArrivalDate-error" message={errors.desiredArrivalDate?.message} />
                    </div>

                    {/* legend는 fieldset의 첫 자식이어야 해서 오른쪽 안내까지 legend 안에 둠 */}
                    <fieldset className="min-w-0">
                        <legend className="mb-1.5 flex w-full items-baseline justify-between">
                            <span className="text-caption-strong text-text-secondary">
                                긴급도<span className="text-danger" aria-hidden> *</span>
                            </span>
                            <span className="text-caption text-text-hint">주문 전체에 하나 · 기본 일반</span>
                        </legend>
                        <div className="flex gap-2">
                            {URGENCY_OPTIONS.map((option) => (
                                // 진짜 라디오를 숨기고 겉모양만 버튼(화살표 이동과 묶음은 브라우저가 해 줌)
                                <label
                                    key={option.value}
                                    className="flex h-10 w-24 cursor-pointer items-center justify-center rounded-md border border-border-input bg-white text-body text-text has-checked:border-primary has-checked:bg-nav-selected has-checked:text-body-strong has-checked:text-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
                                >
                                    <input type="radio" value={option.value} {...register('urgency')} className="sr-only" />
                                    {option.label}
                                </label>
                            ))}
                        </div>
                    </fieldset>

                    <div className="flex flex-col gap-1.5">
                        <FieldHead label="메모" htmlFor="memo" aside={`${memo.length} / ${MEMO_MAX}`} />
                        <textarea
                            id="memo"
                            maxLength={MEMO_MAX}
                            rows={3}
                            placeholder="요청 사유나 급한 이유를 본사에 전해 주세요"
                            aria-invalid={errors.memo ? true : undefined}
                            aria-describedby={errors.memo ? 'memo-error' : undefined}
                            {...register('memo')}
                            className={`h-18 resize-none rounded-md border bg-white px-3.5 py-2.5 text-body text-text outline-none placeholder:text-text-hint ${
                                errors.memo ? 'border-danger' : 'border-border-input focus:border-primary'
                            }`}
                        />
                        <FieldError id="memo-error" message={errors.memo?.message} />
                    </div>
                </div>
            </section>

            <section className="rounded-lg border border-divider">
                <CardHead
                    title="요청 품목"
                    badge={
                        <>
                            <span className="rounded bg-surface-subtle px-2 py-0.5 text-label text-text-secondary">
                                {fields.length} / {MAX_LINES} 품목
                            </span>
                            {/* 줄 묶음 오류는 칸이 없어 카드 제목 옆에 */}
                            {linesError && (
                                <span role="alert" className="text-caption text-danger">
                                    {linesError}
                                </span>
                            )}
                        </>
                    }
                >
                    <span className="text-caption text-text-secondary">
                        현재고, 안전재고는 {branchLabel} 기준
                    </span>
                </CardHead>
                <table className="w-full table-fixed">
                    {/* 부품 열만 남은 폭. 안내 열은 고정 폭(남은 폭이면 좁은 창에서 0이 되어 글자가 넘침) */}
                    <colgroup>
                        <col />
                        <col className="w-20" />
                        <col className="w-36" />
                        <col className="w-20" />
                        <col className="w-20" />
                        {/* 안내(글자 96 + 여백 24)에서 덜어 단가는 9,999,999, 금액은 999,999,999까지 들어가게 */}
                        <col className="w-32" />
                        <col className="w-24" />
                        <col className="w-36" />
                        <col className="w-14" />
                    </colgroup>
                    <thead className="bg-surface-subtle text-caption text-text-secondary">
                        <tr className="h-9">
                            <th scope="col" className="pl-6 text-left font-normal">부품</th>
                            {/* 단위 열부터 머리칸과 칸 모두 왼쪽 여백 24(pl-6): 칸 내용이 머리 글자 자리에서 시작하고 열 사이가 24(PO-02와 같음) */}
                            <th scope="col" className="pl-6 font-normal"><span className="block w-14 text-left">단위</span></th>
                            <th scope="col" className="pl-6 text-left font-normal">요청 수량</th>
                            <th scope="col" className="pl-6 text-left font-normal">현재고</th>
                            <th scope="col" className="pl-6 text-left font-normal">안전재고</th>
                            <th scope="col"><span className="sr-only">안내</span></th>
                            <th scope="col" className="pl-6 text-right font-normal">단가 (원)</th>
                            <th scope="col" className="pr-4 pl-6 text-right font-normal">금액 (원)</th>
                            <th scope="col"><span className="sr-only">삭제</span></th>
                        </tr>
                    </thead>
                    <tbody>
                        {fields.map((field, index) => (
                            <RequestLineRow
                                key={field.id}
                                index={index}
                                control={control}
                                warehouseCode={tenancyCode}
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
                        disabled={fields.length >= MAX_LINES}
                        className="flex h-10 w-full cursor-pointer items-center justify-center gap-1 rounded-md border border-dashed border-border-input text-body text-text-secondary disabled:cursor-default disabled:text-text-hint"
                    >
                        <IconPlus size={14} aria-hidden />
                        품목 추가
                    </button>
                </div>
            </section>

            <section className="flex items-center justify-between gap-8 rounded-lg border border-divider px-6 py-5">
                <p className="text-body text-text-secondary">
                    제출하면 고칠 수 없습니다. 취소는 승인된 뒤 출고 전까지만 할 수 있습니다.
                </p>
                <div className="flex shrink-0 items-start gap-10">
                    <div className="flex flex-col items-end gap-1">
                        <span className="text-caption text-text-secondary">요청 수량</span>
                        {/* 다른 단위끼리 더하지 않음 */}
                        <strong className="text-title text-text">{formatTotals(totals)}</strong>
                    </div>
                    {/* 고른 순간의 단가라 '예상'이고 확정은 서버가 함. 요청 본문에는 단가를 넣지 않음 */}
                    <div className="flex flex-col items-end gap-1">
                        <span className="text-caption text-text-secondary">예상 금액 (원)</span>
                        <strong className="text-title text-text">{amount === null ? '—' : formatNumber(amount)}</strong>
                        <span className="text-caption text-text-hint">제출 시 단가 확정</span>
                    </div>
                </div>
            </section>
        </form>

        {/* 제출은 되돌릴 수 없지만 위험 동작이 아니라 주 버튼 */}
        <ConfirmModal
            open={pending !== null}
            title="발주 요청 제출"
            target={
                pending
                    ? `${pending.body.lines.length}개 품목 · ${formatTotals(totals)} · 희망일 ${pending.body.desiredArrivalDate}${
                          pending.body.urgency === 'URGENT' ? ' · 긴급' : ''
                      }`
                    : ''
            }
            result="제출하면 고칠 수 없습니다. 취소는 승인된 뒤 출고 전까지만 할 수 있습니다."
            confirmLabel="요청 제출"
            pending={createOrder.isPending}
            onConfirm={submit}
            onClose={() => setPending(null)}
        />
        </>
    )
}

// 날짜와 메모 칸은 TextField와 머리 모양이 달라 오류 문구를 따로 그림
function FieldError({ id, message }: { id: string; message?: string }) {
    if (!message) return null
    return (
        <p id={id} className="text-caption text-danger">
            {message}
        </p>
    )
}

function CardHead({ title, badge, children }: { title: string; badge?: ReactNode; children?: ReactNode }) {
    return (
        <div className="flex h-13 items-center justify-between border-b border-divider px-6">
            <div className="flex items-center gap-2">
                <h2 className="text-body-strong text-text">{title}</h2>
                {badge}
            </div>
            {children}
        </div>
    )
}

type FieldHeadProps = { label: string; htmlFor?: string; required?: boolean; aside: string }

function FieldHead({ label, htmlFor, required = false, aside }: FieldHeadProps) {
    // htmlFor가 없으면(읽기 전용 상자) 이어 줄 입력칸이 없어 label 대신 글자만
    const Tag = htmlFor ? 'label' : 'span'
    return (
        <div className="flex items-baseline justify-between">
            <Tag htmlFor={htmlFor} className="text-caption-strong text-text-secondary">
                {label}
                {required && <span className="text-danger" aria-hidden> *</span>}
            </Tag>
            <span className="text-caption text-text-hint">{aside}</span>
        </div>
    )
}
