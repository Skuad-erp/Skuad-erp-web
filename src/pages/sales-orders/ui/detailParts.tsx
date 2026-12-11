// 발주 상세(SO-02)와 출고 처리(SO-03)가 같이 쓰는 조각: 머리(위치, 뒤로, 번호, 상태), 카드, 정보 칸, 불러오는 중,
// 찾을 수 없음, 조회 실패, 단위 칩. 같은 슬라이스라 entities로 빼지 않고 여기에 둠(목록 조각 orderListParts.tsx와 같은 방식, #68).
// 도착 확인(SO-06)도 같은 꼴이라 그때 그대로 씀
import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { IconChevronLeft } from '@tabler/icons-react'
import type { SalesOrderStatus } from '@/shared/api'
import { Button, StateMessage, StatusDot } from '@/shared/ui'
import { SALES_ORDER_STATUS_LABEL, SALES_ORDER_STATUS_TONE } from '../model/salesOrderList'
import { useGoBack } from '../model/useGoBack'

type DetailHeaderProps = {
    soNumber: string // 주소에서 — 불러오는 중이나 오류에도 어느 주문인지 보이게
    status?: SalesOrderStatus
    // 상세 아래 화면 이름(SO-03 '출고 처리'). 있으면 위치 줄 끝 칸과 제목 옆에 붙고, 위치 줄의 번호는 상세로 가는 링크가 됨
    page?: string
    backTo: string // 이 탭에 앱이 쌓은 이전 기록이 없을 때 뒤로가 갈 곳(useGoBack)
    children?: ReactNode // 오른쪽 버튼
}

