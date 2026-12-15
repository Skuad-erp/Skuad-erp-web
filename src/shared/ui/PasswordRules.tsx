// AU-02 조건 상자 — 입력하는 동안 4가지를 바로 판정(Figma 18:369 pw-rules · 204:4 입력 오류)
// US-02 직접 입력도 같은 규칙이라 shared로 옮김(12/15). US-02는 확인 칸이 없어 앞 세 칸만(confirm 없음)
import { IconCheck } from '@tabler/icons-react'
import { passwordRules } from '@/shared/lib'

type Props = {
    id: string // 새 비밀번호 칸의 aria-describedby가 가리킴
    password: string
    confirm?: string // 비밀번호 확인 칸 값. 없으면(US-02) '비밀번호 확인 일치' 칸을 그리지 않음
    submitted: boolean // [변경]을 한 번 눌렀으면 값이 있는데 안 맞는 조건을 danger로(화면 명세 '검사는 [변경]을 누를 때 한 번 더')
}

export function PasswordRules({ id, password, confirm, submitted }: Props) {
    const rules = passwordRules(password)
    // filled: 판정할 칸에 값이 있는지 — 빈칸은 칸 아래 한 줄로만 알리고 조건 상자는 빈 동그라미 그대로(화면 명세 AU-02
    // '빈칸은 칸 아래 한 줄' · '확인 칸이 비어 있으면 빈 동그라미'). danger는 값이 있는데 안 맞을 때만
    const items = [
        { label: '8~64자', met: rules.length, filled: password !== '' },
        { label: '영문 포함', met: rules.letter, filled: password !== '' },
        { label: '숫자 포함', met: rules.digit, filled: password !== '' },
        ...(confirm === undefined ? [] : [{ label: '비밀번호 확인 일치', met: confirm !== '' && confirm === password, filled: confirm !== '' }]),
    ]

    return (
        // aria-label 없음 — aria-describedby는 가리킨 요소의 '이름'을 읽는데, aria-label이 있으면 그게 이름이 되어
        // 조건 · 충족 여부 대신 "비밀번호 조건"만 읽힘(PR #11 리뷰 2차). 이름이 없으면 안의 글자(조건 + 충족 · 미충족)를 읽음
        <ul id={id} className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-md border border-dashed border-divider bg-surface-subtle p-4">
            {items.map(({ label, met, filled }) => {
                const failed = submitted && filled && !met
                return (
                    <li key={label} className={`flex h-5 items-center gap-2 text-caption ${met ? 'text-text' : failed ? 'text-danger' : 'text-text-secondary'}`}>
                        {met ? (
                            <span className="flex size-4 items-center justify-center rounded-full bg-primary text-white">
                                <IconCheck size={10} stroke={3} aria-hidden />
                            </span>
                        ) : (
                            <span className={`size-4 rounded-full border-[1.5px] ${failed ? 'border-danger' : 'border-border-input'}`} />
                        )}
                        {label}
                        {/* 화면 읽기 프로그램용 — 동그라미 모양만으로는 충족 여부를 모름 */}
                        <span className="sr-only">{met ? '충족' : '미충족'}</span>
                    </li>
                )
            })}
        </ul>
    )
}
