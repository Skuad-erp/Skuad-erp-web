// AU-02 비밀번호 변경 — 강제(/password/change, PENDING · 사이드바 없음) · 자율(/me/password, MY-01에서 진입)
// Figma 18:369 강제 · 18:391 자율 · 204:4 입력 오류
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate } from 'react-router'
import { IconLock } from '@tabler/icons-react'
import { useLogoutAction } from '@/features/logout'
import { ApiError, useChangePassword, useIsChangingPassword, useIsLoggingOut } from '@/shared/api'
import { changePasswordSchema, PASSWORD_RULES_ERROR, type ChangePasswordForm } from '@/shared/lib'
import { Button, TextField, useToast } from '@/shared/ui'
import { PasswordRules } from './PasswordRules'

type Mode = 'forced' | 'self'

// 서버 details를 붙이는 순서 = 화면 칸 순서(첫 칸으로 커서)
const FIELDS = ['currentPassword', 'newPassword', 'newPasswordConfirm'] as const

export function PasswordChangePage({ mode }: { mode: Mode }) {
    const navigate = useNavigate()
    const changePassword = useChangePassword()
    const showToast = useToast()
    const rulesId = useId() // 조건 상자 — 새 비밀번호 칸의 설명으로 연결(화면 읽기 프로그램이 위반 이유를 읽게, PR #11 리뷰)
    const {
        register,
        control,
        handleSubmit,
        setError,
        setFocus,
        formState: { errors, isSubmitted },
    } = useForm<ChangePasswordForm>({
        resolver: zodResolver(changePasswordSchema),
        defaultValues: { currentPassword: '', newPassword: '', newPasswordConfirm: '' },
    })
    // 조건 상자가 입력하는 동안 바로 판정하려고 두 칸만 구독
    const [newPassword, newPasswordConfirm] = useWatch({ control, name: ['newPassword', 'newPasswordConfirm'] })

    // 서버 오류 칸으로 커서는 잠금(inert)이 풀린 뒤에 옮김 — onError는 React가 다시 그리기 전, 화면이 아직 잠긴 때 불려서
    // 거기서 focus하면 무시됨(PR #11 리뷰 3차). 옮길 칸만 적어 두고, 변경 요청이 끝나 잠금이 풀린 렌더의 effect에서 옮김
    // (effect는 DOM 반영 뒤에 돌아 inert가 이미 빠져 있음). 잠금과 같은 신호(useIsChangingPassword)를 봄
    const changingPassword = useIsChangingPassword()
    const focusAfterUnlock = useRef<(typeof FIELDS)[number] | null>(null)
    useEffect(() => {
        if (changingPassword || !focusAfterUnlock.current) return
        setFocus(focusAfterUnlock.current)
        focusAfterUnlock.current = null
    }, [changingPassword, setFocus])

    // 틀린 칸이 있으면 요청 없이 첫 번째 틀린 칸으로 커서(RHF 기본 shouldFocusError)
    const submit = (values: ChangePasswordForm) => {
        changePassword.mutate(values, {
            onSuccess: () => {
                // 강제 모드는 user가 ACTIVE가 되면 가드가 권한별 첫 화면으로 보냄(이 화면은 그때 사라짐)
                // 자율 모드는 MY-01로 — 뒤로 가기로 이 폼에 돌아오지 않게 replace
                if (mode === 'self') navigate('/me', { replace: true })
            },
            onError: (error) => {
                if (!(error instanceof ApiError)) return // 코드 버그 — 콘솔에만
                // 처리 중 정지(AU-04 403) — http 인터셉터가 인증 정보를 지워 로그인 화면이 서버 문구를 보여 줌. 여기선 아무것도 안 함
                if (error.code === 'AUTH_ACCOUNT_SUSPENDED') return
                if (error.code === 'AUTH_CURRENT_PASSWORD_MISMATCH') {
                    setError('currentPassword', { message: error.message })
                    focusAfterUnlock.current = 'currentPassword'
                    return
                }
                if (error.code === 'AUTH_PASSWORD_SAME_AS_CURRENT') {
                    setError('newPassword', { message: error.message })
                    focusAfterUnlock.current = 'newPassword'
                    return
                }
                if (error.code === 'VALIDATION_ERROR') {
                    // 서버 details = { 요청 필드 이름: 메시지 } — 칸 이름이 같아서 그대로 붙임
                    const details = (error.details ?? {}) as Partial<Record<(typeof FIELDS)[number], string>>
                    const fields = FIELDS.filter((field) => details[field])
                    fields.forEach((field) => setError(field, { message: details[field] }))
                    // details가 없으면 error.message를 새 비밀번호 칸 아래(화면 명세 AU-02)
                    if (fields.length === 0) setError('newPassword', { message: error.message })
                    focusAfterUnlock.current = fields[0] ?? 'newPassword' // 첫 칸으로 커서
                    return
                }
                // 5xx · 응답 없음 · 예상 밖 응답 — 로그인과 같은 기준으로 서버 문구 토스트, 다시 시도는 [변경](입력값이 남아 있음)
                showToast({ message: error.message })
            },
        })
    }

    // 8~64자 · 영문 · 숫자는 칸 아래 문구 대신 조건 상자가 알려 줌 — 칸은 빨간 테두리만
    const newPasswordError = errors.newPassword?.message
    const rulesFailed = newPasswordError === PASSWORD_RULES_ERROR

    const card = (
        <div className="mt-6 w-120 rounded-lg border border-divider bg-white px-10 py-8">
            {/* handleSubmit은 제출 때 부름 — 렌더 중에 부르면 submit이 쓰는 ref(focusAfterUnlock)를 렌더에서 읽는 것으로 봄(react-hooks/refs) */}
            <form onSubmit={(event) => void handleSubmit(submit)(event)} className="flex flex-col gap-5">
                <TextField
                    label="현재 비밀번호"
                    type="password"
                    icon={IconLock}
                    autoComplete="current-password"
                    error={errors.currentPassword?.message}
                    {...register('currentPassword')}
                />
                <TextField
                    label="새 비밀번호"
                    type="password"
                    icon={IconLock}
                    autoComplete="new-password"
                    error={rulesFailed ? undefined : newPasswordError}
                    invalid={rulesFailed}
                    aria-describedby={rulesId}
                    {...register('newPassword')}
                />
                <TextField
                    label="새 비밀번호 확인"
                    type="password"
                    icon={IconLock}
                    placeholder="새 비밀번호를 한 번 더 입력"
                    autoComplete="new-password"
                    error={errors.newPasswordConfirm?.message}
                    {...register('newPasswordConfirm')}
                />
                <PasswordRules id={rulesId} newPassword={newPassword} newPasswordConfirm={newPasswordConfirm} submitted={isSubmitted} />
                {/* 버튼은 비활성으로 두지 않음 — 누르면 검사해 틀린 곳을 알려 줌(화면 명세 AU-02) */}
                <Button type="submit" pending={changePassword.isPending} className="mt-1 w-full">
                    변경
                </Button>
            </form>
            {mode === 'forced' ? (
                <ForcedLogoutLink />
            ) : (
                <Link to="/me" className="mt-4 block text-center text-caption-strong text-text-secondary">
                    취소
                </Link>
            )}
        </div>
    )

    if (mode === 'forced') {
        return <ForcedLayout>{card}</ForcedLayout>
    }
    // 자율 모드 — 사이드바 안 본문 가운데(AppLayout의 main 안)
    return (
        <div className="flex min-h-screen flex-col items-center justify-center py-8">
            <h1 className="text-title text-text">비밀번호 변경</h1>
            {/* 변경 성공 시 서버가 모든 세션을 지움 — 같은 브라우저의 다른 탭은 함께 쓰는 새 Refresh 쿠키로 재발급해 그대로 */}
            <p className="mt-2 text-body text-text-secondary">바꾸면 다른 기기에서는 다시 로그인해야 해요.</p>
            {card}
        </div>
    )
}

