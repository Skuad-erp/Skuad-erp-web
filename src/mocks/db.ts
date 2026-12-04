// 목 서버 데이터(서버 DB가 아님) — 사용자는 메모리(새로고침하면 처음 값), 세션만 localStorage(아래 이유)
import type { AuthUser } from '@/shared/auth'
import { HQ, type Role } from '@/shared/lib'

// 서버에만 있는 값(비밀번호 · 정지 상태)을 더한 목 사용자
export type MockUser = Omit<AuthUser, 'status'> & {
    status: 'ACTIVE' | 'PENDING' | 'SUSPENDED'
    password: string
}

// 목 전용 비밀번호 — 팀의 실제 시드 비밀번호(SEED_USER_PASSWORD)는 레포에 넣지 않는다
const MOCK_PASSWORD = 'skuad1234'

function makeUser(
    employeeNumber: string,
    name: string,
    role: Role,
    tenancyCode: string,
    status: MockUser['status'] = 'ACTIVE',
): MockUser {
    return {
        employeeNumber,
        name,
        role,
        tenancyType: (HQ as readonly Role[]).includes(role) ? 'HQ' : 'BRANCH', // 명세: 역할에서 계산
        tenancyCode,
        status,
        passwordChangeRequired: status === 'PENDING', // 시드는 false, 등록 · 초기화 직후(PENDING)는 true
        password: MOCK_PASSWORD,
    }
}

export const db = {
    users: [
        // 팀 공통 시드 sample data/master/users.csv 8명(모두 ACTIVE).
        // 소속 코드는 users.csv의 tenancy_name을 warehouses.csv의 코드로 바꾼 값(본사는 HQ)
        makeUser('ADMIN', '관리자', 'ADMIN', 'HQ'),
        makeUser('HQ001', '김영희', 'HQ_MANAGER', 'HQ'),
        makeUser('HQ002', '박철수', 'HQ_STAFF', 'HQ'),
        makeUser('BR001', '이상철', 'BRANCH_MANAGER', 'WH-BR-001'),
        makeUser('BR002', '정민수', 'BRANCH_STAFF', 'WH-BR-001'),
        makeUser('BR003', '한미영', 'BRANCH_STAFF', 'WH-BR-001'),
        makeUser('BR004', '최준호', 'BRANCH_MANAGER', 'WH-BR-038'),
        makeUser('BR005', '윤서연', 'BRANCH_STAFF', 'WH-BR-053'),
        // 목 전용 — 시드는 모두 ACTIVE라 강제 변경(AU-02) · 정지 안내(AU-01) 화면을 시험할 계정
        makeUser('BR006', '김현장', 'BRANCH_STAFF', 'WH-BR-001', 'PENDING'), // US-04 명세 예시의 등록 직후 사용자
        makeUser('BR007', '정지계정', 'BRANCH_STAFF', 'WH-BR-001', 'SUSPENDED'),
    ],
}

// ── 로그인 세션(AU-01 · 02 · 03) — 실제 서버처럼 세션(sid) 하나에 Refresh 토큰 하나 ──
type MockSession = { employeeNumber: string; refreshToken: string; expiresAt: number }

// 사용자 목록과 달리 localStorage에 둔다 — MSW 핸들러는 페이지 안에서 돌아 새로고침하면 메모리가 비는데,
// 그러면 앱 시작 재발급이 늘 401이라 '새로고침해도 로그인 유지'를 시험할 수 없음. 개발 전용
const SESSIONS_KEY = 'skuad.mock.sessions'

function readSessions(): Record<string, MockSession> {
    try {
        return JSON.parse(localStorage.getItem(SESSIONS_KEY) ?? '{}')
    } catch {
        return {} // 개발자 도구에서 손으로 고쳐 깨졌으면 세션 없음으로
    }
}

function writeSessions(all: Record<string, MockSession>) {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(all))
}

// Access 토큰 → sid. 메모리에만 — 새로고침하면 화면도 Access를 잃고(메모리 보관) 재발급으로 새로 받음
const accessToSid = new Map<string, string>()

export const sessions = {
    // 로그인(새 sid) · 재발급(같은 sid에 새 Refresh — 이전 Refresh는 덮여서 무효)
    save(sid: string, session: MockSession) {
        writeSessions({ ...readSessions(), [sid]: session })
    },
    // 재발급: 지금 쓰는 Refresh가 아니면(교체됨 · 로그아웃) null
    findByRefresh(refreshToken: string) {
        const found = Object.entries(readSessions()).find(([, s]) => s.refreshToken === refreshToken)
        return found ? { sid: found[0], ...found[1] } : null
    },
    remove(sid: string) {
        const all = readSessions()
        delete all[sid]
        writeSessions(all)
    },
    bindAccess(accessToken: string, sid: string) {
        accessToSid.set(accessToken, sid)
    },
    // 보호 API: 세션이 남아 있는 Access면 sid, 아니면 null(→ 401). 로그아웃하면 그 세션의 Access도 함께 무효
    sidOfAccess(accessToken: string) {
        const sid = accessToSid.get(accessToken)
        return sid && readSessions()[sid] ? sid : null
    },
}
