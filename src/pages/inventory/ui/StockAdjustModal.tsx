// IV-02 재고 조정 모달. 부품과 창고를 고르면 단건 재고를 받아 현재고를 보여 주고 그 version을 보냄
// 결과를 모르면 단건 재고를 다시 받아 version을 비교함(조정은 멱등 키가 없어 그냥 다시 보내면 두 번 반영됨)
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Controller, useController, useForm, useWatch, type Control } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { IconArrowRight, IconChevronDown } from '@tabler/icons-react'
import { ItemPicker } from '@/features/item-picker'
import { failureOf, sessionGeneration } from '@/features/order-recovery'
import {
    ADJUST_MEMO_MAX,
    ADJUST_NOT_APPLIED,
    ADJUST_REASONS,
    ADJUST_TYPES,
    ApiError,
    itemKeys,
    useAdjustStock,
    useSingleStock,
    useWarehouseOptions,
    warehouseKeys,
    withinRefreshLimit,
    type AdjustType,
} from '@/shared/api'
import { formatNumber, formatSignedNumber } from '@/shared/lib'
import { Button, Modal, TextField, useToast } from '@/shared/ui'
import {
    ADJUST_FIELD_OF_DETAIL,
    ADJUST_REASON_LABEL,
    ADJUST_TYPE_LABEL,
    adjustedQuantity,
    parseQuantity,
    stockAdjustDefaults,
    outcomeKey,
    stockAdjustSchema,
    toAdjustBody,
    type AdjustItem,
    type AdjustOutcome,
    type AdjustOutcomes,
    type StockAdjustForm,
} from '../model/stockAdjust'

type StockAdjustModalProps = {
    open: boolean
    initialItem: AdjustItem | null // 표에서 고른 줄의 부품(활성일 때만). 모달에서 바꿀 수 있음
    initialWarehouseCode: string | null // 그 줄의 창고(부품을 채웠고 활성 창고일 때만). 모달에서 바꿀 수 있음
    onClose: () => void
    outcomes: AdjustOutcomes // 결과를 모르는 조정(재고별), 페이지가 들고 있음
    onOutcomeChange: (key: string, outcome: AdjustOutcome | null) => void
}

// 결과를 모를 때 문구. 다시 받은 version이 보낸 것과 같으면 반영 안 됨, 다르면 단정 못 함
// 변동 0인 실재고 보정은 이동 이력에 안 남아 최근 조정 일시도 함께 안내
const NOT_APPLIED = '저장 결과를 받지 못했지만 재고가 그대로라 조정은 반영되지 않았습니다. 다시 저장할 수 있습니다.'
const MAYBE_APPLIED =
    '저장 결과를 확인하지 못했습니다. 그사이 이 재고에 처리가 있어 이 조정이 반영됐을 수 있습니다. 재고 이력이나 재고 조회의 최근 조정 일시에서 확인해 주세요.'
const UNCHECKED = '저장 결과를 확인하지 못했습니다. 결과를 확인하기 전에는 다시 저장할 수 없습니다.'

// 브라우저 기본 <select> 모양(필터 줄 Select는 '전체'가 있는 필터용)
const SELECT_CLASS =
    'h-10 w-full cursor-pointer appearance-none rounded-md border bg-white pr-9 pl-3.5 text-body outline-none disabled:cursor-default disabled:bg-surface-readonly'

