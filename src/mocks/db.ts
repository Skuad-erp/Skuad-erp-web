// 목 서버 데이터(서버 DB가 아님) — 사용자는 메모리(새로고침하면 처음 값), 세션과 Refresh 쿠키 통만 localStorage(아래 이유)
import type {
    AdjustReason,
    AdjustType,
    MovementReason,
    MovementSourceType,
    MovementType,
    SalesOrderDifferenceReason,
    ItemUnit,
    SalesOrderRejectReason,
    Tenancy,
} from '@/shared/api'
import type { AuthUser } from '@/shared/auth'
import { env } from '@/shared/config'
import { HQ, type Role } from '@/shared/lib'
import { seed } from './seed'

// 서버에만 있는 값(비밀번호 · 정지 상태)과 사용자 상세(US-01 본인 정보) 필드를 더한 목 사용자
export type MockUser = Omit<AuthUser, 'status'> & {
    status: 'ACTIVE' | 'PENDING' | 'SUSPENDED'
    password: string
    position: string | null // 직급 — 시드에서 빈칸이면 null
    createdAt: string // 가입일 yyyy-MM-dd
    lastLoginAt: string | null // 로그인 성공 때 채움(AU-01)
    passwordChangedAt: string | null // 비밀번호를 바꾸면 채움(AU-04)
}

// 목 전용 비밀번호 — 팀의 실제 시드 비밀번호(SEED_USER_PASSWORD)는 레포에 넣지 않는다
const MOCK_PASSWORD = 'skuad1234'

// 서버처럼 서울 기준 'yyyy-MM-dd HH:mm'. 스웨덴(sv-SE) 날짜 형식이 마침 이 모양이라 빌려 씀 — 날짜만이면 앞 10자
export function seoulNow() {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' }).format(new Date())
}

// Sales 서버 LocalDateTime 꼴 'yyyy-MM-ddTHH:mm:ss'(서울, 오프셋 없음). 초는 목이 쓰지 않아 00
export const seoulDateTime = () => `${seoulNow().replace(' ', 'T')}:00`

// Inventory 서버 OffsetDateTime 꼴 'yyyy-MM-ddTHH:mm:ss+09:00'(서울로 바꿔 줌). 재고의 최근 조정과 이동 일시(#110)
export const seoulOffsetDateTime = () => `${seoulDateTime()}+09:00`

type UserSeed = Pick<MockUser, 'employeeNumber' | 'name' | 'position' | 'role' | 'tenancyCode' | 'createdAt'> & {
    status?: MockUser['status']
}

function makeUser({ status = 'ACTIVE', ...user }: UserSeed): MockUser {
    return {
        ...user,
        tenancyType: (HQ as readonly Role[]).includes(user.role) ? 'HQ' : 'BRANCH', // 명세: 역할에서 계산
        status,
        passwordChangeRequired: status === 'PENDING', // 시드는 false, 등록 · 초기화 직후(PENDING)는 true
        password: MOCK_PASSWORD,
        lastLoginAt: null, // 시드에 없음
        passwordChangedAt: null, // 시드에 없음
    }
}

// users.csv는 소속을 이름(tenancy_name)으로 줌 → 본사는 HQ, 지점은 warehouses.csv에서 같은 이름의 지점 창고 코드
function tenancyCodeOf(tenancyType: string, tenancyName: string) {
    if (tenancyType === 'HQ') return 'HQ'
    const branch = seed.warehouses.find((w) => w.type === 'BRANCH' && w.name === tenancyName)
    if (!branch) throw new Error(`시드 소속을 찾지 못했습니다: ${tenancyName}`)
    return branch.code
}

