// IV-01 오른쪽 상세 패널 — 고른 부품의 창고별 재고 · 최근 이동 5건(FR-ST-04 · 화면 명세 IV-01). Figma 401:530
// 덮개 · 닫기 없이 표 오른쪽에 늘 붙어 있고, 줄을 누를 때마다 그 부품으로 바뀜(Figma IV-01 동작 설명 5).
// 창고별 안전재고 수정(ADMIN · HQ_MANAGER)은 다음 PR, 아래 [재고 조정]은 IV-02를 만들 때 더함
import { useNavigate } from 'react-router'
import { ApiError, type MovementType, type StockItemDetail } from '@/shared/api'
import { formatMonthDayTime, formatNumber, formatSignedNumber } from '@/shared/lib'
import { Button, DetailPanel, StateMessage, StatusDot } from '@/shared/ui'
import { STOCK_STATUS_LABEL, STOCK_STATUS_TONE } from '../model/stockList'

type InventoryDetailPanelProps = {
    data: StockItemDetail | undefined
    error: unknown
    onRetry: () => void
}

export function InventoryDetailPanel({ data, error, onRetry }: InventoryDetailPanelProps) {
    const navigate = useNavigate()

    // 데이터 → 오류 → 로딩: 다시 불러오기가 실패해도 보던 내용을 둠(목록 · MY-01과 같은 기준).
    // 단 404는 보던 내용보다 먼저 — 일시 오류가 아니라 '이 사용자에게 없는 부품'이라는 서버의 답이라,
    // 캐시에 남은 창고별 재고 · 담당자 이름을 계속 보이면 안 됨(성공하면 오류가 지워져 다시 내용)
    const notFound = error instanceof ApiError && error.status === 404
    if (!data || notFound) {
        return (
            <DetailPanel label="재고 상세">
                {error ? <PanelError error={error} onRetry={onRetry} /> : <PanelLoading />}
            </DetailPanel>
        )
    }

    // 숫자 상자 2개는 창고별 값을 화면에서 더함(Figma 동작 설명 5). 단위는 부품 단위(교차 결정 21 '수량 총계는 단위별로 표시')
    const totalStock = data.warehouses.reduce((sum, w) => sum + w.currentStock, 0)
    const totalSafety = data.warehouses.reduce((sum, w) => sum + w.appliedSafetyStock, 0)
    // 현재고 막대 길이 = 가장 많은 창고 대비(Figma). 모두 0이면 막대 없음
    const maxStock = Math.max(0, ...data.warehouses.map((w) => w.currentStock))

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
                // 이 부품으로 검색한 IV-03(검색칸 이름이 IV-01과 같은 keyword)
                <Button variant="secondary" onClick={() => navigate(`/inventory/history?keyword=${encodeURIComponent(data.sku)}`)}>
                    전체 이력 보기
                </Button>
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
                            <th scope="col" className="w-16 pb-1 text-right font-normal">
                                안전재고
                            </th>
                            <th scope="col" className="pb-1 pl-3.5 text-left font-normal">
                                상태
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {data.warehouses.map((w) => (
                            <tr key={w.warehouseCode} className="h-12 border-b border-divider">
                                {/* 보관 위치는 창고명 아래, 읽기 전용(FR-ST-07). 없으면 비움 */}
                                <td className="truncate">
                                    <span className="block truncate text-body text-text">{w.warehouseName}</span>
                                    {w.location && <span className="block truncate text-caption text-text-secondary">{w.location}</span>}
                                </td>
                                <td>
                                    <span className="flex items-center gap-1">
                                        <span aria-hidden className="h-2 w-18 shrink-0">
                                            {maxStock > 0 && (
                                                <span
                                                    className="block h-full rounded-xs bg-primary"
                                                    style={{ width: `${(w.currentStock / maxStock) * 100}%` }}
                                                />
                                            )}
                                        </span>
                                        <span className="flex-1 text-right text-body text-text">{formatNumber(w.currentStock)}</span>
                                    </span>
                                </td>
                                {/* 부품 기본값이면 "기본"(목록 표와 같게) */}
                                <td className="text-right text-body whitespace-nowrap text-text">
                                    {w.safetyStockSource === 'ITEM_DEFAULT' && <span className="mr-1 text-caption text-text-hint">기본</span>}
                                    {formatNumber(w.appliedSafetyStock)}
                                </td>
                                <td className="pl-3.5">
                                    <StatusDot tone={STOCK_STATUS_TONE[w.status]}>{STOCK_STATUS_LABEL[w.status]}</StatusDot>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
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
                                <td className={`w-10 text-body ${MOVEMENT_TONE[m.type]}`}>{MOVEMENT_LABEL[m.type]}</td>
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

// 유형 이름 · 색 — 화면 명세 IV-01 '입고 초록 · 출고 빨강 · 조정 기본색'. 수량도 같은 색(Figma)
const MOVEMENT_LABEL: Record<MovementType, string> = { INBOUND: '입고', OUTBOUND: '출고', ADJUST: '조정' }
const MOVEMENT_TONE: Record<MovementType, string> = { INBOUND: 'text-success', OUTBOUND: 'text-danger', ADJUST: 'text-text' }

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
