// 팀 공통 시드(sample data/*.csv)를 손으로 옮기지 않고 그대로 읽는다 — 팀 시드가 바뀌면 seed/ 파일만 바꿔 넣음.
// ?raw: Vite가 파일 내용을 문자열로 넣어 줌. src/mocks는 개발 모드에서만 불러와 운영 번들에 안 들어감
import usersCsv from './seed/users.csv?raw'
import warehousesCsv from './seed/warehouses.csv?raw'
import itemsCsv from './seed/items.csv?raw'
import initialStocksCsv from './seed/initial_stocks.csv?raw'
import salesOrdersCsv from './seed/sample_sales_orders.csv?raw'
import salesOrderLinesCsv from './seed/sample_sales_order_lines.csv?raw'
import vendorsCsv from './seed/vendors.csv?raw'
import purchaseOrdersCsv from './seed/sample_purchase_orders.csv?raw'
import purchaseOrderLinesCsv from './seed/sample_purchase_order_lines.csv?raw'

// 팀 시드는 따옴표 · 값 안 쉼표가 없는 단순 CSV(12/7 확인)라 쉼표로만 나눈다.
// 칸 수가 머리줄과 다르면(누가 쉼표 든 값을 넣음) 조용히 틀린 값을 만들지 않고 바로 멈춤
function parseCsv(text: string): Record<string, string>[] {
    const [header, ...lines] = text.trim().split(/\r?\n/)
    const keys = header.split(',')
    return lines.map((line) => {
        const cells = line.split(',')
        if (cells.length !== keys.length) throw new Error(`시드 CSV 칸 수가 머리줄과 다릅니다: ${line}`)
        return Object.fromEntries(keys.map((key, i) => [key, cells[i]]))
    })
}

export const seed = {
    users: parseCsv(usersCsv), // master/users.csv
    warehouses: parseCsv(warehousesCsv), // master/warehouses.csv
    items: parseCsv(itemsCsv), // master/items.csv — 부품 42개(비활성 2개)
    initialStocks: parseCsv(initialStocksCsv), // demo/initial_stocks.csv — 창고 × 부품 801행
    salesOrders: parseCsv(salesOrdersCsv), // demo/sample_sales_orders.csv — 발주 6건
    salesOrderLines: parseCsv(salesOrderLinesCsv), // demo/sample_sales_order_lines.csv — 발주 품목 12줄
    vendors: parseCsv(vendorsCsv), // master/vendors.csv: 공급사 6곳(VD-006만 비활성)
    purchaseOrders: parseCsv(purchaseOrdersCsv), // demo/sample_purchase_orders.csv: 구매 주문 8건
    purchaseOrderLines: parseCsv(purchaseOrderLinesCsv), // demo/sample_purchase_order_lines.csv: 구매 품목 18줄
}