// ── 부품 · 창고 · 재고(IV-01) — Inventory 상세 명세가 없어 화면이 쓰는 값만 시드에서 옮김 ──
// 부품(Item main 엔티티 Item). 설명, version, 등록과 수정 시각은 IM-01, IM-02(#116)가 씀
export type MockItem = {
    sku: string
    name: string
    category: string
    unit: ItemUnit
    unitPrice: number
    safetyStock: number // 기본 안전재고(응답 칸 이름은 defaultSafetyStock)
    description: string | null // 시드에 없어 null
    active: boolean
    version: number // 동시 수정 검사용(FR-IT-05) — 시드는 0, 부품 수정과 활성 변경이 올림
    createdAt: string // 'yyyy-MM-ddTHH:mm:ss+09:00'(Item 서버 OffsetDateTime, 서울)
    updatedAt: string
}
export type MockWarehouse = {
    warehouseCode: string
    name: string
    type: 'HQ' | 'BRANCH'
    active: boolean
    supplyWarehouseCode: string | null // 지점이 발주할 때 출고하는 담당 본사 창고(D-08). 본사 창고는 null
    address: string | null // 시드 빈칸이면 null
    version: number // 동시 수정 검사용(FR-WH-03) — 시드는 0, 창고 수정(WH-01)이 올림
}
// 창고 × 부품 한 줄. 상태 · 적용 안전재고는 저장하지 않고 응답 때 계산(출고 · 도착 · 조정으로 현재고가 바뀌어도 맞게)
export type MockStock = {
    sku: string
    warehouseCode: string
    currentQuantity: number
    safetyStock: number | null // 창고별 안전재고, null이면 부품 기본값을 씀(FR-ST-02)
    location: string | null
    lastAdjustedAt: string | null // 시드는 조정 이력이 없어 null — IV-02 조정에서 채움
    version: number // 동시 수정 검사용(NFR-04) — 시드는 0, 재고를 바꾸는 처리(IV-02 조정 등)가 올림
}

// 시드 적재 시각 — 목 전용 가정(팀 시드에 적재 시각이 없음). 서버는 실제 적재 때 시각을 씀. 부품 등록, 수정 시각과 초기 재고 이동이 씀
const SEED_LOADED_AT = '2026-11-20T09:00:00+09:00'

const items: MockItem[] = seed.items.map((row) => ({
    sku: row.sku,
    name: row.name,
    category: row.category,
    unit: row.unit as ItemUnit, // 시드는 EA, SET, L, BOX만
    unitPrice: Number(row.unit_price), // 원 단위 정수 — 새 발주 줄에 그때 단가로 복사(FR-SO-02)
    safetyStock: Number(row.safety_stock),
    description: null,
    active: row.active === 'true',
    version: 0,
    createdAt: SEED_LOADED_AT,
    updatedAt: SEED_LOADED_AT,
}))

const warehouses: MockWarehouse[] = seed.warehouses.map((row) => ({
    warehouseCode: row.code,
    name: row.name,
    type: row.type as MockWarehouse['type'],
    active: row.active === 'true',
    supplyWarehouseCode: row.supply_warehouse_code || null, // 본사 창고는 빈칸
    address: row.address || null,
    version: 0,
}))

// 소속(FR-TN-01) — 본사 1건 + 지점 창고. 본사 창고(WH-HQ-*)는 소속이 아니라 뺌. 순서는 서버와 같이 HQ 먼저, 지점은 코드 오름차순.
// 건수도 서버와 같음: 시드로는 활성만 80(HQ + 지점 79), 비활성 포함 81(이슈 #87).
// 서버는 소속을 창고 마스터로 판정해서(D-02) 부를 때마다 창고에서 만듦: WH-01에서 지점 창고를 추가하거나 이름, 활성을 바꾸면 소속도 따라 바뀜
function tenanciesOf(all: readonly MockWarehouse[]): Tenancy[] {
    return [
        { type: 'HQ', code: 'HQ', name: '본사', active: true },
        ...all
            .filter((w) => w.type === 'BRANCH')
            .sort((a, b) => (a.warehouseCode < b.warehouseCode ? -1 : 1))
            .map((w): Tenancy => ({ type: 'BRANCH', code: w.warehouseCode, name: w.name, active: w.active })),
    ]
}

// initial_stocks.csv는 행마다 안전재고를 채워 둬서 창고별 값인지 부품 기본값을 옮겨 적은 건지 알 수 없음
// → 부품 기본값과 같으면 '기본값을 씀'(null)으로 봄(목 전용 가정 — "기본" 표시를 시험할 수 있게)
const stocks: MockStock[] = seed.initialStocks.map((row) => {
    const itemDefault = items.find((i) => i.sku === row.sku)?.safetyStock
    const safetyStock = Number(row.safety_stock)
    return {
        sku: row.sku,
        warehouseCode: row.warehouse_code,
        currentQuantity: Number(row.current_stock),
        safetyStock: safetyStock === itemDefault ? null : safetyStock,
        location: row.location || null,
        lastAdjustedAt: null,
        version: 0,
    }
})

