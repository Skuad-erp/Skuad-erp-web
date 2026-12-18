// PO-04 공급사 목록(ADMIN, HQ_MANAGER). 상세 화면이 없어 행 메뉴 첫 항목이 '수정'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { IconPlus } from '@tabler/icons-react'
import { failureOf, sessionGeneration } from '@/features/order-recovery'
import { ApiError, useSetVendorActive, useVendors, vendorKeys, type VendorRow } from '@/shared/api'
import { useLastPageFallback, useListParams } from '@/shared/lib'
import { Button, ConfirmModal, DataTable, RowMenu, StatusDot, useToast, type Column, type RowMenuItem } from '@/shared/ui'
import { VENDOR_LIST, vendorStatusOf } from '../model/vendorList'
import { VendorFormModal, type VendorFormTarget } from './VendorFormModal'

// 활성 변경 결과를 모를 때. 바꿀 값을 보내는 요청이라 다시 보내도 같아서 CM-08 잠금 없이 안내만
const UNKNOWN_OUTCOME = '처리 결과를 확인하지 못했습니다. 목록에서 상태를 확인해 주세요.'

export function VendorsPage() {
    const list = useListParams(VENDOR_LIST)
    const { page, size } = list.params
    const vendors = useVendors({ page, size })
    useLastPageFallback(list, vendors)
    const queryClient = useQueryClient()
    const showToast = useToast()

    // 모달은 열 때마다 key를 바꿔 새로 만들고, 닫아도 남겨 둠(닫힐 때 커서가 연 버튼으로 돌아가게)
    const [form, setForm] = useState<{ key: number; open: boolean; target: VendorFormTarget } | null>(null)
    const openForm = (target: VendorFormTarget) => setForm((prev) => ({ key: (prev?.key ?? 0) + 1, open: true, target }))
    const closeForm = () => setForm((prev) => prev && { ...prev, open: false })

    // 비활성은 확인 모달을 거치고 재활성은 바로 보냄. 처리 중 표시가 섞이지 않게 요청을 둘로 나눔
    const deactivate = useSetVendorActive()
    const reactivate = useSetVendorActive()
    const [deactivating, setDeactivating] = useState<VendorRow | null>(null)
    const changeActive = (request: typeof deactivate, row: VendorRow, active: boolean, done?: () => void) => {
        // 그사이 사용자가 바뀌었으면 결과를 버림. 목록 재조회는 훅이 함
        const session = sessionGeneration()
        void request.mutateAsync({ vendorCode: row.vendorCode, active }).then(
            (result) => {
                if (sessionGeneration() !== session) return
                done?.()
                // 문구는 보낸 값이 아니라 응답의 active로
                showToast({ message: `${result.vendorCode} 공급사를 ${result.active ? '활성' : '비활성'}으로 바꿨습니다.` })
            },
            (error: unknown) => {
                if (sessionGeneration() !== session) return
                done?.() // 확인 모달을 닫고 알림(열린 동안은 토스트가 가려짐)
                const failure = failureOf(error)
                if (failure === 'unknown') showToast({ message: UNKNOWN_OUTCOME })
                if (failure === 'refused') showToast({ message: (error as ApiError).message })
            },
        )
    }

    const menuItems = (row: VendorRow): RowMenuItem[] => [
        { label: '수정', onSelect: () => openForm({ mode: 'edit', vendorCode: row.vendorCode }) },
        row.active
            ? { label: '비활성', danger: true, dividerBefore: true, onSelect: () => setDeactivating(row) }
            : { label: '재활성', dividerBefore: true, onSelect: () => changeActive(reactivate, row, true) },
    ]

    const refresh = () => void queryClient.invalidateQueries({ queryKey: vendorKeys.lists })
    const goCreate = () => openForm({ mode: 'create' })

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤
        <div className="flex h-screen flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">공급사</h1>
                <Button onClick={goCreate} className="ml-auto gap-1.5">
                    <IconPlus size={16} aria-hidden />
                    공급사 추가
                </Button>
            </div>

            <DataTable
                label="공급사 목록"
                columns={makeColumns(menuItems)}
                rowKey={(row) => row.vendorCode}
                data={vendors.data}
                isError={vendors.isError}
                onRefresh={refresh}
                list={list}
                emptyAction={
                    <Button onClick={goCreate} className="w-35">
                        공급사 추가
                    </Button>
                }
            />

            {form && <VendorFormModal key={form.key} open={form.open} target={form.target} onClose={closeForm} />}
            {/* 되돌릴 수 있는 동작이라 빨강 대신 주 버튼. 서버가 초안 저장, 확정 때 공급사 활성을 봐서 임시저장 주문이 막힘 */}
            <ConfirmModal
                open={deactivating !== null}
                title="공급사 비활성"
                target={deactivating ? `${deactivating.vendorCode} ${deactivating.name}` : ''}
                result="비활성으로 바꾸면 새 구매 주문의 공급사 후보에서 빠집니다. 이 공급사로 임시저장한 주문은 다시 활성으로 바꾸거나 공급사를 바꿔야 저장, 확정할 수 있습니다."
                confirmLabel="비활성"
                pending={deactivate.isPending}
                onConfirm={() => deactivating && changeActive(deactivate, deactivating, false, () => setDeactivating(null))}
                onClose={() => setDeactivating(null)}
            />
        </div>
    )
}

// 정렬 단추 없음(서버 코드 오름차순 고정). 이름만 너비를 비워 남은 폭을 갖게 함
function makeColumns(menuItems: (row: VendorRow) => RowMenuItem[]): readonly Column<VendorRow, 'vendorCode'>[] {
    return [
        { key: 'vendorCode', header: '공급사 코드', tone: 'strong', width: 160, render: (row) => row.vendorCode },
        { key: 'name', header: '공급사 이름', render: (row) => row.name },
        {
            key: 'status',
            header: '상태',
            width: 112,
            className: 'pl-6',
            render: (row) => {
                const status = vendorStatusOf(row.active)
                return <StatusDot tone={status.tone}>{status.label}</StatusDot>
            },
        },
        {
            key: 'menu',
            header: '',
            align: 'right',
            width: 56,
            render: (row) => <RowMenu label={`${row.vendorCode} 메뉴`} items={menuItems(row)} />,
        },
    ]
}
