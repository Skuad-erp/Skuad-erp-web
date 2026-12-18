// 라우트 표. 화면 파일은 그 주소를 처음 열 때 받음
import type { ReactElement } from 'react'
import { createBrowserRouter, type RouteObject } from 'react-router'
import { ADMIN_ONLY, BRANCH, HQ, HQ_MANAGERS } from '@/shared/lib'
import { FullPageLoading } from '@/shared/ui'
import { HomeRedirect, RequireAuth, RequireRole } from './guards'
import { NotFoundPage, RootErrorPage, RouteErrorPage } from '@/pages/errors'
import { AppLayout } from './layout'

// 슬라이스마다 파일 하나. errors, 레이아웃, 가드는 처음부터 받음(화면 파일을 못 받아도 오류 화면은 그려야 해서)
const loginPages = () => import('@/pages/login')
const passwordChangePages = () => import('@/pages/password-change')
const myPages = () => import('@/pages/my-page')
const userPages = () => import('@/pages/users')
const dashboardPages = () => import('@/pages/dashboard')
const inventoryPages = () => import('@/pages/inventory')
const movementHistoryPages = () => import('@/pages/movement-history')
const purchaseOrderPages = () => import('@/pages/purchase-orders')
const salesOrderPages = () => import('@/pages/sales-orders')
const itemPages = () => import('@/pages/items')
const warehousePages = () => import('@/pages/warehouses')
const vendorPages = () => import('@/pages/vendors')

// 받는 동안은 이전 화면이 그대로, 받기 실패는 가장 가까운 errorElement로 감
function lazyPage<M>(load: () => Promise<M>, render: (pages: M) => ReactElement) {
    return async () => ({ element: render(await load()) })
}

// 가드 바로 아래 오류 경계. 가드 위에만 두면 받기 실패 때 가드를 건너뛰어 권한 밖 주소도 500 화면이 됨
// 화면 라우트 자신에 errorElement를 두면 안 됨: 받기에 실패한 lazy 라우트는 그리지 않아 빈 화면이 됨
function belowGuard(errorElement: ReactElement, children: RouteObject[]): RouteObject[] {
    return [{ errorElement, children }]
}

export const router = createBrowserRouter([
    // 바깥 오류 경계: 로그인, RequireAuth에서 난 오류. 없으면 React Router 기본 화면(영문)이 뜸
    {
        errorElement: <RootErrorPage />,
        // 새로고침 때 화면 파일을 받는 동안. 없으면 React Router가 빈 화면에 경고를 냄
        hydrateFallbackElement: <FullPageLoading />,
        children: [
            // 로그인 전에도 여는 화면
            { path: '/login', lazy: lazyPage(loginPages, (p) => <p.LoginPage />) },

            // 로그인해야 여는 화면. RequireAuth가 로그인 여부와 PENDING을 먼저 거름
            {
                element: <RequireAuth />,
                children: belowGuard(<RootErrorPage />, [
                    // 사이드바 없는 화면. PENDING은 여기만 열 수 있음
                    { path: '/password/change', lazy: lazyPage(passwordChangePages, (p) => <p.PasswordChangePage mode="forced" />) },

                    // 사이드바 있는 화면
                    {
                        path: '/',
                        element: <AppLayout />,
                        children: [
                            // 안쪽 오류 경계: 화면 오류는 본문 자리에만 그리고 사이드바는 그대로 둠
                            {
                                errorElement: <RouteErrorPage />,
                                children: [
                                    { index: true, element: <HomeRedirect /> },

                                    // 전원
                                    { path: 'me', lazy: lazyPage(myPages, (p) => <p.MyPage />) },
                                    {
                                        path: 'me/password',
                                        lazy: lazyPage(passwordChangePages, (p) => <p.PasswordChangePage mode="self" />),
                                    },
                                    { path: 'inventory', lazy: lazyPage(inventoryPages, (p) => <p.InventoryPage />) },
                                    { path: 'inventory/history', lazy: lazyPage(movementHistoryPages, (p) => <p.MovementHistoryPage />) },
                                    { path: 'sales-orders', lazy: lazyPage(salesOrderPages, (p) => <p.SalesOrderListPage />) },
                                    { path: 'sales-orders/:soNumber', lazy: lazyPage(salesOrderPages, (p) => <p.SalesOrderDetailPage />) },
                                    { path: 'items', lazy: lazyPage(itemPages, (p) => <p.ItemsPage />) },

                                    // ADMIN
                                    {
                                        element: <RequireRole roles={ADMIN_ONLY} />,
                                        children: belowGuard(<RouteErrorPage />, [
                                            { path: 'users', lazy: lazyPage(userPages, (p) => <p.UsersPage />) },
                                        ]),
                                    },

                                    // 본사(HQ)
                                    {
                                        element: <RequireRole roles={HQ} />,
                                        children: belowGuard(<RouteErrorPage />, [
                                            { path: 'dashboard', lazy: lazyPage(dashboardPages, (p) => <p.DashboardPage />) },
                                            {
                                                path: 'purchase-orders',
                                                lazy: lazyPage(purchaseOrderPages, (p) => <p.PurchaseOrderListPage />),
                                            },
                                            {
                                                path: 'purchase-orders/new',
                                                lazy: lazyPage(purchaseOrderPages, (p) => <p.PurchaseOrderFormPage />),
                                            },
                                            {
                                                path: 'purchase-orders/:poNumber',
                                                lazy: lazyPage(purchaseOrderPages, (p) => <p.PurchaseOrderDetailPage />),
                                            },
                                            {
                                                path: 'purchase-orders/:poNumber/edit',
                                                lazy: lazyPage(purchaseOrderPages, (p) => <p.PurchaseOrderFormPage />),
                                            },
                                            {
                                                path: 'sales-orders/:soNumber/ship',
                                                lazy: lazyPage(salesOrderPages, (p) => <p.SalesOrderShipPage />),
                                            },
                                            { path: 'warehouses', lazy: lazyPage(warehousePages, (p) => <p.WarehousesPage />) },
                                        ]),
                                    },

                                    // 지점(BRANCH)
                                    {
                                        element: <RequireRole roles={BRANCH} />,
                                        children: belowGuard(<RouteErrorPage />, [
                                            {
                                                path: 'sales-orders/new',
                                                lazy: lazyPage(salesOrderPages, (p) => <p.SalesOrderCreatePage />),
                                            },
                                            {
                                                path: 'sales-orders/:soNumber/arrive',
                                                lazy: lazyPage(salesOrderPages, (p) => <p.SalesOrderArrivePage />),
                                            },
                                        ]),
                                    },

                                    // ADMIN, HQ_MANAGER
                                    {
                                        element: <RequireRole roles={HQ_MANAGERS} />,
                                        children: belowGuard(<RouteErrorPage />, [
                                            { path: 'vendors', lazy: lazyPage(vendorPages, (p) => <p.VendorsPage />) },
                                        ]),
                                    },

                                    // 없는 주소(CM-02), 사이드바는 그대로
                                    { path: '*', element: <NotFoundPage /> },
                                ],
                            },
                        ],
                    },
                ]),
            },
        ],
    },
])
