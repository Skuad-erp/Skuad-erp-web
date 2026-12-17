// 설계 2장 라우트 표. 화면은 그 주소를 처음 열 때 받음(#120 화면별 lazy)
import type { ReactElement } from 'react'
import { createBrowserRouter, type RouteObject } from 'react-router'
import { ADMIN_ONLY, BRANCH, HQ, HQ_MANAGERS } from '@/shared/lib'
import { FullPageLoading } from '@/shared/ui'
import { HomeRedirect, RequireAuth, RequireRole } from './guards'
import { NotFoundPage, RootErrorPage, RouteErrorPage } from '@/pages/errors'
import { AppLayout } from './layout'

// 화면 묶음(슬라이스)마다 파일 하나(#120 D1). import는 지금처럼 슬라이스 index.ts로만 하고, 같은 슬라이스의 라우트(구매 4개,
// 발주 5개)는 같은 import라 파일을 한 번만 받음.
// 위의 errors 슬라이스, 레이아웃, 가드는 처음부터 받음(E1): 화면 파일을 못 받을 때도 오류 화면은 그려야 하고, 사이드바는
// 모든 로그인 화면에 있어서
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

// 라우트 lazy(React Router): 그 주소로 갈 때 묶음 파일을 받은 뒤 화면을 그림. 받는 동안은 이전 화면이 그대로(따로 표시 안 함, F1),
// 받기 실패는 가장 가까운 errorElement로(사이드바 안이면 본문에 500 화면). React.lazy와 달리 Suspense 경계가 따로 필요 없음.
// element로 돌려줘서 값을 넘기는 화면(PasswordChangePage mode)도 같은 모양
function lazyPage<M>(load: () => Promise<M>, render: (pages: M) => ReactElement) {
    return async () => ({ element: render(await load()) })
}

// 가드(RequireAuth, RequireRole) 바로 아래의 오류 경계(PR #121 리뷰). 화면 파일 받기 실패는 그 라우트 위의 가장 가까운 경계로
// 가고, 경계 아래 라우트는 그리지 않음. 경계가 가드 위에만 있으면 가드를 건너뛰어 권한 밖 주소도 500 화면이 됨. 가드 아래에 두면
// 가드가 먼저 그려져 권한 밖은 CM-01, 로그인 전은 로그인 화면으로 감.
// 화면 라우트 자신에 errorElement를 두면 안 됨: React Router는 lazy가 남은(받기에 실패한) 라우트를 그리지 않아 빈 화면이 됨
function belowGuard(errorElement: ReactElement, children: RouteObject[]): RouteObject[] {
    return [{ errorElement, children }]
}

export const router = createBrowserRouter([
    // 바깥 오류 경계(#120): 아래 경계들 밖(로그인, RequireAuth)에서 난 오류를 화면 전체에.
    // 없으면 React Router 기본 화면(영문)이 뜸. 경로 없는 라우트라 주소는 그대로
    {
        errorElement: <RootErrorPage />,
        // 첫 진입(새로고침) 때 화면 파일을 받는 동안. 라우터는 이 파일이 실행될 때(앱 시작) 만들어지며 바로 받기 시작해 보통은
        // 앱 시작 확인(재발급)과 겹쳐 끝나 있음. 없으면 React Router가 빈 화면에 경고를 냄
        hydrateFallbackElement: <FullPageLoading />,
        children: [
            // 로그인 전에도 여는 화면
            { path: '/login', lazy: lazyPage(loginPages, (p) => <p.LoginPage />) },

            // 로그인해야 여는 화면 — RequireAuth가 로그인 여부와 PENDING을 먼저 거름.
            // 그 아래 경계(강제 비밀번호 변경, 레이아웃과 사이드바의 오류)는 사이드바가 없어 화면 전체(RootErrorPage)
            {
                element: <RequireAuth />,
                children: belowGuard(<RootErrorPage />, [
                    // 사이드바 없는 화면 — PENDING은 여기만 열 수 있음
                    { path: '/password/change', lazy: lazyPage(passwordChangePages, (p) => <p.PasswordChangePage mode="forced" />) },

                    // 사이드바 있는 화면
                    {
                        path: '/',
                        element: <AppLayout />,
                        children: [
                            // 안쪽 오류 경계: 화면이 던진 오류(조회 403은 CM-01, 그 밖은 500 화면)는 본문 자리에만.
                            // 경로 없는 라우트에 붙여 사이드바는 그대로(다른 메뉴를 누르면 오류가 풀림). 아래 RequireRole 밑에도 같은 경계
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

                                    // 없는 주소 — 사이드바는 그대로(CM-02)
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
