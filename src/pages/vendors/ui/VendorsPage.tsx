// PO-04 공급사 목록(ADMIN, HQ_MANAGER). 상세 화면이 없어 담당자, 전화번호, 주소까지 목록에 보임(12/21)
// 줄 끝 [수정], 상태 칸 버튼으로 바로 바꿈
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { IconPlus } from '@tabler/icons-react'
import { failureOf, sessionGeneration } from '@/features/order-recovery'
import { ApiError, useSetVendorActive, useVendors, vendorKeys, type VendorRow } from '@/shared/api'
import { useLastPageFallback, useListParams } from '@/shared/lib'
import { ActiveStatus, Button, ConfirmModal, DataTable, TextAction, useToast, type Column } from '@/shared/ui'
import { VENDOR_LIST } from '../model/vendorList'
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

    // 상태 칸 버튼(12/20): 활성을 누르면 확인 모달, 비활성을 누르면 바로 재활성
    const manage: RowManage = {
        edit: (row) => openForm({ mode: 'edit', vendorCode: row.vendorCode }),
        toggle: (row) => (row.active ? setDeactivating(row) : changeActive(reactivate, row, true)),
    }

    const refresh = () => void queryClient.invalidateQueries({ queryKey: vendorKeys.lists })
    const goCreate = () => openForm({ mode: 'create' })

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤
        <div className="flex h-app flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">공급사</h1>
                <Button onClick={goCreate} className="ml-auto gap-1.5">
                    <IconPlus size={16} aria-hidden />
                    공급사 추가
                </Button>
            </div>

            <DataTable
                label="공급사 목록"
                columns={makeColumns(manage)}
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
                result="비활성으로 바꾸면 새 구매 주문에서 고를 수 없고, 이 공급사로 임시저장한 주문은 저장, 확정할 수 없습니다."
                confirmLabel="비활성"
                pending={deactivate.isPending}
                onConfirm={() => deactivating && changeActive(deactivate, deactivating, false, () => setDeactivating(null))}
                onClose={() => setDeactivating(null)}
            />
        </div>
    )
}

// 정렬 단추 없음(서버 코드 오름차순 고정)
type RowManage = { edit: (row: VendorRow) => void; toggle: (row: VendorRow) => void }

// 담당자, 전화번호, 주소는 선택 입력이라 비면 '—'. 길면 말줄임하고 마우스를 올리면 전체
function optionalText(value: string | null) {
    return value ? (
        <span className="block truncate" title={value}>
            {value}
        </span>
    ) : (
        '—'
    )
}

function makeColumns(manage: RowManage): readonly Column<VendorRow, 'vendorCode'>[] {
    return [
        { key: 'vendorCode', header: '공급사 코드', tone: 'strong', width: 144, render: (row) => row.vendorCode },
        // 상태와 [수정]은 붙어 있게 고정, 나머지 칸은 넓어지면 비율대로 늘어남(12/21)
        { key: 'name', header: '공급사 이름', width: 208, render: (row) => row.name },
        { key: 'contactPerson', header: '담당자', width: 112, render: (row) => optionalText(row.contactPerson) },
        { key: 'phone', header: '전화번호', width: 144, render: (row) => optionalText(row.phone) },
        // 주소는 창고 목록(WH-01)과 같은 보조 글자
        { key: 'address', header: '주소', tone: 'muted', width: 280, render: (row) => optionalText(row.address) },
        {
            key: 'status',
            header: '상태',
            width: 88,
            fixed: true,
            render: (row) => <ActiveStatus active={row.active} name={row.vendorCode} onToggle={() => manage.toggle(row)} />,
        },
        // 줄 끝 [수정](행 메뉴 대신, 12/20). 비활성 공급사도 수정할 수 있음
        {
            key: 'edit',
            header: '',
            width: 72,
            fixed: true,
            render: (row) => (
                <TextAction label={`${row.vendorCode} 수정`} onClick={() => manage.edit(row)}>
                    수정
                </TextAction>
            ),
        },
    ]
}
