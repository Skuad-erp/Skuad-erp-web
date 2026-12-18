// 오류 화면(403, 404, 500) 공통 모양. errors 슬라이스 안에서만 씀
import { Link } from 'react-router'
import { Button } from '@/shared/ui'
import { useHomeLink } from '../model/useHomeLink'

type ErrorViewProps = {
    code: string
    title: string
    description: string
    // 있으면 홈 이동을 보조 모양으로 낮추고 오른쪽에 [다시 시도]
    onRetry?: () => void
}

// 홈 이동은 화면을 옮기는 것이라 Link로 두고 모양만 Button에 맞춤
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
