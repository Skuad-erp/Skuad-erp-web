// 설계 2장 라우트 표. 화면별 lazy는 다듬기 이슈(#120)
import { createBrowserRouter } from 'react-router'
import { ADMIN_ONLY, BRANCH, HQ, HQ_MANAGERS } from '@/shared/lib'
import { HomeRedirect, RequireAuth, RequireRole } from './guards'
import { LoginPage } from '@/pages/login'
import { PasswordChangePage } from '@/pages/password-change'
import { MyPage } from '@/pages/my-page'
import { UsersPage } from '@/pages/users'
import { DashboardPage } from '@/pages/dashboard'
import { InventoryPage } from '@/pages/inventory'
import { MovementHistoryPage } from '@/pages/movement-history'
import { PurchaseOrderDetailPage, PurchaseOrderFormPage, PurchaseOrderListPage } from '@/pages/purchase-orders'
import {
    SalesOrderArrivePage,
    SalesOrderCreatePage,
    SalesOrderDetailPage,
    SalesOrderListPage,
    SalesOrderShipPage,
} from '@/pages/sales-orders'
import { ItemsPage } from '@/pages/items'
import { WarehousesPage } from '@/pages/warehouses'
import { VendorsPage } from '@/pages/vendors'
import { NotFoundPage, RootErrorPage, RouteErrorPage } from '@/pages/errors'
import { AppLayout } from './layout'

export const router = createBrowserRouter([
    // 바깥 오류 경계(#120): 아래 안쪽 경계 밖(로그인, 강제 비밀번호 변경, 가드, 레이아웃과 사이드바)에서 난 오류를 화면 전체에.
    // 없으면 React Router 기본 화면(영문)이 뜸. 경로 없는 라우트라 주소는 그대로
    {
        errorElement: <RootErrorPage />,
        children: [
            // 로그인 전에도 여는 화면
            { path: '/login', element: <LoginPage /> },

            // 로그인해야 여는 화면 — RequireAuth가 로그인 여부와 PENDING을 먼저 거름
            {
                element: <RequireAuth />,
                children: [
                    // 사이드바 없는 화면 — PENDING은 여기만 열 수 있음
                    { path: '/password/change', element: <PasswordChangePage mode="forced" /> },

                    // 사이드바 있는 화면
                    {
                        path: '/',
                        element: <AppLayout />,
                        children: [
                            // 안쪽 오류 경계: 화면이 던진 오류(조회 403은 CM-01, 그 밖은 500 화면)는 본문 자리에만.
                            // 경로 없는 라우트에 붙여 사이드바는 그대로(다른 메뉴를 누르면 오류가 풀림)
                            {
                                errorElement: <RouteErrorPage />,
                                children: [
                                    { index: true, element: <HomeRedirect /> },

                                    // 전원
                                    { path: 'me', element: <MyPage /> },
                                    { path: 'me/password', element: <PasswordChangePage mode="self" /> },
                                    { path: 'inventory', element: <InventoryPage /> },
                                    { path: 'inventory/history', element: <MovementHistoryPage /> },
                                    { path: 'sales-orders', element: <SalesOrderListPage /> },
                                    { path: 'sales-orders/:soNumber', element: <SalesOrderDetailPage /> },
                                    { path: 'items', element: <ItemsPage /> },

                                    // ADMIN
                                    {
                                        element: <RequireRole roles={ADMIN_ONLY} />,
                                        children: [{ path: 'users', element: <UsersPage /> }],
                                    },

                                    // 본사(HQ)
                                    {
                                        element: <RequireRole roles={HQ} />,
                                        children: [
                                            { path: 'dashboard', element: <DashboardPage /> },
                                            { path: 'purchase-orders', element: <PurchaseOrderListPage /> },
                                            { path: 'purchase-orders/new', element: <PurchaseOrderFormPage /> },
                                            { path: 'purchase-orders/:poNumber', element: <PurchaseOrderDetailPage /> },
                                            { path: 'purchase-orders/:poNumber/edit', element: <PurchaseOrderFormPage /> },
                                            { path: 'sales-orders/:soNumber/ship', element: <SalesOrderShipPage /> },
                                            { path: 'warehouses', element: <WarehousesPage /> },
                                        ],
                                    },

                                    // 지점(BRANCH)
                                    {
                                        element: <RequireRole roles={BRANCH} />,
                                        children: [
                                            { path: 'sales-orders/new', element: <SalesOrderCreatePage /> },
                                            { path: 'sales-orders/:soNumber/arrive', element: <SalesOrderArrivePage /> },
                                        ],
                                    },

                                    // ADMIN, HQ_MANAGER
                                    {
                                        element: <RequireRole roles={HQ_MANAGERS} />,
                                        children: [{ path: 'vendors', element: <VendorsPage /> }],
                                    },

                                    // 없는 주소 — 사이드바는 그대로(CM-02)
                                    { path: '*', element: <NotFoundPage /> },
                                ],
                            },
                        ],
                    },
                ],
            },
        ],
    },
])
