// 비밀번호 조건 상자. 입력하는 동안 바로 판정(AU-02, US-02 공용)
import { IconCheck } from '@tabler/icons-react'
import { passwordRules } from '@/shared/lib'

type Props = {
    id: string // 새 비밀번호 칸의 aria-describedby가 가리킴
    password: string
    confirm?: string // 확인 칸 값. 없으면 '비밀번호 확인 일치' 줄을 안 그림
    submitted: boolean // 한 번 제출했으면 값이 있는데 안 맞는 조건을 빨갛게
}

export function PasswordRules({ id, password, confirm, submitted }: Props) {
    const rules = passwordRules(password)
    // 빈칸은 칸 아래 문구로만 알리고 여기선 빈 동그라미 그대로. 빨간색은 값이 있는데 안 맞을 때만
    const items = [
        { label: '8~64자', met: rules.length, filled: password !== '' },
        { label: '영문 포함', met: rules.letter, filled: password !== '' },
        { label: '숫자 포함', met: rules.digit, filled: password !== '' },
        ...(confirm === undefined ? [] : [{ label: '비밀번호 확인 일치', met: confirm !== '' && confirm === password, filled: confirm !== '' }]),
    ]

    return (
        // aria-label 없음: 있으면 aria-describedby가 조건 글자 대신 그 이름만 읽음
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
                        {/* 화면 읽기 프로그램용(동그라미 모양만으로는 충족 여부를 모름) */}
                        <span className="sr-only">{met ? '충족' : '미충족'}</span>
                    </li>
                )
            })}
        </ul>
    )
}