// 이동 이력(원장, FR-MV-01) — IV-01 상세 패널의 최근 이동 5건과 IV-03 목록이 읽음. 입고, 출고, 도착, 조정(IV-02)이 여기에 쌓음.
// 서버처럼 쌓기만 함(고치거나 지우지 않음) — 배열 순서 + 1을 원장 id로 씀(movements 핸들러)
export type MockMovement = {
    sku: string
    warehouseCode: string
    type: MovementType
    quantity: number // 부호 포함
    reason: MovementReason
    sourceType: MovementSourceType
    sourceNo: string | null // 초기 재고는 null
    actorEmployeeNo: string // 초기 재고는 'SYSTEM'
    actorName: string
    movedAt: string // 'yyyy-MM-ddTHH:mm:ss+09:00'(seoulOffsetDateTime, Inventory 서버와 같은 꼴)
}

// 초기 재고 이동(D-14): 현재고가 양수인 행마다 ADJUST 한 건. 사유, 출처, 실행자는 Inventory main 시드 적재(InventorySeedRunner)와 같은 값
const movements: MockMovement[] = stocks
    .filter((s) => s.currentQuantity > 0)
    .map((s) => ({
        sku: s.sku,
        warehouseCode: s.warehouseCode,
        type: 'ADJUST',
        quantity: s.currentQuantity,
        reason: 'INITIAL_STOCK',
        sourceType: 'SEED',
        sourceNo: null,
        actorEmployeeNo: 'SYSTEM',
        actorName: '시스템',
        movedAt: SEED_LOADED_AT,
    }))

// 재고 조정 기록(FR-AD-02, D-13) — Inventory main `stock_adjustment` 표의 칼럼을 옮김. 시드에는 없음(초기 재고는 조정이 아님).
// 쌓기만 함(조정은 고치거나 취소하지 않음 FR-AD-05). IV-01 숫자 상자의 '최근 7일 조정'이 읽음
export type MockAdjustment = {
    adjustmentNo: string // ADJ-2026-0001 — 연도별 일련번호
    sku: string
    warehouseCode: string
    adjustType: AdjustType
    requestedQuantity: number // 증감 수량 또는 실사 최종 수량
    beforeQuantity: number
    afterQuantity: number // 실사 일치면 beforeQuantity와 같음(이동 이력은 없음 FR-AD-03)
    reason: AdjustReason
    memo: string | null
    actorEmployeeNo: string
    actorName: string
    adjustedAt: string // 'yyyy-MM-ddTHH:mm:ss+09:00'(seoulOffsetDateTime). 재고 행의 lastAdjustedAt에도 같은 값
    createdAtMs: number // 최근 7일 계산용(목 전용 — 서울 글자 시각끼리 빼지 않으려고)
}
const adjustments: MockAdjustment[] = []

// ── 발주(SO, Sales) — 화면이 쓸 값만 시드에서 옮김. 칸 이름은 서버 상세(Sales main SalesOrderDetailResponse)와 같게 저장해
// 목 응답이 그대로 서버 모양이 되게 함(#73). 금액, 차이, 가용 재고처럼 서버가 계산하는 칸은 응답 때 셈(handlers/salesOrders.ts) ──
export type MockSalesOrderStatus = 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'SHIPPED' | 'RECEIVED' | 'CANCELED'
export type MockSalesOrderLine = {
    lineNo: number
    sku: string
    itemName: string // 요청 때 부품명(스냅샷) — 부품 이름이 바뀌어도 주문에는 그때 이름
    unit: string
    unitPrice: number // 요청 때 단가(스냅샷, 원) — 총 금액 = 단가 × 수량의 합(FR-SO-02 · COM-03)
    orderedQuantity: number // 요청 수량 = 승인, 출고 수량(전량, D-02, D-08)
    receivedQuantity: number | null // 도착 확인 때 실제 도착량, 그 전에는 null
}
export type MockSalesOrder = {
    soNumber: string
    fromWarehouseCode: string // 출고하는 담당 본사 창고
    toWarehouseCode: string // 요청한 지점 창고
    status: MockSalesOrderStatus
    urgency: 'NORMAL' | 'URGENT'
    requestedBy: string // 사번
    requestedDate: string // 요청일 yyyy-MM-dd
    requestedAt: string | null // 서버 LocalDateTime 꼴 'yyyy-MM-ddTHH:mm:ss'(서울). 시드는 날짜만이라 null(시각을 지어내지 않음, D-11)
    requestedDeliveryDate: string | null // 도착 희망일 yyyy-MM-dd — 시드는 칸이 없어 null(대시보드 지연에서 빠짐, FR-SO-14)
    note: string | null
    approvedBy: string | null // 사번
    approvedDate: string | null // 시드에 승인일, 승인 시각이 없음
    approvedAt: string | null
    rejectionReasonCode: SalesOrderRejectReason | null // 거절됨만
    rejectionNote: string | null
    canceledBy: string | null // 취소됨만
    canceledAt: string | null
    shippedBy: string | null // 출고 담당 사번, 시드에 없음
    shippedDate: string | null // 실제 출고일(업무일)
    shippedAt: string | null // 출고 처리 시각, 시드에 없음
    receivedBy: string | null // 도착 확인자 사번, 시드에 없음
    receivedDate: string | null // 실제 도착일(업무일)
    receivedAt: string | null
    arrivalDifferenceReasonCode: SalesOrderDifferenceReason | null // 도착 차이가 있을 때만
    arrivalDifferenceNote: string | null
    lines: MockSalesOrderLine[]
}

