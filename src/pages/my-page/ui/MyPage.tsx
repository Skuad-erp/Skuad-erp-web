// MY-01 마이페이지. 내 정보(읽기 전용)와 비밀번호 변경으로 가는 버튼
import { useNavigate } from 'react-router'
import { IconInfoCircle, IconLock, IconShield, IconUser, type Icon } from '@tabler/icons-react'
import { useMe, useTenancyName, type UserDetail } from '@/shared/api'
import { ROLE_LABEL } from '@/shared/lib'
import { Button } from '@/shared/ui'

export function MyPage() {
    const me = useMe()

    return (
        <div className="p-8">
            <h1 className="text-title text-text">마이페이지</h1>
            {/* 데이터가 있으면 먼저: 다시 불러오기가 실패해도 보던 정보를 지우지 않음 */}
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

const orDash = (value: string | null) => value ?? '—'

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
                        {/* 이름 옆에 직급. 직급이 없으면 이름만, 길면 다음 줄로 */}
                        <p className="flex max-w-full flex-wrap items-baseline justify-center gap-x-1.5 gap-y-1 text-center">
                            <span className="min-w-0 text-heading break-words text-text">{me.name}</span>
                            {me.position && <span className="min-w-0 text-body break-words text-text-secondary">{me.position}</span>}
                        </p>
                        <p className="text-caption text-text-secondary">{me.employeeNumber}</p>
                    </div>
                    <div className="min-w-0 flex-1">
                        <dl className="grid grid-cols-2 gap-x-8">
                            <InfoItem label="소속" value={tenancyName} />
                            <InfoItem label="권한" value={ROLE_LABEL[me.role]} />
                            <InfoItem label="가입일" value={me.createdAt} />
                            <InfoItem label="마지막 로그인" value={orDash(me.lastLoginAt)} />
                        </dl>
                        {/* ADMIN은 숨김(문의할 관리자가 본인). TODO: 서버 확정 전 가정, 백엔드 명세는 'Role: 전체' */}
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

// 조회 실패. 모양은 목록 조회 실패(CM-10)를 따름
function LoadFailed({ retrying, onRetry }: { retrying: boolean; onRetry: () => void }) {
    return (
        <div className="mt-6 flex flex-col items-center rounded-lg border border-divider py-16 text-center">
            <p className="text-heading text-danger">내 정보를 불러오지 못했습니다</p>
            <p className="mt-2 text-body text-text-secondary">잠시 후 다시 시도해 주세요.</p>
            <Button variant="secondary" pending={retrying} onClick={onRetry} className="mt-6">
                다시 시도
            </Button>
        </div>
    )
}
