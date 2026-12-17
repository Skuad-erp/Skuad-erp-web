// 폼 검증 스키마 — 설계 7장. 화면 검증은 빨리 알려 주기 위한 것이고 최종 판단은 서버
import { z } from 'zod'

// 서버 정수 칸(Java Integer)의 상한. 넘으면 서버가 어느 칸인지 없는 400(REQUEST_INVALID_FORMAT)을 주므로 화면이 먼저 칸에서 막음.
// 부품 단가와 기본 안전재고(IM-02), 발주 요청 수량(SO-05), 구매 주문 수량(PO-02)이 씀(#118)
export const INT_MAX = 2_147_483_647

// 백엔드 비밀번호 한도가 글자 수가 아니라 UTF-8 바이트 — 한글은 1자 3바이트
const utf8Bytes = (v: string) => new TextEncoder().encode(v).length

// AU-01 로그인 — 필수 · 64자 · 72바이트만(새 비밀번호 규칙은 안 봄)
// 칸 이름 = API 필드 이름 → 서버 details 키를 그대로 setError
export const loginSchema = z.object({
    employeeNumber: z.string().trim().min(1, '사번을 입력해 주세요'), // 공백을 지운 뒤 검사 · 전송
    password: z
        .string()
        .min(1, '비밀번호를 입력해 주세요') // 원문 유지 — 공백도 비밀번호 글자
        .max(64, '64자 이하로 입력해 주세요')
        .refine((v) => utf8Bytes(v) <= 72, '비밀번호는 UTF-8 기준 72바이트 이하여야 합니다.'),
})

export type LoginForm = z.infer<typeof loginSchema>

// ── AU-02 비밀번호 변경(US-02 직접 입력도 같은 규칙) ──

// 조건 상자의 앞 세 칸(백엔드 비밀번호 정책). 72바이트를 넘으면 '8~64자'를 충족으로 보지 않음(화면 명세 AU-02)
export const passwordRules = (v: string) => ({
    length: v.length >= 8 && v.length <= 64 && utf8Bytes(v) <= 72,
    letter: /[A-Za-z]/.test(v),
    digit: /[0-9]/.test(v),
})

// 조건 상자가 대신 알려 주는 오류 — 칸 아래 문구 없이 빨간 테두리만(화면이 이 값을 보고 문구를 숨김)
export const PASSWORD_RULES_ERROR = 'PASSWORD_RULES'

const BYTES_MESSAGE = '비밀번호는 UTF-8 기준 72바이트 이하여야 합니다.'

// 새 비밀번호 칸 하나의 규칙: AU-02 새 비밀번호와 US-02 직접 입력(화면 명세 '직접 입력은 AU-02와 같은 규칙'). 빈칸 문구만 화면마다 다름.
// 72바이트는 칸 아래 문구, 8~64자와 영문, 숫자는 조건 상자(PASSWORD_RULES_ERROR). pages끼리 import할 수 없어 여기에 둠
export const newPasswordSchema = (emptyMessage: string) =>
    z
        .string()
        .min(1, emptyMessage)
        .refine((v) => utf8Bytes(v) <= 72, BYTES_MESSAGE)
        .refine((v) => Object.values(passwordRules(v)).every(Boolean), PASSWORD_RULES_ERROR)

// 칸 이름 = API 요청 필드 이름 → 서버 details 키를 그대로 setError.
// 객체 refine은 칸 검사가 실패해도 돌아(Zod 4.6 확인) 틀린 칸을 한 번에 다 보여 줌. 한 칸에 오류가 여럿이면 앞의 것 하나만(RHF 기본)
export const changePasswordSchema = z
    .object({
        currentPassword: z
            .string()
            .min(1, '현재 비밀번호를 입력해 주세요')
            .refine((v) => utf8Bytes(v) <= 72, BYTES_MESSAGE),
        newPassword: newPasswordSchema('새 비밀번호를 입력해 주세요'),
        newPasswordConfirm: z.string().min(1, '새 비밀번호를 한 번 더 입력해 주세요'),
    })
    // 둘 다 입력했을 때만 — 빈칸이면 위의 '입력해 주세요'가 먼저
    .refine((f) => !f.newPasswordConfirm || f.newPassword === f.newPasswordConfirm, {
        path: ['newPasswordConfirm'],
        message: '비밀번호가 일치하지 않습니다',
    })
    .refine((f) => !f.currentPassword || !f.newPassword || f.newPassword !== f.currentPassword, {
        path: ['newPassword'],
        message: '현재 비밀번호와 다른 비밀번호를 입력해 주세요',
    })

export type ChangePasswordForm = z.infer<typeof changePasswordSchema>