const SO_STATUSES: readonly MockSalesOrderStatus[] = ['REQUESTED', 'APPROVED', 'REJECTED', 'SHIPPED', 'RECEIVED', 'CANCELED']

// 시드 상태 → 명세 상태. 도착 완료는 시드가 DELIVERED, 명세는 RECEIVED(D-07). 모르는 값이면 조용히 넘기지 않고 멈춤
function soStatusOf(value: string): MockSalesOrderStatus {
    const status = value === 'DELIVERED' ? 'RECEIVED' : value
    if (!(SO_STATUSES as readonly string[]).includes(status)) throw new Error(`시드 발주 상태를 모릅니다: ${value}`)
    return status as MockSalesOrderStatus
}

// D-11 · 5.4: 승인 SO 시드 셋은 출고 대기(APPROVED)로 적재 — 백엔드 명세가 주문번호까지 정함.
// 받은 CSV는 0002가 SHIPPED(출고일 5/16)라 명세 설명과 다르지만 명세를 따름(CSV 파일은 원본 그대로, handoff 5장 12/9).
// 출고 전으로 적재하니 출고 · 도착일은 비움('시드에 없는 처리 정보 임의 보완 금지'). 재고는 시드 수량을 출고 전 수량으로 봄
const SEED_APPROVED_SO = new Set(['SO-2026-0002', 'SO-2026-0003', 'SO-2026-0006'])

const salesOrders: MockSalesOrder[] = seed.salesOrders.map((row) => {
    const seedStatus = soStatusOf(row.status) // CSV 값도 검사(모르는 값이면 멈춤)
    const loadedAsApproved = SEED_APPROVED_SO.has(row.so_number)
    const status: MockSalesOrderStatus = loadedAsApproved ? 'APPROVED' : seedStatus
    return {
        soNumber: row.so_number,
        fromWarehouseCode: row.from_warehouse_code,
        toWarehouseCode: row.to_warehouse_code,
        status,
        urgency: 'NORMAL', // 시드에 칸이 없음
        requestedBy: row.requested_by,
        requestedDate: row.requested_at, // 시드 requested_at은 날짜만
        requestedAt: null,
        requestedDeliveryDate: null,
        note: null, // 시드 note는 '출고 거부 시연용'처럼 시연 설명이라 주문 메모로 쓰지 않음(목 가정)
        approvedBy: row.approved_by || null,
        // 시드에 승인일과 시각, 출고 담당, 도착 확인자, 처리 시각, 차이 사유 칸이 없음 — 채우지 않음(D-11)
        approvedDate: null,
        approvedAt: null,
        rejectionReasonCode: null,
        rejectionNote: null,
        canceledBy: null,
        canceledAt: null,
        shippedBy: null,
        shippedDate: loadedAsApproved ? null : row.shipped_at || null,
        shippedAt: null,
        receivedBy: null,
        receivedDate: loadedAsApproved ? null : row.delivered_at || null,
        receivedAt: null,
        arrivalDifferenceReasonCode: null,
        arrivalDifferenceNote: null,
        lines: seed.salesOrderLines
            .filter((line) => line.so_number === row.so_number)
            .map((line) => {
                const item = items.find((i) => i.sku === line.sku)
                if (!item) throw new Error(`시드 발주 품목의 부품을 찾지 못했습니다: ${line.sku}`)
                return {
                    lineNo: Number(line.line_no),
                    sku: line.sku,
                    itemName: line.name_snapshot,
                    unit: item.unit, // 줄 시드에 단위가 없어 부품에서
                    unitPrice: Number(line.unit_price_snapshot),
                    orderedQuantity: Number(line.quantity),
                    // fulfilled_quantity는 지점 실수령량인데 CSV에서 출고됨이던 SO-2026-0002에도 값이 있어, 도착 완료만 도착량으로 봄
                    receivedQuantity: status === 'RECEIVED' ? Number(line.fulfilled_quantity) : null,
                }
            }),
    }
})

