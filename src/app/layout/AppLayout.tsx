// 사이드바 있는 화면의 틀 — 왼쪽 사이드바, 오른쪽에 주소에 맞는 화면(Outlet)
import { Outlet } from 'react-router'
import { Sidebar } from './Sidebar'

export function AppLayout() {
    return (
        <div className="flex min-h-screen">
            <Sidebar />
            <main className="min-w-0 flex-1">
                <Outlet />
            </main>
        </div>
    )
}
