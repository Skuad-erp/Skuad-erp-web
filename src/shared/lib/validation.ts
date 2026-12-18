// 폼 검증 스키마. 화면 검증은 빨리 알려 주려는 것이고 최종 판단은 서버
import { z } from 'zod'

// 서버 정수 칸(Java Integer) 상한. 넘으면 어느 칸인지 없는 400이 와서 화면에서 먼저 막음
export const INT_MAX = 2_147_483_647

// 서버 비밀번호 한도는 UTF-8 바이트 기준(한글은 1자 3바이트)
const utf8Bytes = (v: string) => new TextEncoder().encode(v).length

// 로그인은 필수, 64자, 72바이트만 봄(새 비밀번호 규칙은 안 봄)
export const loginSchema = z.object({
    employeeNumber: z.string().trim().min(1, '사번을 입력해 주세요'), // 공백을 지운 뒤 검사하고 보냄
    password: z
        .string()
        .min(1, '비밀번호를 입력해 주세요') // 공백도 비밀번호 글자라 그대로 둠
        .max(64, '64자 이하로 입력해 주세요')
        .refine((v) => utf8Bytes(v) <= 72, '비밀번호는 UTF-8 기준 72바이트 이하여야 합니다.'),
})

export type LoginForm = z.infer<typeof loginSchema>

// AU-02 비밀번호 변경

// 조건 상자 세 칸. 72바이트를 넘으면 길이 조건도 충족으로 보지 않음
export const passwordRules = (v: string) => ({
    length: v.length >= 8 && v.length <= 64 && utf8Bytes(v) <= 72,
    letter: /[A-Za-z]/.test(v),
    digit: /[0-9]/.test(v),
})

// 조건 상자가 대신 알려 주는 오류. 칸 아래 문구 없이 빨간 테두리만
export const PASSWORD_RULES_ERROR = 'PASSWORD_RULES'

const BYTES_MESSAGE = '비밀번호는 UTF-8 기준 72바이트 이하여야 합니다.'

// 새 비밀번호 칸 규칙(AU-02, US-02 공용). 72바이트는 칸 아래 문구, 나머지는 조건 상자로 알림
export const newPasswordSchema = (emptyMessage: string) =>
    z
        .string()
        .min(1, emptyMessage)
        .refine((v) => utf8Bytes(v) <= 72, BYTES_MESSAGE)
        .refine((v) => Object.values(passwordRules(v)).every(Boolean), PASSWORD_RULES_ERROR)

// 칸 이름은 API 필드 이름과 같게 둠(서버 details 키를 그대로 setError)
// 객체 refine은 칸 검사가 실패해도 돌아서 틀린 칸을 한 번에 보여 줌
export const changePasswordSchema = z
    .object({
        currentPassword: z
            .string()
            .min(1, '현재 비밀번호를 입력해 주세요')
            .refine((v) => utf8Bytes(v) <= 72, BYTES_MESSAGE),
        newPassword: newPasswordSchema('새 비밀번호를 입력해 주세요'),
        newPasswordConfirm: z.string().min(1, '새 비밀번호를 한 번 더 입력해 주세요'),
    })
    // 둘 다 입력했을 때만 비교(빈칸이면 위 문구가 먼저)
    .refine((f) => !f.newPasswordConfirm || f.newPassword === f.newPasswordConfirm, {
        path: ['newPasswordConfirm'],
        message: '비밀번호가 일치하지 않습니다',
    })
    .refine((f) => !f.currentPassword || !f.newPassword || f.newPassword !== f.currentPassword, {
        path: ['newPassword'],
        message: '현재 비밀번호와 다른 비밀번호를 입력해 주세요',
    })

export type ChangePasswordForm = z.infer<typeof changePasswordSchema>