// ── 공급사, 구매 주문(PO, Procurement): 팀 시드 CSV를 백엔드 적재(Procurement V4__seed_purchase_orders.sql)와 같게 옮김.
// 칸 이름은 서버 상세(PurchaseOrderDetailResponse)와 같게 저장해 목 응답이 그대로 서버 모양이 되게 함(발주와 같은 방식).
// 금액처럼 서버가 계산하는 칸은 응답 때 셈(handlers/purchaseOrders.ts) ──
// 칸 이름은 서버 상세(VendorDetailResponse)와 같게. 선택 칸(담당자, 전화번호, 주소)이 시드에서 비면 null(서버 DB와 같음)
export type MockVendor = {
    vendorCode: string
    name: string
    contactPerson: string | null
    phone: string | null
    address: string | null
    active: boolean
}

const vendors: MockVendor[] = seed.vendors.map((row) => ({
    vendorCode: row.code,
    name: row.name,
    contactPerson: row.contact_person || null,
    phone: row.phone || null,
    address: row.address || null,
    active: row.active === 'true',
}))

export type MockPurchaseOrderStatus = 'DRAFT' | 'CONFIRMED' | 'RECEIVED' | 'CANCELED'
export type MockPurchaseOrderLine = {
    lineNo: number
    sku: string
    itemName: string // 주문할 때 부품명(스냅샷)
    unit: string
    unitPrice: number // 주문할 때 단가(스냅샷, 원)
    orderedQuantity: number
    receivedQuantity: number // 입고 수량, 입고 전에는 0(서버 칸이 0 기본값)
}
export type MockPurchaseOrder = {
    poNumber: string
    vendorCode: string
    vendorName: string // 주문할 때 공급사 이름(스냅샷)
    targetWarehouseCode: string // 납품 본사 창고
    status: MockPurchaseOrderStatus
    version: number // 저장(수정, 확정, 취소, 입고)할 때마다 1 올림. 시드는 0(서버 적재 기본값)
    expectedArrivalDate: string | null
    note: string | null
    createdBy: string // 사번
    createdAt: string | null // 서버 LocalDateTime 꼴 'yyyy-MM-ddTHH:mm:ss'(서울)
    confirmedBy: string | null
    confirmedDate: string | null
    confirmedAt: string | null
    receivedBy: string | null
    receivedDate: string | null
    receivedAt: string | null
    lines: MockPurchaseOrderLine[]
}

// 시드 상태 → 서버 상태(백엔드 적재와 같음). 팀 CSV는 옛 이름(CREATED 작성, APPROVED 승인, ORDERED 발주)이고
// 지금 명세에는 승인과 발주 단계가 없어 둘 다 확정(CONFIRMED). 모르는 값이면 조용히 넘기지 않고 멈춤
const PO_STATUS_OF_SEED: Record<string, MockPurchaseOrderStatus> = {
    CREATED: 'DRAFT',
    APPROVED: 'CONFIRMED',
    ORDERED: 'CONFIRMED',
    RECEIVED: 'RECEIVED',
}

