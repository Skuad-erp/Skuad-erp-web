// 목 서버의 메모리 데이터 — 새로고침하면 처음 값으로 돌아간다(서버 DB가 아님)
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
