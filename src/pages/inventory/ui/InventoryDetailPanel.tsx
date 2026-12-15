// IV-01 오른쪽 상세 패널 — 고른 부품의 창고별 재고 · 최근 이동 5건(FR-ST-04 · 화면 명세 IV-01). Figma 401:530
// 덮개 · 닫기 없이 표 오른쪽에 늘 붙어 있고, 줄을 누를 때마다 그 부품으로 바뀜(Figma IV-01 동작 설명 5).
// 창고별 안전재고 수정(FR-ST-06, Figma 68:6323)과 아래 [재고 조정](IV-02)은 ADMIN, HQ_MANAGER만. 조정 모달은 페이지가 가짐(onAdjust)
import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { ApiError, useUpdateSafetyStock, type MovementType, type StockItemDetail, type StockWarehouseRow } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { HQ_MANAGERS, formatMonthDayTime, formatNumber, formatSignedNumber, type Role } from '@/shared/lib'
import { Button, DetailPanel, StateMessage, StatusDot, useToast } from '@/shared/ui'
import { STOCK_STATUS_LABEL, STOCK_STATUS_TONE } from '../model/stockList'

type InventoryDetailPanelProps = {
    data: StockItemDetail | null | undefined // null — 404(훅이 보던 내용을 비움)
    error: unknown
    onRetry: () => void
    onAdjust?: () => void // [재고 조정] — 권한이 있을 때만 페이지가 줌(없으면 버튼 없음)
}