// 확정 4건(0003, 0004, 0006, 0007)은 예정일이 5~6월이라 모두 지연, 0004가 AC-04 입고 시연(서울 창고 릴레이 0 → 100)
const purchaseOrders: MockPurchaseOrder[] = seed.purchaseOrders.map((row, index) => {
    const status = PO_STATUS_OF_SEED[row.status]
    if (!status) throw new Error(`시드 구매 주문 상태를 모릅니다: ${row.status}`)
    const vendor = vendors.find((v) => v.vendorCode === row.vendor_code)
    if (!vendor) throw new Error(`시드 구매 주문의 공급사를 찾지 못했습니다: ${row.vendor_code}`)
    const draft = status === 'DRAFT'
    return {
        poNumber: row.po_number,
        vendorCode: row.vendor_code,
        vendorName: vendor.name,
        targetWarehouseCode: row.target_warehouse_code,
        status,
        version: 0,
        // 백엔드 적재는 임시저장 주문의 예정일과 확정 정보를 비우고, 메모의 '승인 대기'를 '작성 중'으로 바꿔 넣음(승인 단계가 없어서)
        expectedArrivalDate: draft ? null : row.expected_arrival,
        note: draft ? row.note.replace('승인 대기', '작성 중') : row.note,
        createdBy: row.created_by,
        // 백엔드 적재는 등록 일시를 넣지 않음(null). 그러면 등록일로 거르는 목록과 숫자에 시드 주문이 안 나올 수 있어 확인 대기
        // (handoff 7장 신다솔). 목은 시드 주문을 목록에서 보며 개발하도록 적재 시각에 번호 순서대로 1분씩 더해 넣음(목 가정)
        createdAt: `${SEED_LOADED_AT.slice(0, 10)}T09:${String(index).padStart(2, '0')}:00`,
        confirmedBy: draft ? null : row.approved_by,
        confirmedDate: draft ? null : row.ordered_at, // 백엔드 적재는 발주일(ordered_at)을 확정일로 씀
        // 시드에 확정 시각, 입고 담당, 입고 처리 시각이 없음: 채우지 않음(D-11)
        confirmedAt: null,
        receivedBy: null,
        receivedDate: row.received_at || null,
        receivedAt: null,
        lines: seed.purchaseOrderLines
            .filter((line) => line.po_number === row.po_number)
            .map((line) => {
                const item = items.find((i) => i.sku === line.sku)
                if (!item) throw new Error(`시드 구매 품목의 부품을 찾지 못했습니다: ${line.sku}`)
                return {
                    lineNo: Number(line.line_no),
                    sku: line.sku,
                    itemName: line.name_snapshot,
                    unit: item.unit, // 줄 시드에 단위가 없어 부품에서(백엔드 적재 값과 같음)
                    unitPrice: Number(line.unit_price_snapshot),
                    orderedQuantity: Number(line.quantity),
                    receivedQuantity: Number(line.received_quantity),
                }
            }),
    }
})

export const db = {
    users: [
        // 팀 공통 시드 master/users.csv 8명(모두 ACTIVE)
        ...seed.users.map((row) =>
            makeUser({
                employeeNumber: row.employee_number,
                name: row.name,
                position: row.position || null, // 빈칸(ADMIN) → null
                role: row.role as Role, // 시드 값은 권한 5종 중 하나
                tenancyCode: tenancyCodeOf(row.tenancy_type, row.tenancy_name),
                createdAt: row.created_at,
            }),
        ),
        // 목 전용 — 시드는 모두 ACTIVE라 강제 변경(AU-02) · 정지 안내(AU-01) 화면을 시험할 계정
        makeUser({ employeeNumber: 'BR006', name: '김현장', position: null, role: 'BRANCH_STAFF', tenancyCode: 'WH-BR-001', createdAt: '2026-12-01', status: 'PENDING' }), // US-04 명세 예시의 등록 직후 사용자
        makeUser({ employeeNumber: 'BR007', name: '정지계정', position: null, role: 'BRANCH_STAFF', tenancyCode: 'WH-BR-001', createdAt: '2026-12-01', status: 'SUSPENDED' }),
    ],
    // 지점 80곳 중 WH-BR-016(서울 중랑지점)만 비활성 — '비활성 포함'을 시험할 수 있음. 창고에서 그때그때 만듦(위 tenanciesOf)
    get tenancies() {
        return tenanciesOf(warehouses)
    },
    items, // 42개, 비활성 2개(ENG-OIL-15W40-4L · WPR-BLD-22)
    warehouses, // 본사 5 · 지점 80(WH-BR-016만 비활성, 재고 행 없음)
    stocks, // 801행, 현재고 0인 행 49개
    movements, // 초기 재고 752건(현재고 양수 행) — 뒤에 쌓인 것일수록 최근
    adjustments, // 시드 0건, 첫 조정은 ADJ-{올해}-0001
    salesOrders, // 6건 — 요청 2 · 승인 3 · 도착 완료 1(SO-2026-0001~0006, 승인 3건은 D-11), 새 요청은 SO-2026-0007부터
    vendors, // 6곳, VD-006(동남자동차부품)만 비활성
    purchaseOrders, // 8건: 임시저장 2, 확정 4(모두 지연), 입고 완료 2(PO-2026-0001~0008)
}

