// US-03 사용자 상세 패널(ADMIN). 설계 docs/designs/us-users.md 2장. 목록 줄의 값이 아니라 상세 응답(GET /api/users/{사번})을 그대로 씀.
// IV-01 패널과 같은 틀(DetailPanel)이지만 처음엔 닫혀 있고(정할 것 A) 줄을 눌러 열기 때문에 머리에 닫기 버튼을 둠.
// 아래 버튼(정지 또는 정지 해제, 비밀번호 초기화, 정보 수정)은 다시 받은 상세의 상태로만 그림. 정지와 초기화는 페이지의 확인 모달
// (onAction, 행 메뉴와 공용), 정보 수정은 페이지의 수정 모달(onEdit, US-04)
import { IconX } from '@tabler/icons-react'
import { ApiError, useTenancyName, useUser, type UserDetail } from '@/shared/api'
import { ROLE_LABEL } from '@/shared/lib'
import { Button, DetailLoadFailed, DetailPanel, StateMessage, StatusDot } from '@/shared/ui'
import { USER_STATUS_VIEW } from '../model/userList'
import type { UserActionKind } from './UserActionDialogs'

type UserDetailPanelProps = {
    employeeNumber: string // 주소 ?selected=의 사번(지금 페이지에 없는 사번이어도 상세를 따로 불러 엶, 정할 것 A)
    onClose: () => void
    onAction: (kind: UserActionKind, user: UserDetail) => void
    onEdit: (user: UserDetail) => void
}

export function UserDetailPanel({ employeeNumber, onClose, onAction, onEdit }: UserDetailPanelProps) {
    const user = useUser(employeeNumber)
    // 소속은 코드로 오므로 비활성 포함 소속 목록으로 이름(목록 표와 같은 캐시라 요청이 늘지 않음). 불러오는 중엔 빈칸
    const tenancyName = useTenancyName(user.data?.tenancyCode ?? '')
    const closeButton = (
        <button type="button" aria-label="상세 닫기" onClick={onClose} className="-m-1 shrink-0 cursor-pointer rounded p-1 text-text-secondary">
            <IconX size={20} stroke={1.6} aria-hidden />
        </button>
    )

    // 404(없는 사번)는 보던 내용이 있어도 '찾을 수 없음'으로(처리 뒤 다시 받았는데 404인 경우까지). 문구는 서버 message(IV-01과 같음).
    // 그 밖의 실패는 보던 내용을 두고(다시 받기 실패), 내용이 없을 때만 다시 시도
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
    // ADMIN 줄 = 본인 줄(ADMIN은 사번 ADMIN 하나, 설계 1장). 서버가 막는 기준(USER_ADMIN_PROTECTED)이 ADMIN 계정이라 역할로 가림.
    // 본인은 정지, 초기화 없이 정보 수정만(화면 명세 US-03)
    const protectedAccount = data.role === 'ADMIN'

    return (
        <DetailPanel
            label="사용자 상세"
            header={
                <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2.5">
                            <h2 className="truncate text-heading text-text">{data.name}</h2>
                            {/* 정지는 배지(테두리와 글자 danger, 화면 명세 US-03), 그 밖은 목록과 같은 색 점 */}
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
                            {/* 왼쪽 글자 버튼(mr-auto): 정지는 빨강, 정지면 정지 해제(남색), 화면 명세 US-03 */}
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

// 정보 한 줄: 이름 왼쪽, 값 오른쪽. 값이 null일 때만 "—"(화면 명세 US-03 '응답 필드를 그대로 쓰고')
function Field({ label, value }: { label: string; value: string | null }) {
    return (
        <div className="flex items-baseline gap-4 border-b border-divider py-3 last:border-b-0">
            <dt className="w-28 shrink-0 text-caption text-text-secondary">{label}</dt>
            <dd className="min-w-0 text-body break-words text-text">{value ?? '—'}</dd>
        </div>
    )
}

// 불러오는 중: IV-01 패널과 같은 회색 줄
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
