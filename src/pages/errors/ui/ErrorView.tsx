// CM-01, CM-02, 500 화면 공통 모양. errors 슬라이스 안에서만 씀(index.ts로 공개하지 않음)
import { Link } from 'react-router'
import { Button } from '@/shared/ui'
import { useHomeLink } from '../model/useHomeLink'

type ErrorViewProps = {
    code: string
    title: string
    description: string
    // 있으면(500 화면) 홈 이동을 보조 모양으로 낮추고 오른쪽에 [다시 시도] 주 버튼(#120 C1, 모달처럼 보조 왼쪽, 주 동작 오른쪽)
    onRetry?: () => void
}

// 홈 이동은 화면을 옮기는 것이라 button이 아니라 Link. 모양만 공통 Button에 맞춤.
// 주 모양은 CM-01, CM-02가 쓰던 그대로(너비 140 고정). 보조 모양은 공통 Button secondary와 같은 테두리와 글자에, 긴 글자
// ('로그인 화면으로 이동')도 들어가게 최소 너비 140 + 좌우 여백
const HOME_PRIMARY = 'flex h-10 w-35 items-center justify-center rounded-md bg-primary text-body text-white'
const HOME_SECONDARY =
    'flex h-10 min-w-35 items-center justify-center rounded-md border border-border-input bg-white px-5 text-body-strong text-text'

export function ErrorView({ code, title, description, onRetry }: ErrorViewProps) {
    const home = useHomeLink()

    return (
        <section className="flex flex-col items-start px-8 pt-75">
            <p className="text-error-code">{code}</p>
            <h1 className="mt-4 text-heading">{title}</h1>
            <p className="mt-4.75 whitespace-pre-line text-body text-text-secondary">{description}</p>
            <div className="mt-7.5 flex gap-2">
                <Link to={home.to} className={onRetry ? HOME_SECONDARY : HOME_PRIMARY}>
                    {home.label}
                </Link>
                {onRetry && (
                    <Button onClick={onRetry} className="min-w-35">
                        다시 시도
                    </Button>
                )}
            </div>
        </section>
    )
}