export function StockAdjustModal({ open, initialItem, initialWarehouseCode, onClose, outcomes, onOutcomeChange }: StockAdjustModalProps) {
    const queryClient = useQueryClient()
    const adjust = useAdjustStock()
    const showToast = useToast()
    const formId = useId()
    const fieldId = useId()
    const itemRef = useRef<HTMLInputElement | null>(null)
    const warehouseRef = useRef<HTMLSelectElement | null>(null)
    const typeRef = useRef<HTMLInputElement | null>(null) // 조정 유형 첫 라디오
    // 모달 위쪽 문구: 확인 중(회색) 또는 실패(빨강)
    const [notice, setNotice] = useState<string | null>(null)
    const [checking, setChecking] = useState(false) // 결과를 모를 때 단건 재고를 다시 받는 중
    const {
        register,
        handleSubmit,
        setError,
        setFocus,
        setValue,
        control,
        formState: { errors },
    } = useForm<StockAdjustForm>({
        defaultValues: stockAdjustDefaults(initialItem, initialWarehouseCode),
        resolver: zodResolver(stockAdjustSchema),
    })
    const [item, warehouseCode, adjustType, quantity, reason, memo] = useWatch({
        control,
        name: ['item', 'warehouseCode', 'adjustType', 'quantity', 'reason', 'memo'],
    })
    // 부품과 창고를 다 고르면 단건 재고. 닫힌 동안은 부르지 않음(모달은 닫혀도 연 화면에 남아 있음)
    const single = useSingleStock(open && warehouseCode !== '' ? warehouseCode : undefined, open ? item?.sku : undefined)
    const stock = single.data ?? null // null: 아직 없음, 못 받음, 403과 404(훅이 비움)
    // 지금 고른 재고의 '결과 모름' 기록
    const currentKey = item && warehouseCode !== '' ? outcomeKey(warehouseCode, item.sku) : null
    const current = currentKey ? (outcomes[currentKey] ?? null) : null
    // sending: 응답이나 확인을 기다리는 중(칸, 닫기도 막음). locked: 이 재고의 결과를 모름(저장만 잠금)
    const sending = adjust.isPending || checking
    const locked = current !== null && !current.confirmed
    const close = () => !sending && onClose()

    // 결과를 모름(응답 없음, 503): 단건 재고를 다시 받아 보낸 version과 비교. 503도 Gateway 시간 초과면 이미 반영됐을 수 있음
    // 확인 중에는 칸이 잠겨 있어 지금 보는 재고(single)가 key의 재고와 같음
    const confirmOutcome = async (key: string, target: AdjustOutcome) => {
        onOutcomeChange(key, target) // 확인 전 기록(그사이 닫았다 열어도 잠금이 남게)
        setChecking(true)
        setNotice(null)
        const session = sessionGeneration()
        // 3초를 넘기면(오프라인) 받기 실패와 같게 둠. 안 그러면 연결될 때까지 모달을 닫을 수 없음
        const again = await withinRefreshLimit(single.refetch())
        if (sessionGeneration() !== session) return
        setChecking(false)
        if (!again || again.isError || !again.data) {
            // 다시 받기 실패: 잠금 유지. 캐시 숫자는 이미 반영된 뒤의 것일 수 있어 그 version으로 저장하면 두 번 반영됨
            return
        }
        if (again.data.version === target.version) {
            onOutcomeChange(key, { ...target, confirmed: true })
            setNotice(target.serverMessage ? `${target.serverMessage} 재고가 그대로라 조정은 반영되지 않았습니다.` : NOT_APPLIED)
        } else {
            maybeApplied(key)
        }
    }

    // 반영됐을 수 있음: 열어 두면 새 version으로 다시 저장해 두 번 반영될 수 있어 닫음. 기록은 지워 새 조정은 막지 않음
    const maybeApplied = (key: string) => {
        onOutcomeChange(key, null)
        onClose()
        showToast({ message: MAYBE_APPLIED })
    }

    const onFailed = (error: unknown, key: string, sent: AdjustOutcome, pinned: boolean) => {
        const failure = failureOf(error, { notApplied: ADJUST_NOT_APPLIED })
        if (failure === 'silent') return // 정지, 비밀번호 변경 필요: http 인터셉터가 다른 화면으로 옮김
        if (failure === 'unknown') {
            const unknown = error as ApiError
            void confirmOutcome(key, { ...sent, serverMessage: unknown.status === 503 ? unknown.message : null })
            return
        }
        const refused = error as ApiError
        if (pinned && refused.code === 'STOCK_VERSION_CONFLICT') {
            // 결과를 몰랐던 조정의 version으로 보냈는데 재고가 바뀜: 처음 조정이 늦게 반영됐을 수 있어 닫음
            maybeApplied(key)
            return
        }
        const details = (typeof refused.details === 'object' && refused.details !== null ? refused.details : {}) as Record<string, unknown>
        if (refused.code === 'VALIDATION_ERROR') {
            // 칸 아래에 서버 문구, 첫 칸으로 커서. 칸이 없는 version은 위쪽 문구로
            const pairs = Object.entries(ADJUST_FIELD_OF_DETAIL).filter(([key]) => typeof details[key] === 'string')
            pairs.forEach(([key, field]) => setError(field, { type: 'server', message: details[key] as string }))
            if (pairs.length > 0) setFocus(pairs[0][1])
            else setNotice(typeof details.version === 'string' ? details.version : refused.message)
            return
        }
        if (refused.code === 'ADJUSTMENT_NEGATIVE_RESULT') {
            // 그사이 재고가 줄었을 수 있음(현재고는 훅이 다시 받음)
            setError('quantity', { type: 'server', message: refused.message })
            setFocus('quantity')
            return
        }
        if (refused.code === 'ITEM_INACTIVE' || refused.code === 'WAREHOUSE_INACTIVE') {
            // 그사이 비활성이 됨: 칸을 비우고 후보를 다시 받음
            const field = refused.code === 'ITEM_INACTIVE' ? 'item' : 'warehouseCode'
            if (field === 'item') setValue('item', null)
            else setValue('warehouseCode', '')
            setError(field, { type: 'server', message: refused.message })
            void queryClient.invalidateQueries({ queryKey: field === 'item' ? itemKeys.all : warehouseKeys.options })
            return
        }
        // 409 version 충돌, 403, 404 등: 위쪽에 서버 문구, 입력은 그대로(현재고는 훅이 다시 받음)
        setNotice(refused.message)
    }

    const submit = (values: StockAdjustForm) => {
        if (locked) return // 저장 버튼은 잠겨 있지만, Enter 제출까지 막으려고
        setNotice(null)
        // 현재고를 못 받았으면 보낼 version이 없어 막음
        if (!stock) {
            setNotice('현재고를 불러온 뒤 저장할 수 있습니다.')
            return
        }
        const unit = values.item!.unit
        const after = adjustedQuantity(stock.currentQuantity, values.adjustType as AdjustType, parseQuantity(values.quantity)!)
        if (after < 0) {
            // 결과가 음수면 저장 차단(서버도 400)
            setError('quantity', { type: 'manual', message: `현재고(${formatNumber(stock.currentQuantity)} ${unit})보다 많이 줄일 수 없습니다.` })
            setFocus('quantity')
            return
        }
        // 결과를 몰랐던 재고면 그때 보낸 version, 아니면 화면에 보이는 현재고의 version
        const key = outcomeKey(values.warehouseCode, values.item!.sku)
        const earlier = outcomes[key] ?? null
        const sent: AdjustOutcome = { version: earlier ? earlier.version : stock.version, serverMessage: null, confirmed: false }
        // 그사이 로그인 사용자가 바뀌었으면 결과를 버림
        const session = sessionGeneration()
        void adjust.mutateAsync(toAdjustBody(values, sent.version)).then(
            (result) => {
                if (sessionGeneration() !== session) return
                onOutcomeChange(key, null) // 보낸 version으로 저장됨, 결과 모름 기록 끝
                onClose()
                // 조정번호와 처리 후 현재고를 알림
                showToast({ message: `${result.adjustmentNo} 조정을 저장했습니다. 현재고 ${formatNumber(result.currentQuantity)} ${unit}` })
            },
            (error: unknown) => {
                if (sessionGeneration() === session) onFailed(error, key, sent, earlier !== null)
            },
        )
    }

    const isStocktake = adjustType === 'STOCKTAKE'
    const isOther = reason === 'OTHER'
    const typeField = register('adjustType')
    const reasonField = register('reason')
    const contextId = `${fieldId}-context`
    const reasonErrorId = `${fieldId}-reason-error`
    const memoErrorId = `${fieldId}-memo-error`

    return (
        <Modal
            open={open}
            onClose={close}
            title="재고 조정"
            describedBy={contextId}
            dismissible={!sending}
            // 미리 채운 칸 다음의 빈 칸으로
            initialFocusRef={initialWarehouseCode ? typeRef : initialItem ? warehouseRef : itemRef}
            footer={
                <>
                    {/* 되돌릴 수 없다는 안내는 저장 버튼 옆에(12/21, 본문 맨 위에서 옮김) */}
                    <p id={contextId} className="mr-auto min-w-0 self-center text-caption text-text-secondary">
                        조정은 고치거나 취소할 수 없습니다.
                        <br />
                        잘못 넣었으면 반대로 다시 조정해 주세요.
                    </p>
                    {/* 처리 중에는 aria-disabled: 커서가 body로 빠지지 않게 */}
                    <Button variant="secondary" aria-disabled={sending || undefined} onClick={close} className={sending ? 'cursor-default' : ''}>
                        취소
                    </Button>
                    <Button type="submit" form={formId} pending={sending} locked={locked}>
                        저장
                    </Button>
                </>
            }
        >
            {/* noValidate: 브라우저 기본 검사 말풍선 대신 칸 아래 문구 */}
            <form id={formId} noValidate onSubmit={(e) => void handleSubmit(submit)(e)} className="flex flex-col gap-4">
                {/* 잠기는 칸 묶음 밖에 둠([결과 다시 확인]은 잠금 중에도 눌러야 해서) */}
                {checking ? (
                    <p role="status" className="text-caption text-text-secondary">
                        저장 결과를 확인하고 있습니다…
                    </p>
                ) : locked && currentKey && current ? (
                    <p role="alert" className="text-caption text-danger">
                        {UNCHECKED}{' '}
                        <button type="button" onClick={() => void confirmOutcome(currentKey, current)} className="cursor-pointer underline">
                            결과 다시 확인
                        </button>
                    </p>
                ) : (
                    notice && (
                        <p role="alert" className="text-caption text-danger">
                            {notice}
                        </p>
                    )
                )}
                {/* 보내는 동안과 확인 중에는 칸을 잠금(그사이 부품, 창고를 바꾸면 비교할 재고가 달라짐) */}
                <fieldset disabled={sending} className="flex min-w-0 flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                        <span className="text-caption-strong text-text-secondary" aria-hidden>
                            부품<span className="text-danger"> *</span>
                        </span>
                        <Controller
                            control={control}
                            name="item"
                            render={({ field, fieldState }) => (
                                <ItemPicker
                                    ref={(el) => {
                                        field.ref(el)
                                        itemRef.current = el // 열 때 커서를 여기에(부품을 미리 채우지 않았을 때)
                                    }}
                                    value={field.value}
                                    onChange={(picked) => field.onChange({ sku: picked.sku, name: picked.name, unit: picked.unit })}
                                    label="부품"
                                    invalid={fieldState.invalid}
                                    className="w-full"
                                />
                            )}
                        />
                        {errors.item && <p className="text-caption text-danger">{errors.item.message}</p>}
                    </div>

                    <WarehouseField id={`${fieldId}-warehouse`} control={control} error={errors.warehouseCode?.message} selectRef={warehouseRef} />

                    <StockSummary
                        single={single}
                        picked={item !== null && warehouseCode !== ''}
                        unit={item?.unit ?? ''}
                        current={stock?.currentQuantity}
                        adjustType={adjustType}
                        quantity={parseQuantity(quantity)}
                    />

                    {/* 라디오 묶음이라 fieldset + legend */}
                    <fieldset className="min-w-0">
                        <legend className="mb-1.5 text-caption-strong text-text-secondary">
                            조정 유형<span className="text-danger" aria-hidden> *</span>
                        </legend>
                        {/* 세 칸이 칸 너비를 나눠 채움(부품 모달 단위, 창고 모달 유형과 같음) */}
                        <div className="grid grid-cols-3 gap-2">
                            {ADJUST_TYPES.map((value) => (
                                // 진짜 라디오를 숨기고 겉모양만 버튼(화살표 이동은 브라우저가 해 줌)
                                <label
                                    key={value}
                                    className={`flex h-10 cursor-pointer items-center justify-center rounded-md border bg-white text-body text-text has-checked:border-primary has-checked:bg-nav-selected has-checked:text-body-strong has-checked:text-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary ${
                                        errors.adjustType ? 'border-danger' : 'border-border-input'
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        value={value}
                                        {...typeField}
                                        ref={(el) => {
                                            typeField.ref(el)
                                            if (value === ADJUST_TYPES[0]) typeRef.current = el
                                        }}
                                        className="sr-only"
                                    />
                                    {ADJUST_TYPE_LABEL[value]}
                                </label>
                            ))}
                        </div>
                        {errors.adjustType && <p className="mt-1.5 text-caption text-danger">{errors.adjustType.message}</p>}
                    </fieldset>

                    {/* 수량과 사유는 짧은 칸이라 한 줄에 둘(모달이 길어 창 높이 785에서 모달 안에 스크롤이 생겼음) */}
                    <div className="grid grid-cols-2 items-start gap-4">
                        <TextField
                            label={isStocktake ? '실재고 수량' : '수량'}
                            required
                            inputMode="numeric"
                            maxLength={9} // 앞뒤 공백, 앞의 0을 조금 받아 줌. 범위는 검사가 봄
                            autoComplete="off"
                            hint={isStocktake ? '실제로 센 수량을 현재고로 반영' : undefined}
                            error={errors.quantity?.message}
                            {...register('quantity')}
                        />
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor={`${fieldId}-reason`} className="text-caption-strong text-text-secondary">
                                사유<span className="text-danger" aria-hidden> *</span>
                            </label>
                            <div className="relative">
                                <select
                                    {...reasonField}
                                    id={`${fieldId}-reason`}
                                    aria-required
                                    aria-invalid={errors.reason ? true : undefined}
                                    aria-describedby={errors.reason ? reasonErrorId : undefined}
                                    className={`${SELECT_CLASS} ${reason === '' ? 'text-text-hint' : 'text-text'} ${
                                        errors.reason ? 'border-danger' : 'border-border-input focus:border-primary'
                                    }`}
                                >
                                    {/* 고르기 전 자리(다시 고를 수 없게 disabled) */}
                                    <option value="" disabled>
                                        사유를 선택해 주세요
                                    </option>
                                    {ADJUST_REASONS.map((code) => (
                                        <option key={code} value={code} className="text-text">
                                            {ADJUST_REASON_LABEL[code]}
                                        </option>
                                    ))}
                                </select>
                                <IconChevronDown size={14} aria-hidden className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-text-secondary" />
                            </div>
                            {errors.reason && (
                                <p id={reasonErrorId} className="text-caption text-danger">
                                    {errors.reason.message}
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <div className="flex items-baseline justify-between">
                            <label htmlFor={`${fieldId}-memo`} className="text-caption-strong text-text-secondary">
                                메모{isOther && <span className="text-danger" aria-hidden> *</span>}
                            </label>
                            <span className="text-caption text-text-hint">
                                {memo.length} / {ADJUST_MEMO_MAX}
                            </span>
                        </div>
                        <textarea
                            id={`${fieldId}-memo`}
                            maxLength={ADJUST_MEMO_MAX}
                            rows={3}
                            placeholder="조정한 까닭 (사유가 '기타'면 꼭 적어 주세요)"
                            aria-required={isOther || undefined}
                            aria-invalid={errors.memo ? true : undefined}
                            aria-describedby={errors.memo ? memoErrorId : undefined}
                            {...register('memo')}
                            className={`h-18 resize-none rounded-md border bg-white px-3.5 py-2.5 text-body text-text outline-none placeholder:text-text-hint ${
                                errors.memo ? 'border-danger' : 'border-border-input focus:border-primary'
                            }`}
                        />
                        {errors.memo && (
                            <p id={memoErrorId} className="text-caption text-danger">
                                {errors.memo.message}
                            </p>
                        )}
                    </div>
                </fieldset>
            </form>
        </Modal>
    )
}

type WarehouseFieldProps = {
    id: string
    control: Control<StockAdjustForm>
    error: string | undefined
    selectRef: RefObject<HTMLSelectElement | null>
}

// 창고(활성만). 제어 칸이라 후보가 늦게 와도 보이는 줄과 값이 어긋나지 않음
// field를 바로 풀어 씀(field.value를 읽으면 react-hooks/refs 린트가 ref 읽기로 봄)
function WarehouseField({ id, control, error, selectRef }: WarehouseFieldProps) {
    const {
        field: { ref, name, value, onChange, onBlur },
    } = useController({ control, name: 'warehouseCode' })
    const options = useWarehouseOptions()
    const all = options.data ?? []
    // 본사, 지점 나눔은 서버가 주는 유형으로(코드 앞부분보다 확실)
    const groups = [
        { label: '본사 창고', items: all.filter((w) => w.type === 'HQ') },
        { label: '지점 창고', items: all.filter((w) => w.type === 'BRANCH') },
    ]
    const errorId = `${id}-error`
    const loadId = `${id}-load`
    const loadFailed = options.isError && !options.isFetching

    return (
        <div className="flex flex-col gap-1.5">
            <label htmlFor={id} className="text-caption-strong text-text-secondary">
                창고<span className="text-danger" aria-hidden> *</span>
            </label>
            <div className="relative">
                <select
                    ref={(el) => {
                        ref(el)
                        selectRef.current = el // 부품을 미리 채웠으면 열 때 커서를 여기에
                    }}
                    id={id}
                    name={name}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    onBlur={onBlur}
                    aria-required
                    aria-invalid={error ? true : undefined}
                    aria-describedby={[error && errorId, loadFailed && loadId].filter(Boolean).join(' ') || undefined}
                    disabled={!options.data}
                    className={`${SELECT_CLASS} ${value === '' ? 'text-text-hint' : 'text-text'} ${
                        error ? 'border-danger' : 'border-border-input focus:border-primary'
                    }`}
                >
                    <option value="" disabled>
                        {options.data ? '창고를 선택해 주세요' : options.isError ? '창고 목록을 불러오지 못했습니다' : '불러오는 중…'}
                    </option>
                    {groups.map(
                        (group) =>
                            group.items.length > 0 && (
                                <optgroup key={group.label} label={group.label} className="text-text">
                                    {group.items.map((w) => (
                                        <option key={w.code} value={w.code} className="text-text">
                                            {w.name} ({w.code})
                                        </option>
                                    ))}
                                </optgroup>
                            ),
                    )}
                </select>
                <IconChevronDown size={14} aria-hidden className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-text-secondary" />
            </div>
            {error && (
                <p id={errorId} className="text-caption text-danger">
                    {error}
                </p>
            )}
            {/* 칸 오류와 따로 둠: 목록을 못 받은 채 저장해 칸 오류가 나도 다시 받을 길이 있게 */}
            {loadFailed && (
                <p id={loadId} className="text-caption text-danger">
                    창고 목록을 불러오지 못했습니다.{' '}
                    <button type="button" onClick={() => void options.refetch()} className="cursor-pointer underline">
                        다시 시도
                    </button>
                </p>
            )}
        </div>
    )
}

type StockSummaryProps = CurrentStockProps & {
    current: number | undefined // 현재고를 모르면 undefined
    adjustType: AdjustType | ''
    quantity: number | null // 정수로 읽히지 않으면 null
}

// 현재고와 조정 후를 한 상자에 나란히(12/21). 조정 후 자리를 늘 둬서 입력하는 동안 모달 높이가 바뀌지 않음
function StockSummary({ single, picked, unit, current, adjustType, quantity }: StockSummaryProps) {
    return (
        <div className="grid grid-cols-[1fr_auto_1fr] items-center rounded-md bg-surface-subtle">
            <SummaryCell label="현재고">
                <CurrentStock single={single} picked={picked} unit={unit} />
            </SummaryCell>
            <IconArrowRight size={16} aria-hidden className="text-text-hint" />
            <SummaryCell label="조정 후">
                <AfterValue current={current} adjustType={adjustType} quantity={quantity} unit={unit} />
            </SummaryCell>
        </div>
    )
}

function SummaryCell({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex min-w-0 flex-col gap-1 px-4 py-2.5">
            <span className="text-caption-strong text-text-secondary">{label}</span>
            <span aria-live="polite">{children}</span>
        </div>
    )
}

type CurrentStockProps = {
    single: ReturnType<typeof useSingleStock>
    picked: boolean // 부품과 창고를 다 고름
    unit: string
}

// 현재고. 다시 받기가 실패해도 보던 숫자를 둠. 403, 404면 훅이 숫자를 비워 서버 문구
function CurrentStock({ single, picked, unit }: CurrentStockProps) {
    if (!picked) return <span className="text-caption text-text-hint">부품, 창고 선택 후 표시</span>
    if (single.data)
        return (
            <span className="text-body-strong text-text">
                {formatNumber(single.data.currentQuantity)} {unit}
            </span>
        )
    if (single.isError && !single.isFetching)
        return (
            <span className="text-caption text-danger">
                {single.error instanceof ApiError && (single.error.status === 404 || single.error.status === 403)
                    ? single.error.message
                    : '현재고를 불러오지 못했습니다.'}{' '}
                <button type="button" onClick={() => void single.refetch()} className="cursor-pointer underline">
                    다시 시도
                </button>
            </span>
        )
    return <span className="text-caption text-text-secondary">불러오는 중…</span>
}

type AfterValueProps = Pick<StockSummaryProps, 'current' | 'adjustType' | 'quantity' | 'unit'>

// 조정 후 수량 미리보기. 음수면 빨간 글자(저장은 submit이 막음)
function AfterValue({ current, adjustType, quantity, unit }: AfterValueProps) {
    if (adjustType === '' || quantity === null) return <span className="text-caption text-text-hint">유형, 수량 입력 후 표시</span>
    if (current === undefined) return <span className="text-body text-text-hint">—</span>
    const after = adjustedQuantity(current, adjustType, quantity)
    const delta = after - current
    if (after < 0) return <span className="text-caption text-danger">현재고보다 많이 줄일 수 없습니다</span>
    return (
        <>
            <span className="text-body-strong text-text">
                {formatNumber(after)} {unit}
            </span>{' '}
            <span className="text-caption text-text-secondary">
                {delta !== 0 ? formatSignedNumber(delta) : adjustType === 'STOCKTAKE' ? '변동 없음, 실재고 일치' : '변동 없음'}
            </span>
        </>
    )
}
