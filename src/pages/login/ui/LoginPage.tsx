// AU-01 로그인
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Navigate, useLocation, type Location } from 'react-router'
import { ApiError, useLogin } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { HOME_BY_ROLE, loginSchema, type LoginForm } from '@/shared/lib'
import { Button, TextField, useToast } from '@/shared/ui'

// 서버 message가 비었을 때만 쓰는 문구
const SUSPENDED_FALLBACK = '비활성 계정입니다. 관리자에게 문의해 주세요.'
const EXPIRED_FALLBACK = '로그인이 만료되었습니다. 다시 로그인해 주세요.'

export function LoginPage() {
    const user = useAuthStore((s) => s.user)
    const sessionEnd = useAuthStore((s) => s.sessionEnd) // 다른 화면에서 세션이 끝나 왔으면 그 이유
    const [tried, setTried] = useState(false) // 누른 뒤로는 이번 시도의 결과만 보여 줌
    const location = useLocation() // 훅이라 아래 if (user) return보다 위에
    const login = useLogin()
    const showToast = useToast()
    const { register, handleSubmit, setError, formState: { errors } } = useForm<LoginForm>({
        resolver: zodResolver(loginSchema),
        defaultValues: { employeeNumber: '', password: '' },
    })

    // 로그인 성공과 이미 로그인한 채로 들어온 경우를 같은 규칙으로
    if (user) {
        // RequireAuth가 담아 보낸 원래 주소. state 타입이 any라 타입을 붙임
        const from = (location.state as { from?: Location } | null)?.from
        // PENDING은 원래 주소와 상관없이 강제 변경 화면
        const to = user.status === 'PENDING' ? '/password/change' : (from ?? HOME_BY_ROLE[user.role])
        return <Navigate to={to} replace />
    }

    const onSubmit = handleSubmit((values) => {
        login.mutate(values, {
            onError: (error) => {
                if (!(error instanceof ApiError)) return // 코드 버그, 콘솔에만
                // 403 정지는 아래 notice가 그림
                if (error.code === 'AUTH_ACCOUNT_SUSPENDED') return
                if (error.code === 'AUTH_LOGIN_FAILED') {
                    // 어느 쪽이 틀렸는지 알리지 않음: 비밀번호 칸 아래 한 줄만
                    setError('password', { message: error.message })
                    return
                }
                if (error.code === 'VALIDATION_ERROR') {
                    // details 키가 칸 이름과 같아 그대로 붙임
                    const details = error.details as Partial<Record<keyof LoginForm, string>> | undefined
                    if (details?.employeeNumber) setError('employeeNumber', { message: details.employeeNumber })
                    if (details?.password) setError('password', { message: details.password })
                    if (details?.employeeNumber || details?.password) return
                    // 붙일 칸이 없으면 아래 토스트로
                }
                // 5xx, 응답 없음, 예상 밖 응답은 토스트. 상태 코드로 거르지 않음(예상 밖 4xx에도 반응이 있어야 해서)
                showToast({ message: error.message })
            },
        })
    })

    // 버튼 아래 한 줄: 이번 시도가 정지 403이면 그 문구, 누르기 전이면 세션이 끝난 이유
    let notice: string | null = null
    if (login.error instanceof ApiError && login.error.code === 'AUTH_ACCOUNT_SUSPENDED') {
        notice = login.error.message || SUSPENDED_FALLBACK
    } else if (!tried && sessionEnd?.reason === 'suspended') {
        notice = sessionEnd.message || SUSPENDED_FALLBACK
    } else if (!tried && sessionEnd?.reason === 'expired') {
        notice = sessionEnd.message || EXPIRED_FALLBACK
    }

    return (
        <main className="flex min-h-screen items-center justify-center bg-white">
            <div className="w-90">
                <p className="text-logo text-primary">SKUad</p>
                <h1 className="mt-3 text-title text-text">로그인</h1>

                <form onSubmit={(e) => { login.reset(); setTried(true); void onSubmit(e) }} className="mt-8 flex flex-col gap-4">
                    <TextField
                        label="사번"
                        placeholder="예: HQ001"
                        autoComplete="username"
                        error={errors.employeeNumber?.message}
                        {...register('employeeNumber')}
                    />
                    <TextField
                        label="비밀번호"
                        type="password"
                        placeholder="비밀번호"
                        autoComplete="current-password"
                        error={errors.password?.message}
                        {...register('password')}
                    />
                    <Button type="submit" pending={login.isPending} className="mt-3 w-full">
                        로그인
                    </Button>
                </form>

                {/* 계정, 세션 안내라 칸 테두리는 그대로 둠 */}
                {notice && <p role="alert" className="mt-2 text-caption text-danger">{notice}</p>}

                <hr className="mt-7 border-divider" />
                <p className="mt-4 text-caption text-text-secondary">비밀번호를 잊었다면 관리자에게 초기화를 요청하세요.</p>
            </div>
        </main>
    )
}