export function InventoryDetailPanel({ data, error, onRetry, onAdjust }: InventoryDetailPanelProps) {
    const navigate = useNavigate()
    const role = useAuthStore((s) => s.user?.role)
    const canEdit = role !== undefined && (HQ_MANAGERS as readonly Role[]).includes(role)
    // 수정 중인 창고 — 한 번에 한 줄. 다른 부품을 고르면 페이지가 key로 패널을 새로 만들어 풀림(InventoryPage)
    const [editingCode, setEditingCode] = useState<string | null>(null)
    const helpId = useId()

    // 데이터 → 오류 → 로딩: 다시 불러오기가 실패해도 보던 내용을 둠(목록 · MY-01과 같은 기준).
    // 404면 훅이 보던 내용을 비워(null) 여기서 '찾을 수 없음'으로 감(useStockItemDetail 주석)
    if (!data) {
        return (
            <DetailPanel label="재고 상세">
                {error ? <PanelError error={error} onRetry={onRetry} /> : <PanelLoading />}
            </DetailPanel>
        )
    }

    // 숫자 상자 2개는 창고별 값을 화면에서 더함(Figma 동작 설명 5). 단위는 부품 단위(교차 결정 21 '수량 총계는 단위별로 표시')
    const totalStock = data.warehouses.reduce((sum, w) => sum + w.currentQuantity, 0)
    const totalSafety = data.warehouses.reduce((sum, w) => sum + w.safetyStock, 0)
    // 현재고 막대 길이 = 가장 많은 창고 대비(Figma). 모두 0이면 막대 없음
    const maxStock = Math.max(0, ...data.warehouses.map((w) => w.currentQuantity))

    return (
        <DetailPanel
            label="재고 상세"
            header={
                <>
                    <h2 className="truncate text-heading text-text">{data.itemName}</h2>
                    <div className="mt-1.5 flex items-center gap-2">
                        <span className="text-caption text-text-secondary">{data.sku}</span>
                        <span className="rounded-sm bg-surface-subtle px-2 py-0.5 text-label text-text-secondary">{data.category}</span>
                    </div>
                </>
            }
            footer={
                <>
                    {/* 이 부품으로 검색한 IV-03(검색칸 이름이 IV-01과 같은 keyword) */}
                    <Button variant="secondary" onClick={() => navigate(`/inventory/history?keyword=${encodeURIComponent(data.sku)}`)}>
                        전체 이력 보기
                    </Button>
                    {/* Figma 패널 아래 버튼(12/7에 IV-02 때 넣기로 하고 뺀 것). 이 부품을 미리 채운 조정 모달 */}
                    {onAdjust && <Button onClick={onAdjust}>재고 조정</Button>}
                </>
            }
        >
            <div className="grid grid-cols-2 gap-3 px-4 pt-3.5">
                <SumTile label={`총 현재고 · 창고 ${formatNumber(data.warehouses.length)}곳`} value={totalStock} unit={data.unit} />
                <SumTile label="총 안전재고" value={totalSafety} unit={data.unit} />
            </div>

            <h3 className="mt-4 px-4 text-body-strong text-text">창고별 재고</h3>
            <div className="px-4">
                <table className="mt-2 w-full table-fixed border-collapse">
                    <thead>
                        <tr className="border-b border-divider text-caption text-text-secondary">
                            <th scope="col" className="w-23 pb-1 text-left font-normal">
                                창고
                            </th>
                            <th scope="col" className="w-28 pb-1 text-left font-normal">
                                현재고
                            </th>
                            {/* 안전재고 60 · 상태 앞 8: 창고가 많아 패널에 세로 스크롤바가 생기면 표가 351px로 줄어,
                                전에 쓰던 64 · 14로는 상태(● 정상 38px)가 [수정] 열로 넘쳐 붙음. 60은 "기본 1,000"이 들어가는 폭 */}
                            <th scope="col" className="w-15 pb-1 text-right font-normal">
                                안전재고
                            </th>
                            <th scope="col" className="pb-1 pl-2 text-left font-normal">
                                상태
                            </th>
                            {canEdit && (
                                <th scope="col" className="w-10 pb-1">
                                    <span className="sr-only">안전재고 수정</span>
                                </th>
                            )}
                        </tr>
                    </thead>
                    <tbody>
                        {data.warehouses.map((w) => (
                            <WarehouseStockRow
                                key={w.warehouseCode}
                                sku={data.sku}
                                row={w}
                                maxStock={maxStock}
                                canEdit={canEdit}
                                helpId={helpId}
                                editing={editingCode === w.warehouseCode}
                                onEditStart={() => setEditingCode(w.warehouseCode)}
                                // 이 줄이 아직 수정 중일 때만 닫음 — 저장 응답을 기다리는 사이 다른 줄 [수정]을 눌렀으면 그 줄은 그대로
                                onEditEnd={() => setEditingCode((code) => (code === w.warehouseCode ? null : code))}
                            />
                        ))}
                    </tbody>
                </table>
                {/* 부품 기본값 숫자는 상세 응답에 온다는 명세가 없어 뺌(Figma는 '(50)' — handoff 7장 확인 대기) */}
                {editingCode && (
                    <p id={helpId} className="mt-2 text-caption text-text-secondary">
                        비워 두면 부품 기본 안전재고를 따릅니다.
                    </p>
                )}
            </div>

            <div className="mt-4 flex items-baseline justify-between border-t border-divider px-4 pt-4">
                <h3 className="text-body-strong text-text">최근 이동</h3>
                {/* Figma는 '최근 5건' 고정 — 실제 건수를 적고, 없으면 아래 "—"만(‘최근 0건’ 옆 "—"는 같은 말을 두 번) */}
                {data.recentMovements.length > 0 && (
                    <span className="text-caption text-text-secondary">최근 {data.recentMovements.length}건</span>
                )}
            </div>
            {data.recentMovements.length === 0 ? (
                <p className="px-4 pt-2 pb-4 text-body text-text-hint">—</p>
            ) : (
                // 누르는 동작이 없는 기록이라 줄 선 없이(Figma 동작 설명 5). 창고 열은 FR-ST-04에 없어 뺌(handoff 7장 확인 대기)
                <table className="mx-4 mt-2 mb-4 table-fixed border-collapse">
                    <thead className="sr-only">
                        <tr>
                            <th scope="col">일시</th>
                            <th scope="col">유형</th>
                            <th scope="col">수량</th>
                            <th scope="col">담당자</th>
                        </tr>
                    </thead>
                    <tbody>
                        {data.recentMovements.map((m, i) => (
                            <tr key={i} className="h-7.5">
                                <td className="w-21 text-caption whitespace-nowrap text-text-secondary">{formatMonthDayTime(m.movedAt)}</td>
                                {/* 유형 폭 56: Figma 40은 두 글자(입고 · 출고 · 조정) 기준 — '현장 사용'(#32)이 한 줄에 들어가게 담당자 칸에서 가져옴 */}
                                <td className={`w-14 text-body whitespace-nowrap ${MOVEMENT_TONE[m.type]}`}>{MOVEMENT_LABEL[m.type]}</td>
                                <td className={`w-15 text-right text-body ${MOVEMENT_TONE[m.type]}`}>{formatSignedNumber(m.quantity)}</td>
                                <td className="truncate pl-5 text-body text-text">{m.actorName}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </DetailPanel>
    )
}

type WarehouseStockRowProps = {
    sku: string
    row: StockWarehouseRow
    maxStock: number
    canEdit: boolean
    helpId: string // 표 아래 도움말 — 입력칸 aria-describedby
    editing: boolean
    onEditStart: () => void
    onEditEnd: () => void
}

// 창고별 재고 한 줄 + 안전재고 수정(Figma 68:6323). 수정 중이면 안전재고 칸이 입력칸, 상태 칸은 비우고(Figma 동작 설명 5) [취소] [저장].
// 줄마다 수정 훅을 둠 — 요청 중(isPending)이 그 줄에만 걸림(패널 하나에 두면 어느 줄이 저장 중인지 따로 기억해야 함)
function WarehouseStockRow({ sku, row, maxStock, canEdit, helpId, editing, onEditStart, onEditEnd }: WarehouseStockRowProps) {
    const update = useUpdateSafetyStock()
    const showToast = useToast()
    const [value, setValue] = useState('')
    const editButtonRef = useRef<HTMLButtonElement>(null)
    const returnFocus = useRef(false)

    // 끝나면 커서를 이 줄의 [수정]으로 — 입력칸이 사라지면 커서가 BODY로 떨어짐. 버튼은 다시 그린 뒤에 생겨서 effect에서
    useEffect(() => {
        if (!editing && returnFocus.current) {
            returnFocus.current = false
            editButtonRef.current?.focus()
        }
    }, [editing])

    const start = () => {
        // 이 줄의 저장 응답을 기다리는 중이면 다시 열지 않음(PR #23 리뷰) — [취소] · 다른 줄 [수정]으로 닫았다가 다시 열면
        // 늦게 온 성공이 새로 연 수정을 닫고, 막 열린 입력칸은 저장 전 값(예: 빈칸)이라 그대로 저장하면 방금 바꾼 값을 되돌림
        if (update.isPending) return
        // 처음 값: 창고별 값이면 그 숫자, 기본이면 빈칸 — 빈칸 = 기본값 사용이라 그대로 저장해도 안 바뀜(handoff 12/8)
        setValue(row.safetyStockSource === 'WAREHOUSE' ? String(row.safetyStock) : '')
        onEditStart()
    }
    const finish = () => {
        returnFocus.current = true
        onEditEnd()
    }
    const save = () => {
        if (update.isPending) return // Enter 연타
        update.mutate(
            { warehouseCode: row.warehouseCode, sku, safetyStock: value === '' ? null : Number(value) },
            // 실패: 오류 코드와 상관없이 서버 문구(처리 요청 공통). 재조회는 훅이 함. 입력값은 남겨 다시 저장 · 취소
            { onSuccess: finish, onError: (error) => showToast({ message: error.message }) },
        )
    }

    return (
        <tr className="h-12 border-b border-divider">
            {/* 보관 위치는 창고명 아래, 읽기 전용(FR-ST-07). 없으면 비움 */}
            <td className="truncate">
                <span className="block truncate text-body text-text">{row.warehouseName}</span>
                {row.location && <span className="block truncate text-caption text-text-secondary">{row.location}</span>}
            </td>
            <td>
                <span className="flex items-center gap-1">
                    <span aria-hidden className="h-2 w-18 shrink-0">
                        {maxStock > 0 && (
                            <span className="block h-full rounded-xs bg-primary" style={{ width: `${(row.currentQuantity / maxStock) * 100}%` }} />
                        )}
                    </span>
                    <span className="flex-1 text-right text-body text-text">{formatNumber(row.currentQuantity)}</span>
                </span>
            </td>
            <td className="text-right text-body whitespace-nowrap text-text">
                {editing ? (
                    // 숫자만 받음(빈칸 = 부품 기본값). 최대값은 명세에 없어 막지 않음 — 서버 400이면 토스트.
                    // maxLength 15: 업무 상한이 아니라 JS 정수 한계 — 아주 긴 숫자는 Number()가 Infinity가 되고 JSON이 null로 바꿔,
                    // 400 대신 '기본값 사용'으로 저장됨(PR #23 리뷰). 15자리까지는 늘 정확한 정수라 서버가 판단할 수 있음
                    <input
                        autoFocus
                        inputMode="numeric"
                        maxLength={15}
                        aria-label={`${row.warehouseName} 안전재고`}
                        aria-describedby={helpId}
                        value={value}
                        // 저장 중에는 고칠 수 없게 — 고쳐도 성공 응답이 수정을 닫아 그 값이 말없이 사라짐(PR #23 리뷰)
                        readOnly={update.isPending}
                        onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') save()
                            if (e.key === 'Escape') finish()
                        }}
                        className="h-7 w-12.5 rounded-sm border border-border-input px-1.5 text-right text-body text-text outline-none focus:border-primary"
                    />
                ) : (
                    <>
                        {/* 부품 기본값이면 "기본"(목록 표와 같게) */}
                        {row.safetyStockSource === 'ITEM_DEFAULT' && <span className="mr-1 text-caption text-text-hint">기본</span>}
                        {formatNumber(row.safetyStock)}
                    </>
                )}
            </td>
            <td className="pl-2">
                {editing ? (
                    <button type="button" onClick={finish} className="cursor-pointer text-body text-text-secondary">
                        취소
                    </button>
                ) : (
                    <StatusDot tone={STOCK_STATUS_TONE[row.status]}>{STOCK_STATUS_LABEL[row.status]}</StatusDot>
                )}
            </td>
            {canEdit && (
                <td className="text-right">
                    {editing ? (
                        // 요청 중에는 [저장]만 잠금(이중 저장 방지). 결과를 모를 때(CM-08)는 다듬기 단계
                        <button
                            type="button"
                            onClick={save}
                            disabled={update.isPending}
                            className="cursor-pointer text-body-strong text-primary disabled:cursor-default disabled:text-text-hint"
                        >
                            저장
                        </button>
                    ) : (
                        // 저장 중이면 잠금 표시 — disabled가 아니라 aria-disabled: 저장 중 Esc로 닫을 때 커서를 이 버튼으로 돌려야 해서
                        // (disabled 버튼은 커서를 받지 못해 BODY로 떨어짐). 누름은 start()가 무시
                        <button
                            ref={editButtonRef}
                            type="button"
                            onClick={start}
                            aria-disabled={update.isPending}
                            aria-label={`${row.warehouseName} 안전재고 수정`}
                            className="cursor-pointer text-body-strong text-primary aria-disabled:cursor-default aria-disabled:text-text-hint"
                        >
                            수정
                        </button>
                    )}
                </td>
            )}
        </tr>
    )
}

// 유형 이름 · 색 — 화면 명세 IV-01 '입고 초록 · 출고 빨강 · 조정 기본색'. 수량도 같은 색(Figma).
// 현장 사용(FIELD_USE, 12/8 팀 결정)은 재고가 나가는 이동이라 출고와 같은 빨강(#32)
const MOVEMENT_LABEL: Record<MovementType, string> = { INBOUND: '입고', OUTBOUND: '출고', ADJUST: '조정', FIELD_USE: '현장 사용' }
const MOVEMENT_TONE: Record<MovementType, string> = {
    INBOUND: 'text-success',
    OUTBOUND: 'text-danger',
    ADJUST: 'text-text',
    FIELD_USE: 'text-danger',
}

// 패널 안 숫자 상자 — 목록 위 KpiTile보다 작음(Figma sum-tile 178×60, 값 web/title)
function SumTile({ label, value, unit }: { label: string; value: number; unit: string }) {
    return (
        <div className="flex h-15 flex-col justify-center rounded-lg border border-divider px-3.5">
            <span className="truncate text-caption text-text-secondary">{label}</span>
            <span className="text-title text-text">
                {formatNumber(value)}
                <span className="ml-1 text-caption text-text-secondary">{unit}</span>
            </span>
        </div>
    )
}

// 404 — 다른 지점 · 없는 부품(존재를 숨김, 화면 명세 IV-01 '찾을 수 없음'). 문구는 서버 message.
// 그 밖의 실패는 CM-10 모양(MY-01과 같은 문구) + 다시 시도
function PanelError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
    if (error instanceof ApiError && error.status === 404) return <StateMessage title={error.message} />
    return (
        <StateMessage
            tone="danger"
            title="재고 상세를 불러오지 못했습니다"
            description="조회에 실패했습니다. 다시 시도해 주세요."
            action={
                <Button variant="secondary" onClick={onRetry} className="w-30">
                    다시 시도
                </Button>
            }
        />
    )
}

// 불러오는 중 — 목록 표의 회색 줄(Figma CM-09)과 같은 모양
function PanelLoading() {
    return (
        <div className="flex flex-col gap-3 p-4">
            <p role="status" className="sr-only">
                불러오는 중
            </p>
            {Array.from({ length: 8 }, (_, i) => (
                <div key={i} aria-hidden className={`h-3 rounded-xs bg-divider ${i % 2 === 0 ? 'w-full' : 'w-7/8'}`} />
            ))}
        </div>
    )
}