// ── 로그인 세션(웹 인증 AU-05~08) — 실제 서버처럼 세션(sid) 하나에 Refresh 토큰 하나 ──
type MockSession = { employeeNumber: string; refreshToken: string; expiresAt: number }

// 사용자 목록과 달리 localStorage에 둔다 — MSW 핸들러는 페이지 안에서 돌아 새로고침하면 메모리가 비는데,
// 그러면 앱 시작 재발급이 늘 401이라 '새로고침해도 로그인 유지'를 시험할 수 없음. 개발 전용
const SESSIONS_KEY = 'skuad.mock.sessions'

function readSessions(): Record<string, MockSession> {
    try {
        return JSON.parse(localStorage.getItem(SESSIONS_KEY) ?? '{}')
    } catch {
        return {} // 개발자 도구에서 손으로 고쳐 깨졌으면 세션 없음으로
    }
}

function writeSessions(all: Record<string, MockSession>) {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(all))
}

// 웹 Refresh 쿠키 흉내(웹 인증 쿠키 설계 ⑦). 실제로는 서버가 httpOnly 쿠키로 심고 브라우저가 웹 인증 요청에 붙이지만,
// 목은 페이지 안에서 돌아 httpOnly 쿠키를 만들 수 없음(document.cookie로 만들면 자바스크립트가 읽을 수 있고, 같은 이름 쿠키가
// 실제 서버로 가는 요청에도 실림). 그래서 localStorage 키 하나를 쿠키 통으로 — 모든 탭이 같이 써서 실제 쿠키처럼 브라우저에 하나.
// 목 auth 핸들러만 읽고 씀. 화면 코드는 이 키를 모름(실제 쿠키를 못 읽는 것과 같게)
const REFRESH_COOKIE_KEY = 'skuad.mock.refreshCookie'

export const refreshCookie = {
    get: () => localStorage.getItem(REFRESH_COOKIE_KEY),
    // 로그인, 재발급, 비밀번호 변경 성공(Set-Cookie)
    set: (refreshToken: string) => localStorage.setItem(REFRESH_COOKIE_KEY, refreshToken),
    // 로그아웃 성공만(Max-Age=0). 그 밖의 오류 응답(재발급 401, 403 포함)은 쿠키를 바꾸지 않음(12/14 명세)
    clear: () => localStorage.removeItem(REFRESH_COOKIE_KEY),
}

// Access 토큰 → sid. 메모리에만 — 새로고침하면 화면도 Access를 잃고(메모리 보관) 재발급으로 새로 받음
const accessToSid = new Map<string, string>()

export const sessions = {
    // 로그인(새 sid) · 재발급(같은 sid에 새 Refresh — 이전 Refresh는 덮여서 무효)
    save(sid: string, session: MockSession) {
        writeSessions({ ...readSessions(), [sid]: session })
    },
    // 재발급: 지금 쓰는 Refresh가 아니면(교체됨 · 로그아웃) null
    findByRefresh(refreshToken: string) {
        const found = Object.entries(readSessions()).find(([, s]) => s.refreshToken === refreshToken)
        return found ? { sid: found[0], ...found[1] } : null
    },
    remove(sid: string) {
        const all = readSessions()
        delete all[sid]
        writeSessions(all)
    },
    // 비밀번호 변경(AU-08): 이 사용자의 모든 세션 — 다른 기기, 브라우저도 다음 재발급이 401
    removeAllOf(employeeNumber: string) {
        const all = readSessions()
        for (const [sid, s] of Object.entries(all)) if (s.employeeNumber === employeeNumber) delete all[sid]
        writeSessions(all)
    },
    bindAccess(accessToken: string, sid: string) {
        accessToSid.set(accessToken, sid)
    },
    // 보호 API: 세션이 남아 있는 Access면 sid, 아니면 null(→ 401). 로그아웃하면 그 세션의 Access도 함께 무효
    sidOfAccess(accessToken: string) {
        const sid = accessToSid.get(accessToken)
        return sid && readSessions()[sid] ? sid : null
    },
}

