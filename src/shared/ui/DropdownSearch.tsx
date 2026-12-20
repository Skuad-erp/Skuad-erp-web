// 펼침 상자 맨 위 검색칸. 지점 Select와 창고 MultiSelect가 같이 씀(12/20)
import type { InputHTMLAttributes, Ref } from 'react'
import { IconSearch } from '@tabler/icons-react'

type DropdownSearchProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> & {
    ref?: Ref<HTMLInputElement>
}

export function DropdownSearch({ ref, ...inputProps }: DropdownSearchProps) {
    return (
        <div className="flex h-8 items-center gap-2 rounded-md border border-border-input px-2.5 focus-within:border-primary">
            <IconSearch size={16} aria-hidden className="shrink-0 text-border-input" />
            <input
                ref={ref}
                type="text"
                autoComplete="off"
                {...inputProps}
                // w-0: 검색칸 기본 너비가 상자를 넓히지 않게(상자 너비는 후보 글자 폭)
                className="w-0 min-w-0 flex-1 bg-transparent text-body text-text outline-none placeholder:text-text-hint"
            />
        </div>
    )
}