// 머리 — 위치(발주 요청 / 번호 [/ 화면]), 뒤로, 번호, 상태(Figma SO-02, SO-03)
export function DetailHeader({ soNumber, status, page, backTo, children }: DetailHeaderProps) {
    const back = useGoBack(backTo)
    return (
        <div className="flex flex-col gap-1">
            <nav aria-label="위치" className="text-caption text-text-secondary">
                <Link to="/sales-orders" className="hover:underline">
                    발주 요청
                </Link>
                <span aria-hidden> / </span>
                {page ? (
                    <>
                        <Link to={`/sales-orders/${soNumber}`} className="hover:underline">
                            {soNumber}
                        </Link>
                        <span aria-hidden> / </span>
                        <span aria-current="page">{page}</span>
                    </>
                ) : (
                    <span aria-current="page">{soNumber}</span>
                )}
            </nav>
            <div className="flex h-10 items-center gap-3">
                <button
                    type="button"
                    onClick={back}
                    aria-label="뒤로"
                    className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border-input bg-white text-text"
                >
                    <IconChevronLeft size={16} aria-hidden />
                </button>
                {/* 화면 이름도 제목 안에 — 화면 읽기 프로그램이 "번호 출고 처리"로 읽게 */}
                <h1 className="flex items-center gap-3 text-title text-text">
                    {soNumber}
                    {page && (
                        <>
                            <span aria-hidden className="h-5 w-px bg-divider" />
                            <span>{page}</span>
                        </>
                    )}
                </h1>
                {status && <DetailStatus status={status} />}
                {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
            </div>
        </div>
    )
}

// 상태 — 목록과 같은 점과 글자. 취소됨만 회색 글자와 입력칸 테두리색 점(화면 명세 SO-02 지점 취소됨, 끝난 회색 상태)
function DetailStatus({ status }: { status: SalesOrderStatus }) {
    if (status === 'CANCELED') {
        return (
            <span className="inline-flex items-center gap-1.5 text-body whitespace-nowrap text-text-hint">
                <span aria-hidden className="size-2 shrink-0 rounded-full bg-border-input" />
                {SALES_ORDER_STATUS_LABEL[status]}
            </span>
        )
    }
    return <StatusDot tone={SALES_ORDER_STATUS_TONE[status]}>{SALES_ORDER_STATUS_LABEL[status]}</StatusDot>
}

// badge: 제목 옆 회색 칩(SO-03 출고 품목의 'n품목' — SO-02 요청 품목 카드와 같은 모양).
// warningBadge: 그 옆 주황 테두리 칩(SO-06 '차이 n품목' — SO-02 도착완료 품목 카드의 칩과 같은 모양)
type CardProps = { title: string; badge?: string; warningBadge?: string; hint?: string; children: ReactNode }

export function Card({ title, badge, warningBadge, hint, children }: CardProps) {
    return (
        <section aria-label={title} className="rounded-lg border border-divider bg-white">
            <div className="flex h-13 items-center gap-4 border-b border-divider px-6">
                <div className="flex items-center gap-2">
                    <h2 className="text-body-strong text-text">{title}</h2>
                    {badge && <span className="rounded bg-surface-subtle px-2 py-0.5 text-label text-text-secondary">{badge}</span>}
                    {warningBadge && <span className="rounded border border-warning px-2 py-px text-label text-warning">{warningBadge}</span>}
                </div>
                {hint && <p className="ml-auto text-caption text-text-secondary">{hint}</p>}
            </div>
            {children}
        </section>
    )
}

// 칸 격자 — 칸 사이 세로선, 줄 사이 가로선(Figma). 줄 끝 칸은 오른쪽 선 없음, 둘째 줄부터 위 선.
// Tailwind는 글자 그대로의 클래스만 만들어서 칸 수마다 클래스를 적어 둠. SO-02는 4칸, SO-03 발주 요약은 2칸, SO-06 발주 요약은 3칸
const GRID_COLUMNS = {
    2: 'grid-cols-2 [&>*:not(:nth-child(2n))]:border-r [&>*:nth-child(n+3)]:border-t',
    3: 'grid-cols-3 [&>*:not(:nth-child(3n))]:border-r [&>*:nth-child(n+4)]:border-t',
    4: 'grid-cols-4 [&>*:not(:nth-child(4n))]:border-r [&>*:nth-child(n+5)]:border-t',
} as const

export function InfoGrid({ columns = 4, children }: { columns?: keyof typeof GRID_COLUMNS; children: ReactNode }) {
    return <dl className={`grid border-b border-divider [&>*]:border-divider ${GRID_COLUMNS[columns]}`}>{children}</dl>
}

export function InfoCell({ label, value, meta }: { label: string; value: ReactNode; meta?: string }) {
    return (
        <div className="flex min-w-0 flex-col gap-1.5 px-6 py-4">
            <dt className="text-caption text-text-secondary">{label}</dt>
            <dd className="flex min-w-0 items-baseline gap-2">
                <span className="truncate text-body-strong text-text">{value}</span>
                {meta && <span className="truncate text-caption text-text-secondary">{meta}</span>}
            </dd>
        </div>
    )
}

// 격자 아래 한 줄 칸(메모, 차이 사유) — 이름이 왼쪽, 값이 옆(Figma)
export function InfoLine({ label, children }: { label: string; children: ReactNode }) {
    return (
        <dl className="flex items-baseline gap-4 px-6 py-3">
            <dt className="w-14 shrink-0 text-caption text-text-secondary">{label}</dt>
            <dd className="min-w-0 text-body text-text">{children}</dd>
        </dl>
    )
}

// 불러오는 중 — 카드 자리에 회색 줄(목록 CM-09와 같은 모양)
export function LoadingBody() {
    return (
        <>
            <p role="status" className="sr-only">
                불러오는 중
            </p>
            {[0, 1].map((i) => (
                <div key={i} aria-hidden className="flex flex-col gap-3 rounded-lg border border-divider bg-white px-6 py-5">
                    <div className="h-3 w-1/4 rounded-xs bg-divider" />
                    <div className="h-3 w-full rounded-xs bg-divider" />
                    <div className="h-3 w-7/8 rounded-xs bg-divider" />
                </div>
            ))}
        </>
    )
}

// 없는 번호와 다른 지점 주문 — 있는지 숨김(공통 규칙 404). 문구는 웹이 정함(12/9 SO-02 결정 ④)
export function OrderNotFound() {
    const navigate = useNavigate()
    return (
        <StateMessage
            title="발주 요청을 찾을 수 없습니다"
            description="요청번호를 다시 확인해 주세요."
            action={
                <Button variant="secondary" onClick={() => navigate('/sales-orders')} className="w-30">
                    발주 목록
                </Button>
            }
        />
    )
}

// 조회 실패를 '없음'으로 보이지 않게(CM-10)
export function OrderLoadFailed({ onRetry }: { onRetry: () => void }) {
    return (
        <StateMessage
            tone="danger"
            title="발주 요청을 불러오지 못했습니다"
            description="데이터가 없는 것이 아니라 조회에 실패했습니다. 다시 시도해 주세요."
            action={
                <Button variant="secondary" onClick={onRetry} className="w-30">
                    다시 시도
                </Button>
            }
        />
    )
}

export function UnitChip({ unit }: { unit: string }) {
    return <span className="inline-flex h-6 min-w-10 items-center justify-center rounded border border-divider px-2 text-label text-text-secondary">{unit}</span>
}
