// SO-05 발주 요청 등록(지점) — 화면 명세 SO-05 · Figma 18:699 · 백엔드 FR-SO-01 · 02 · 08.
// 양식(#43) → [요청 제출]: 화면 검증 → 확인 모달(CM-04) → 제출(SO-API-01) → 성공이면 SO-02 상세, 실패면 칸 오류 · 토스트(#44)
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router'
import { useFieldArray, useForm, useWatch, type FieldErrors } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { IconBuildingWarehouse, IconPlus } from '@tabler/icons-react'
import { failureOf, refusalMessage } from '@/features/order-recovery'
import { useAuthStore } from '@/shared/auth'
import { ApiError, useCreateSalesOrder, useTenancyName, type CreateSalesOrderBody } from '@/shared/api'
import { Button, ConfirmModal, useToast } from '@/shared/ui'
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
    if (!user) return null // 가드(RequireAuth · RequireRole BRANCH) 안이라 늘 있음 — 타입만 좁힘
    return <RequestFormView name={user.name} employeeNumber={user.employeeNumber} tenancyCode={user.tenancyCode} />
}

type RequestFormViewProps = { name: string; employeeNumber: string; tenancyCode: string }

function RequestFormView({ name, employeeNumber, tenancyCode }: RequestFormViewProps) {
    const navigate = useNavigate()
    // 받는 창고 = 로그인 소속(지점 소속 코드 = 지점 창고 코드). 서버가 소속으로 정해서 요청에는 넣지 않음(FR-SO-08)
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

    const today = seoulToday() // 서울 기준 — 이 PC 시간대와 상관없음
    const pickedSkus = lines.flatMap((line) => (line.item ? [line.item.sku] : []))
    const totals = totalsByUnit(lines)
    const amount = estimatedAmount(lines.map(toPricedLine))
    // 줄 묶음 오류 — 화면 검증(고른 품목 0줄)은 errors.lines.root(zodResolver가 줄 묶음 오류를 root에 둠), 서버 오류는 setError('lines')라
    // errors.lines. 화면 검증 쪽은 부품을 고르면 바로 숨김 — RHF는 바뀐 칸(lines.N.item)만 다시 검사해 root 오류가 다음 제출까지 남아서
    const linesError = errors.lines?.message ?? (pickedSkus.length === 0 ? errors.lines?.root?.message : undefined)

    // 확인 모달에 띄운 제출 — 화면 검증을 통과한 순간의 본문을 담아 둠(모달이 열린 동안은 뒤 양식이 잠겨 바뀌지 않음)
    const [pending, setPending] = useState<{ body: CreateSalesOrderBody; formIndexes: number[] } | null>(null)

    // 서버 오류 칸으로 커서는 모달이 닫힌 뒤에 옮김 — 모달이 열린 동안 뒤 양식은 inert라 focus가 무시됨(AU-02와 같은 방식).
    // 모달(자식)의 effect가 먼저 돌아 닫고 연 버튼으로 커서를 돌려준 뒤, 이 effect가 오류 칸으로 옮김
    const focusAfterClose = useRef<RequestFieldName | null>(null)
    useEffect(() => {
        if (pending || !focusAfterClose.current) return
        setFocus(focusAfterClose.current)
        focusAfterClose.current = null
    }, [pending, setFocus])

    const openConfirm = (values: RequestForm) => setPending(toRequestBody(values))

    // 화면 검증 실패 — 칸이 있는 오류는 RHF가 첫 칸으로 커서를 옮김. 고른 품목 0줄은 칸이 없어 첫 줄 부품 칸으로.
    // 수량이 상한을 넘은 줄은 빨간 테두리만으로 이유가 안 보여 토스트로(#118)
    const onInvalid = (invalid: FieldErrors<RequestForm>) => {
        if (invalid.lines?.root && !invalid.desiredArrivalDate) setFocus('lines.0.item')
        const tooLarge = tooLargeQuantityMessage(lines)
        if (tooLarge) showToast({ message: tooLarge })
    }

    const submit = () => {
        if (!pending) return
        const { body, formIndexes } = pending
        createOrder.mutate(body, {
            // 만든 주문의 상세로 — 뒤로 가기로 빈 양식에 돌아오지 않게 replace, 성공 토스트 없음(①)
            onSuccess: ({ soNumber }) => navigate(`/sales-orders/${soNumber}`, { replace: true }),
            onError: (error) => {
                setPending(null) // 모달을 닫고 알림 — 열린 동안은 토스트가 dim 아래에 가려짐(Modal 최상위 층)
                if (!(error instanceof ApiError)) return // 코드 버그 — 콘솔에만
                // 정지 · 비밀번호 변경 필요 — http 인터셉터가 로그인 화면 · 강제 변경 화면으로 옮김
                if (error.code === 'AUTH_ACCOUNT_SUSPENDED' || error.code === 'AUTH_PASSWORD_CHANGE_REQUIRED') return
                if (error.code === 'VALIDATION_ERROR') {
                    showValidationError(error, formIndexes)
                    return
                }
                // 응답 없음, 503 — 서버가 받았는지 모름. 다시 보내지 않고 목록에서 확인하라고 안내(②). 세션 확인 503과 의존 서비스
                // 503(부품, 창고를 확인 못 함)은 저장 전에 막힌 답이라 아래 서버 문구 토스트로(failureOf, #118). 등록은 같은 요청의
                // 중복 반영을 막는 장치가 명세에 없어 다시 보내면 주문이 두 건 생길 수 있음. 서버 문구(연결 오류 문구)는
                // '다시 시도해 주세요'라 이 경우와 맞지 않아 화면 문구로 바꿈. 입력값은 남김
                if (failureOf(error) === 'unknown') {
                    showToast({
                        message: '제출 결과를 확인하지 못했습니다. 다시 제출하기 전에 발주 목록에서 접수됐는지 확인해 주세요.',
                        action: { label: '발주 목록', onClick: () => navigate('/sales-orders') },
                    })
                    return
                }
                showToast({ message: error.message }) // 그 밖(403 · 5xx · 예상 밖) — 서버 문구, 다시 제출은 [요청 제출]로
            },
        })
    }

    // 400 VALIDATION_ERROR — details 키를 칸에 붙임(서버 문구 그대로). 줄 칸은 빨간 테두리라 문구가 안 보여서
    // 첫 줄 오류는 토스트로 'N번째 줄'과 함께 알림. 붙일 칸이 하나도 없으면 details의 첫 서버 문구 토스트(설계 5장). 예: warehouseCode
    // (소속 지점이나 담당 본사 창고 비활성), urgency — 맨 위 문구는 늘 '요청 값이 올바르지 않습니다.'라 이유가 안 보여서(#118)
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
        // 마지막 한 줄은 지우지 않고 비움 — 줄이 0개인 빈 표 모습은 Figma에 없음
        if (fields.length === 1) {
            update(0, emptyLine())
            return
        }
        // 누른 삭제 버튼이 사라져 커서가 body로 빠지지 않게 [+ 품목 추가]로. 줄 삭제를 화면에 바로 반영(flushSync)한 뒤에 옮김 —
        // 100줄일 때는 그 버튼이 잠겨 있어서, 반영 전에 focus하면 무시됨(PR #45 리뷰)
        flushSync(() => remove(index))
        addButtonRef.current?.focus()
    }

    return (
        // noValidate — 브라우저 기본 검사 말풍선 대신 화면 문구. handleSubmit은 제출 때 부름 — 렌더 중에 부르면 submit이 쓰는
        // ref(focusAfterClose)를 렌더에서 읽는 것으로 봄(react-hooks/refs, AU-02와 같음)
        <>
        {/* min-w-265(1060): 품목 표 고정 열 합 808 + 부품 열 최소 186 + 상자 테두리 2 + 좌우 여백 64. 창이 1280보다 좁으면 열을 더 줄이지 않고
            화면이 가로 스크롤(12/16 글자 겹침). 표 상자 안 스크롤은 부품 검색칸의 펼친 목록이 잘려서 쓰지 않음 */}
        <form noValidate onSubmit={(e) => void handleSubmit(openConfirm, onInvalid)(e)} className="flex min-w-265 flex-col gap-4 px-8 pt-7 pb-8">
            <div className="flex h-10 items-center justify-between">
                <h1 className="text-title text-text">발주 요청 등록</h1>
                <div className="flex items-center gap-4">
                    {/* 입력 중이어도 확인 모달 없음(⑧ — 명세에 없음) */}
                    <button type="button" onClick={() => navigate('/sales-orders')} className="h-10 cursor-pointer px-3 text-body text-text-secondary">
                        취소
                    </button>
                    <Button type="submit" className="w-35">요청 제출</Button>
                </div>
            </div>

            <section className="rounded-lg border border-divider">
                <CardHead title="요청 정보">
                    <span className="text-caption text-text-secondary">
                        요청자 · {name} ({employeeNumber}) · 요청번호는 제출하면 생겨요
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
                        {/* 브라우저 기본 날짜 칸(⑥) — 처음 값 빈칸, 고를 수 있는 범위 서울 기준 오늘 ~ 60일 뒤 */}
                        <input
                            id="desiredArrivalDate"
                            type="date"
                            min={today}
                            max={addDays(today, DESIRED_DATE_MAX_DAYS)}
                            aria-required
                            aria-invalid={errors.desiredArrivalDate ? true : undefined}
                            aria-describedby={errors.desiredArrivalDate ? 'desiredArrivalDate-error' : undefined}
                            {...register('desiredArrivalDate')}
                            className={`h-10 rounded-md border bg-white px-3.5 text-body text-text outline-none ${
                                errors.desiredArrivalDate ? 'border-danger' : 'border-border-input focus:border-primary'
                            }`}
                        />
                        <FieldError id="desiredArrivalDate-error" message={errors.desiredArrivalDate?.message} />
                    </div>

                    {/* 라디오 묶음이라 fieldset + legend(묶음 이름). legend는 fieldset의 첫 자식이어야 해서 오른쪽 안내까지 legend 안에 둠 */}
                    <fieldset className="min-w-0">
                        <legend className="mb-1.5 flex w-full items-baseline justify-between">
                            <span className="text-caption-strong text-text-secondary">
                                긴급도<span className="text-danger" aria-hidden> *</span>
                            </span>
                            <span className="text-caption text-text-hint">주문 전체에 하나 · 기본 일반</span>
                        </legend>
                        <div className="flex gap-2">
                            {URGENCY_OPTIONS.map((option) => (
                                // 진짜 라디오 입력을 숨기고 겉모양만 버튼 — ←→ 이동 · 같은 이름 묶음을 브라우저가 해 줌
                                <label
                                    key={option.value}
                                    className="flex h-10 w-24 cursor-pointer items-center justify-center rounded-md border border-border-input bg-white text-body text-text has-checked:border-primary has-checked:bg-nav-selected has-checked:text-body-strong has-checked:text-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
                                >
                                    <input type="radio" value={option.value} {...register('urgency')} className="sr-only" />
                                    {option.label}
                                </label>
                            ))}
                        </div>
                        <p className="mt-1.5 text-caption text-text-hint">긴급은 본사가 상세에서 확인해요 · 자동으로 먼저 처리되지는 않아요</p>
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
                            {/* 고른 품목 0줄(화면 검증) · 서버의 줄 묶음 오류 — 칸이 없어 카드 제목 옆에. 부품을 고르면 다시 검사해 사라짐 */}
                            {linesError && (
                                <span role="alert" className="text-caption text-danger">
                                    {linesError}
                                </span>
                            )}
                        </>
                    }
                >
                    <span className="text-caption text-text-secondary">
                        현재고 · 안전재고 = {branchLabel} 기준 · 현재고가 안전재고보다 적으면 주황
                    </span>
                </CardHead>
                <table className="w-full table-fixed">
                    {/* 열 너비는 Figma 18:699를 바탕으로, 단가와 금액 열(#64 A안)을 더하며 현재고와 안전재고 132, 120 → 80으로 줄임.
                        단가와 금액은 SO-02처럼 맨 끝. 12/16: 부품 열이 남은 폭(1440에서 검색칸 약 320), 안내 열은 '안전재고 회복 권장' 한 줄
                        고정 160(왼쪽 여백 28 포함) — 남은 폭이던 때 1280 이하에서 0이 되어 안내 글자가 단가 칸 위로 넘침.
                        수량 열은 왼쪽 여백 24 + 칸 120(120이던 때 칸이 현재고 열로 24 넘침) */}
                    <colgroup>
                        <col />
                        <col className="w-20" />
                        <col className="w-36" />
                        <col className="w-20" />
                        <col className="w-20" />
                        <col className="w-40" />
                        <col className="w-22" />
                        <col className="w-30" />
                        <col className="w-14" />
                    </colgroup>
                    <thead className="bg-surface-subtle text-caption text-text-secondary">
                        <tr className="h-9">
                            <th scope="col" className="pl-6 text-left font-normal">부품</th>
                            {/* pl-6: 칸의 단위 표시(왼쪽 여백 24)와 가운데를 맞춤(PO-02와 같음) */}
                            <th scope="col" className="pl-6 font-normal"><span className="block w-14 text-center">단위</span></th>
                            <th scope="col" className="text-right font-normal">요청 수량</th>
                            <th scope="col" className="text-right font-normal">현재고</th>
                            <th scope="col" className="text-right font-normal">안전재고</th>
                            <th scope="col"><span className="sr-only">안내</span></th>
                            <th scope="col" className="text-right font-normal">단가 (원)</th>
                            <th scope="col" className="pr-4 text-right font-normal">금액 (원)</th>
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
                        disabled={fields.length >= MAX_LINES} // 한 주문 최대 100줄(FR-SO-02)
                        className="flex h-10 w-full cursor-pointer items-center justify-center gap-1 rounded-md border border-dashed border-border-input text-body text-text-secondary disabled:cursor-default disabled:text-text-hint"
                    >
                        <IconPlus size={14} aria-hidden />
                        품목 추가
                    </button>
                </div>
            </section>

            <section className="flex items-center justify-between gap-8 rounded-lg border border-divider px-6 py-5">
                <p className="text-body text-text-secondary">
                    제출하면 요청됨으로 본사에 접수돼요. 제출 뒤에는 고칠 수 없고, 취소는 승인된 뒤 출고 전까지만 할 수 있어요.
                </p>
                <div className="flex shrink-0 items-start gap-10">
                    <div className="flex flex-col items-end gap-1">
                        <span className="text-caption text-text-secondary">요청 수량</span>
                        {/* 단위별 합계(교차 결정 21) — 다른 단위끼리 더하지 않음 */}
                        <strong className="text-title text-text">{formatTotals(totals)}</strong>
                    </div>
                    {/* 예상 금액(#64) — 단위와 상관없이 하나로. 고른 순간의 단가라 '예상'이고, 확정은 제출할 때 서버가 함(FR-SO-02, AC-06).
                        요청 본문에는 단가를 넣지 않음 */}
                    <div className="flex flex-col items-end gap-1">
                        <span className="text-caption text-text-secondary">예상 금액</span>
                        <strong className="text-title text-text">{amount === null ? '—' : `₩${formatNumber(amount)}`}</strong>
                        <span className="text-caption text-text-hint">제출할 때 단가로 확정돼요</span>
                    </div>
                </div>
            </section>
        </form>

        {/* CM-04 확인 모달 — 대상 · 결과 문구는 명세에 없어 정함(⑤). 제출은 되돌릴 수 없지만 위험 동작이 아니라 주 버튼(ConfirmModal 기준) */}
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

// 칸 아래 오류 문구(TextField와 같은 모양) — 날짜 · 메모 칸은 TextField 틀(이름표 아래 안내)과 머리 모양이 달라 따로 그림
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
    // htmlFor가 없으면(읽기 전용 상자) label 대신 글자만 — 이어 줄 입력칸이 없음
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
