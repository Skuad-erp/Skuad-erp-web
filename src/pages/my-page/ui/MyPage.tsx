// MY-01 마이페이지 — 내 정보(읽기 전용) + 비밀번호 변경(자율 모드)으로 이동
import { useNavigate } from 'react-router'
import { IconInfoCircle, IconLock, IconShield, IconUser, type Icon } from '@tabler/icons-react'
import { useMe, useTenancies, type UserDetail } from '@/shared/api'
import { ROLE_LABEL } from '@/shared/lib'
import { Button } from '@/shared/ui'

export function MyPage() {
    const me = useMe()

    return (
        <div className="p-8">
            <h1 className="text-title text-text">마이페이지</h1>
            {/* 데이터가 있으면 먼저 — 다시 불러오기(창 포커스 등)가 실패해도 보던 정보를 지우지 않음 */}
            {me.data ? (
                <MyInfo me={me.data} />
            ) : me.isError ? (
                <LoadFailed retrying={me.isFetching} onRetry={() => me.refetch()} />
            ) : (
                <p role="status" className="sr-only">
                    불러오는 중
                </p>
            )}
        </div>
    )
}

// 값이 null이면 "—"(화면 명세 MY-01)
const orDash = (value: string | null) => value ?? '—'

// 소속 코드 → 이름. 폐점 지점 소속일 수 있어 비활성 포함으로 부름(화면 명세 MY-01).
// 불러오는 중이면 빈칸, 소속 목록 처음 불러오기가 실패하면 "—"(내 정보까지 실패로 보이지 않게).
// 다시 불러오기가 실패하면 보던 이름 유지 — 내 정보와 같은 '데이터 → 오류 → 로딩' 순서(PR #12 리뷰 2차)
function useTenancyName(tenancyCode: string) {
    const { data, isPending } = useTenancies({ includeInactive: true })
    return data?.find((t) => t.tenancyCode === tenancyCode)?.name ?? (isPending ? '' : '—')
}

function MyInfo({ me }: { me: UserDetail }) {
    const navigate = useNavigate()
    const tenancyName = useTenancyName(me.tenancyCode)

    return (
        <>
            <section className="mt-6 rounded-lg border border-divider">
                <CardHeader icon={IconUser} title="본인 정보" />
                <div className="flex gap-8 px-6 py-8">
                    <div className="flex w-50 shrink-0 flex-col items-center gap-2">
                        <span className="mb-3 flex size-24 items-center justify-center rounded-full bg-primary text-title text-white">
                            {me.name.charAt(0)}
                        </span>
                        <p className="text-heading text-text">{me.name}</p>
                        <p className="text-caption text-text-secondary">{me.employeeNumber}</p>
                        {/* 권한 배지 — 공통 StatusBadge를 만들면 바꿈 */}
                        <span className="inline-flex h-5 items-center rounded border border-border-input px-2 text-label text-text-secondary">
                            {ROLE_LABEL[me.role]}
                        </span>
                    </div>
                    <div className="min-w-0 flex-1">
                        <dl className="grid grid-cols-2 gap-x-8">
                            <InfoItem label="소속" value={tenancyName} />
                            <InfoItem label="직급" value={orDash(me.position)} />
                            <InfoItem label="가입일" value={me.createdAt} />
                            <InfoItem label="마지막 로그인" value={orDash(me.lastLoginAt)} />
                        </dl>
                        {/* ADMIN은 숨김(12/7) — 문의할 관리자가 본인이고, 이름 · 직급은 사용자 관리(US-04)에서 직접 고칠 수 있음
                            (User/Auth 상세 명세 US-04). 백엔드 명세는 'Role: 전체'라 확인 대기(handoff 7장) */}
                        {me.role !== 'ADMIN' && (
                            <p className="mt-4 flex items-center gap-1.5 text-caption text-text-secondary">
                                <IconInfoCircle size={14} aria-hidden />
                                본인 정보는 직접 수정할 수 없습니다. 변경이 필요하면 관리자에게 문의하세요.
                            </p>
                        )}
                    </div>
                </div>
            </section>

            <section className="mt-6 rounded-lg border border-divider">
                <CardHeader icon={IconShield} title="보안" />
                <div className="flex items-center justify-between px-6 py-5">
                    <div className="flex items-center gap-3">
                        <span className="flex size-10 items-center justify-center rounded-full bg-surface-subtle text-text-secondary">
                            <IconLock size={20} aria-hidden />
                        </span>
                        <div>
                            <p className="text-body-strong text-text">비밀번호</p>
                            <p className="text-caption text-text-secondary">마지막 변경 {orDash(me.passwordChangedAt)}</p>
                        </div>
                    </div>
                    <Button onClick={() => navigate('/me/password')}>비밀번호 변경</Button>
                </div>
            </section>
        </>
    )
}

function CardHeader({ icon: CardIcon, title }: { icon: Icon; title: string }) {
    return (
        <h2 className="flex h-12 items-center gap-2 border-b border-divider px-6 text-body-strong text-text">
            <CardIcon size={16} className="text-text-secondary" aria-hidden />
            {title}
        </h2>
    )
}

function InfoItem({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex h-12 items-center border-b border-divider">
            <dt className="w-30 shrink-0 text-caption text-text-secondary">{label}</dt>
            <dd className="min-w-0 truncate text-body text-text">{value}</dd>
        </div>
    )
}

// 조회 실패(화면 명세 MY-01 '해당 영역에 다시 시도', 모양은 CM-10 목록 조회 실패를 따름)
function LoadFailed({ retrying, onRetry }: { retrying: boolean; onRetry: () => void }) {
    return (
        <div className="mt-6 flex flex-col items-center rounded-lg border border-divider py-16 text-center">
            <p className="text-heading text-danger">내 정보를 불러오지 못했습니다</p>
            <p className="mt-2 text-body text-text-secondary">조회에 실패했습니다. 다시 시도해 주세요.</p>
            <Button variant="secondary" pending={retrying} onClick={onRetry} className="mt-6">
                다시 시도
            </Button>
        </div>
    )
}
