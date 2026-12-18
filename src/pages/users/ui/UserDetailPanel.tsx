// US-03 사용자 상세 패널(ADMIN). 목록 줄 값이 아니라 상세 응답을 씀
// 아래 버튼은 다시 받은 상세의 상태로만 그림. 모달은 페이지가 가짐(onAction, onEdit)
import { IconX } from '@tabler/icons-react'
import { ApiError, useTenancyName, useUser, type UserDetail } from '@/shared/api'
import { ROLE_LABEL } from '@/shared/lib'
import { Button, DetailLoadFailed, DetailPanel, StateMessage, StatusDot } from '@/shared/ui'
import { USER_STATUS_VIEW } from '../model/userList'
import type { UserActionKind } from './UserActionDialogs'

type UserDetailPanelProps = {
    employeeNumber: string // 주소 ?selected=의 사번(지금 페이지에 없어도 상세를 따로 불러 엶)
    onClose: () => void
    onAction: (kind: UserActionKind, user: UserDetail) => void
    onEdit: (user: UserDetail) => void
}

export function UserDetailPanel({ employeeNumber, onClose, onAction, onEdit }: UserDetailPanelProps) {
    const user = useUser(employeeNumber)
    // 소속 이름은 목록 표와 같은 캐시라 요청이 늘지 않음
    const tenancyName = useTenancyName(user.data?.tenancyCode ?? '')
    const closeButton = (
        <button type="button" aria-label="상세 닫기" onClick={onClose} className="-m-1 shrink-0 cursor-pointer rounded p-1 text-text-secondary">
            <IconX size={20} stroke={1.6} aria-hidden />
        </button>
    )

    // 404는 보던 내용이 있어도 '찾을 수 없음'으로. 그 밖의 실패는 보던 내용을 두고, 없을 때만 다시 시도
    const notFound = user.error instanceof ApiError && user.error.status === 404
    if (notFound || !user.data) {
        return (
            <DetailPanel label="사용자 상세" header={<div className="flex justify-end">{closeButton}</div>}>
                {notFound ? (
                    <StateMessage title={(user.error as ApiError).message} />
                ) : user.error ? (
                    <DetailLoadFailed title="사용자 정보를 불러오지 못했습니다" onRetry={() => void user.refetch()} />
                ) : (
                    <PanelLoading />
                )}
            </DetailPanel>
        )
    }

    const data = user.data
    const suspended = data.status === 'SUSPENDED'
    // ADMIN 계정은 서버가 정지, 초기화를 막아서 정보 수정만
    const protectedAccount = data.role === 'ADMIN'

    return (
        <DetailPanel
            label="사용자 상세"
            header={
                <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2.5">
                            <h2 className="truncate text-heading text-text">{data.name}</h2>
                            {/* 정지는 배지, 나머지는 색 점 */}
                            {suspended ? (
                                <span className="shrink-0 rounded-sm border border-danger px-2 py-0.5 text-label text-danger">정지</span>
                            ) : (
                                <StatusDot tone={USER_STATUS_VIEW[data.status].tone}>{USER_STATUS_VIEW[data.status].label}</StatusDot>
                            )}
                        </div>
                        {suspended && <p className="mt-1.5 text-caption text-text-secondary">정지된 계정입니다.</p>}
                    </div>
                    {closeButton}
                </div>
            }
            footer={
                <>
                    {!protectedAccount && (
                        <>
                            {/* 왼쪽 글자 버튼: 정지는 빨강, 정지 계정이면 정지 해제 */}
                            {suspended ? (
                                <Button variant="primary-text" onClick={() => onAction('resume', data)} className="mr-auto -ml-3">
                                    정지 해제
                                </Button>
                            ) : (
                                <Button variant="danger-text" onClick={() => onAction('suspend', data)} className="mr-auto -ml-3">
                                    정지
                                </Button>
                            )}
                            <Button variant="secondary" onClick={() => onAction('reset', data)}>
                                비밀번호 초기화
                            </Button>
                        </>
                    )}
                    <Button onClick={() => onEdit(data)}>정보 수정</Button>
                </>
            }
        >
            <dl className="flex flex-col px-4 py-2">
                <Field label="사번" value={data.employeeNumber} />
                <Field label="소속" value={tenancyName} />
                <Field label="권한" value={ROLE_LABEL[data.role]} />
                <Field label="직급" value={data.position} />
                <Field label="가입일" value={data.createdAt} />
                <Field label="마지막 로그인" value={data.lastLoginAt} />
                <Field label="비밀번호 변경일" value={data.passwordChangedAt} />
            </dl>
        </DetailPanel>
    )
}

// 정보 한 줄. 값이 null일 때만 대시로 표시
function Field({ label, value }: { label: string; value: string | null }) {
    return (
        <div className="flex items-baseline gap-4 border-b border-divider py-3 last:border-b-0">
            <dt className="w-28 shrink-0 text-caption text-text-secondary">{label}</dt>
            <dd className="min-w-0 text-body break-words text-text">{value ?? '—'}</dd>
        </div>
    )
}

// 불러오는 중: 회색 줄
function PanelLoading() {
    return (
        <div className="flex flex-col gap-3 p-4">
            <p role="status" className="sr-only">
                불러오는 중
            </p>
            {Array.from({ length: 7 }, (_, i) => (
                <div key={i} aria-hidden className={`h-3 rounded-xs bg-divider ${i % 2 === 0 ? 'w-full' : 'w-7/8'}`} />
            ))}
        </div>
    )
}
