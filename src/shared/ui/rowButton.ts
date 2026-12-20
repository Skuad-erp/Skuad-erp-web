// 목록 줄 안 작은 버튼 모양. 상태 칸(ActiveStatus)과 줄 끝 [수정](TextAction)이 같이 씀(12/20)
// 테두리를 늘 둬 누를 수 있는 칸인 게 보이게. 색과 둥글기는 [초기화] 같은 흰 버튼과 같은 border-input, rounded-md(12/21)
// 선은 0.5px. 표 안에 줄마다 두 개씩 있어 1px이면 무거워 보임. 0.5px 테두리는 브라우저가 1px로 올려 그려서 안쪽 그림자(inset-ring)로 그림
export const ROW_BUTTON = [
    'inline-flex h-7 cursor-pointer items-center whitespace-nowrap rounded-md bg-white px-2.5 inset-ring-[0.5px] inset-ring-border-input',
    'hover:bg-surface-subtle hover:inset-ring-text-secondary',
].join(' ')
