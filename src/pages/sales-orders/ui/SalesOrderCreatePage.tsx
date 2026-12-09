// SO-05 발주 요청 등록(지점) — 화면 명세 SO-05 · Figma 18:699 · 백엔드 FR-SO-01 · 02 · 08.
// 이 PR(#43)은 양식만. [요청 제출]의 검증 · 확인 모달(CM-04) · 요청 · 오류 처리는 #44에서 연결
import { useRef, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { IconBuildingWarehouse, IconPlus } from '@tabler/icons-react'
import { useAuthStore } from '@/shared/auth'
import { useTenancyName } from '@/shared/api'
import { Button } from '@/shared/ui'
import { addDays, formatNumber, seoulToday } from '@/shared/lib'
import {
    DESIRED_DATE_MAX_DAYS,
    MAX_LINES,
    MEMO_MAX,
    URGENCY_OPTIONS,
    emptyLine,
    requestFormDefaults,
    totalsByUnit,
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

    const { register, control } = useForm<RequestForm>({ defaultValues: requestFormDefaults() })
    const { fields, append, remove, update } = useFieldArray({ control, name: 'lines' })
    const lines = useWatch({ control, name: 'lines' })
    const memo = useWatch({ control, name: 'memo' })
    const addButtonRef = useRef<HTMLButtonElement>(null)

    const today = seoulToday() // 서울 기준 — 이 PC 시간대와 상관없음
    const pickedSkus = lines.flatMap((line) => (line.item ? [line.item.sku] : []))
    const totals = totalsByUnit(lines)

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
        // noValidate — 브라우저 기본 검사 말풍선 대신 화면 문구(#44)
        <form noValidate onSubmit={(e) => e.preventDefault() /* 제출은 #44 */} className="flex flex-col gap-4 px-8 pt-7 pb-8">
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
                            {...register('desiredArrivalDate')}
                            className="h-10 rounded-md border border-border-input bg-white px-3.5 text-body text-text outline-none focus:border-primary"
                        />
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
                            {...register('memo')}
                            className="h-18 resize-none rounded-md border border-border-input bg-white px-3.5 py-2.5 text-body text-text outline-none placeholder:text-text-hint focus:border-primary"
                        />
                    </div>
                </div>
            </section>

            <section className="rounded-lg border border-divider">
                <CardHead
                    title="요청 품목"
                    badge={
                        <span className="rounded bg-surface-subtle px-2 py-0.5 text-label text-text-secondary">
                            {fields.length} / {MAX_LINES} 품목
                        </span>
                    }
                >
                    <span className="text-caption text-text-secondary">
                        현재고 · 안전재고 = {branchLabel} 기준 · 현재고가 안전재고보다 적으면 주황
                    </span>
                </CardHead>
                <table className="w-full table-fixed">
                    {/* 열 너비는 Figma 18:699 그대로(부품 칸 440 · 수량 칸 120), 안내 열이 남은 폭 */}
                    <colgroup>
                        <col className="w-122" />
                        <col className="w-20" />
                        <col className="w-30" />
                        <col className="w-33" />
                        <col className="w-30" />
                        <col />
                        <col className="w-14" />
                    </colgroup>
                    <thead className="bg-surface-subtle text-caption text-text-secondary">
                        <tr className="h-9">
                            <th scope="col" className="pl-6 text-left font-normal">부품</th>
                            <th scope="col" className="font-normal"><span className="block w-14 text-center">단위</span></th>
                            <th scope="col" className="text-right font-normal">요청 수량</th>
                            <th scope="col" className="text-right font-normal">현재고</th>
                            <th scope="col" className="text-right font-normal">안전재고</th>
                            <th scope="col"><span className="sr-only">안내</span></th>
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

            <section className="flex items-center justify-between rounded-lg border border-divider px-6 py-5">
                <p className="text-body text-text-secondary">
                    제출하면 요청됨으로 본사에 접수돼요. 제출 뒤에는 고칠 수 없고, 취소는 승인된 뒤 출고 전까지만 할 수 있어요.
                </p>
                <div className="flex flex-col items-end gap-1">
                    <span className="text-caption text-text-secondary">요청 수량</span>
                    {/* 단위별 합계(교차 결정 21) — 다른 단위끼리 더하지 않음 */}
                    <strong className="text-title text-text">
                        {totals.length ? totals.map(([unit, total]) => `${unit} ${formatNumber(total)}`).join(' · ') : '—'}
                    </strong>
                </div>
            </section>
        </form>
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