// 보호 API 공통(Gateway 흉내): Authorization의 Access → 로그인한 목 사용자. 모르는 토큰 · 끝난 세션이면 null(→ 401)
export function currentUser(request: Request) {
    const accessToken = request.headers.get('Authorization')?.replace('Bearer ', '') ?? ''
    const sid = sessions.sidOfAccess(accessToken)
    if (!sid) return userOfRealAccess(accessToken)
    const { employeeNumber } = readSessions()[sid]
    return db.users.find((u) => u.employeeNumber === employeeNumber) ?? null
}

// 로그인만 실제 서버로 돌렸을 때(VITE_MOCK_OFF에 auth) 아직 목인 도메인이 실제 Access 토큰을 알아보게 한다.
// 사용자 JWT의 sub가 사번(User/Auth 상세 명세 IN-01 로그인 세션 확인)이라, 같은 사번의 목 사용자로 본다.
// 서명과 세션은 검사하지 않음: 목은 개발 모드에서만 켜지고 운영 번들에는 들어가지 않으며, 진짜 검증은 실제 Gateway가 함.
// 만료(exp)는 Gateway처럼 401로 돌려 실제 서버 재발급이 돌게 한다. 토큰은 어디에도 찍지 않음
const warnedEmployeeNumbers = new Set<string>() // 목 사용자에 없다고 이미 알린 사번

function userOfRealAccess(accessToken: string): MockUser | null {
    if (!env.mockOff.includes('auth')) return null // 목 로그인이면 목 토큰만 믿음
    const payload = accessToken.split('.')[1]
    if (!payload) return null
    let parsed: unknown
    try {
        // JWT 본문은 base64url(- _, 끝 = 없음)이라 base64로 바꿔 읽음
        parsed = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    } catch {
        return null // JWT 모양이 아님
    }
    // 본문이 'null'이어도 JSON으로는 읽혀서, 객체인지 먼저 봄(안 보면 .sub에서 TypeError → 401 대신 핸들러 오류, PR #72 리뷰)
    if (typeof parsed !== 'object' || parsed === null) return null
    const { sub, exp } = parsed as { sub?: unknown; exp?: unknown }
    if (typeof sub !== 'string') return null
    if (typeof exp === 'number' && exp * 1000 <= Date.now()) return null
    const employeeNumber = sub
    const user = db.users.find((u) => u.employeeNumber === employeeNumber) ?? null
    if (!user && !warnedEmployeeNumbers.has(employeeNumber)) {
        // 실제 서버 계정이 목 시드에 없으면 목 API가 모두 401이라 원인을 알기 어려움 → 사번만 한 번 알림(토큰은 안 찍음)
        warnedEmployeeNumbers.add(employeeNumber)
        console.warn(
            `목 서버: 실제 로그인 사번 ${employeeNumber}이(가) 목 사용자에 없어 목 API가 401을 줍니다. ` +
                '그 도메인도 VITE_MOCK_OFF에 넣거나, 목 시드에 같은 사번을 추가해 주세요.',
        )
    }
    if (!user) return null
    // 상태는 목 값을 쓰지 않고 ACTIVE로 봄(복사본을 돌려주고 원본은 그대로, #91). 목 상태는 실서버와 이어져 있지 않아
    // (실서버에서 비밀번호를 바꿔도 목은 처음 값), 실서버에서 ACTIVE인 사번이 목에서 PENDING이면 PENDING을 검사하는
    // 목 API가 모두 403을 줘 강제 변경 화면에서 빠져나올 수 없음. 실제 PENDING은 실서버가 판단함(재발급 응답의
    // passwordChangeRequired로 웹이 강제 변경 화면에 두고, 실서버 API는 서버가 403). 목 로그인(목 토큰)은 위 currentUser에서
    // 원본을 그대로 써서 PENDING이면 지금처럼 403(AU-02를 목으로 시험)
    return { ...user, status: 'ACTIVE', passwordChangeRequired: false }
}