// 강제 모드 — 사이드바 없는 화면 가운데. 로그아웃 · 비밀번호 변경 요청 중에는 화면 전체를 잠금(AU-03, AppLayout과 같은 inert).
// 변경 중에 로그아웃 링크가 눌리면 서버는 비밀번호를 바꿨는데 화면은 응답을 버림(PR #11 리뷰 2차)
function ForcedLayout({ children }: { children: ReactNode }) {
    const loggingOut = useIsLoggingOut()
    const changingPassword = useIsChangingPassword()
    return (
        <main inert={loggingOut || changingPassword} className="flex min-h-screen flex-col items-center justify-center bg-white py-8">
            <p className="text-logo text-primary">SKUad</p>
            <h1 className="mt-3 text-title text-text">비밀번호 변경</h1>
            <p className="mt-2 text-body text-text-secondary">
                <strong className="text-body-strong text-text">비밀번호 변경이 필요합니다.</strong> 새 비밀번호로 바꾼 뒤에 다른 화면을 쓸 수 있어요.
            </p>
            {children}
        </main>
    )
}

// 강제 모드에는 취소가 없고 다른 화면으로 못 감 — 나가는 길은 로그아웃뿐
function ForcedLogoutLink() {
    const requestLogout = useLogoutAction()
    return (
        <button type="button" onClick={requestLogout} className="mt-4 block w-full cursor-pointer text-center text-caption-strong text-text-secondary">
            로그아웃
        </button>
    )
}
