// 팀 공통 시드 CSV를 그대로 읽음. 시드가 바뀌면 seed/ 파일만 바꿔 넣음
// src/mocks는 개발 모드에서만 불러와 운영 번들에 안 들어감
import usersCsv from './seed/users.csv?raw'
import warehousesCsv from './seed/warehouses.csv?raw'
import itemsCsv from './seed/items.csv?raw'
import initialStocksCsv from './seed/initial_stocks.csv?raw'
import salesOrdersCsv from './seed/sample_sales_orders.csv?raw'
import salesOrderLinesCsv from './seed/sample_sales_order_lines.csv?raw'
import vendorsCsv from './seed/vendors.csv?raw'
import purchaseOrdersCsv from './seed/sample_purchase_orders.csv?raw'
import purchaseOrderLinesCsv from './seed/sample_purchase_order_lines.csv?raw'

// 팀 시드는 따옴표나 값 안 쉼표가 없어 쉼표로만 나눔. 칸 수가 다르면 틀린 값을 만들지 않고 바로 멈춤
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
    users: parseCsv(usersCsv),
    warehouses: parseCsv(warehousesCsv),
    items: parseCsv(itemsCsv),
    initialStocks: parseCsv(initialStocksCsv),
    salesOrders: parseCsv(salesOrdersCsv),
    salesOrderLines: parseCsv(salesOrderLinesCsv),
    vendors: parseCsv(vendorsCsv),
    purchaseOrders: parseCsv(purchaseOrdersCsv),
    purchaseOrderLines: parseCsv(purchaseOrderLinesCsv),
}
