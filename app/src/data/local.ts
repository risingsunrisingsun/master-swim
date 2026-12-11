/**
 * 데모 모드 저장소. Supabase 설정이 비어 있을 때 뜬다(ADR-0010).
 *
 * 서버 없이 화면과 흐름을 검토하기 위한 것이다. **보안이 없다** — 비밀번호가 평문으로
 * 이 기기의 localStorage 에 있다. 실제 회원 데이터를 넣지 않는다.
 * 권한 규칙(운영자만 명단·출석을 다룬다)은 SupabaseBackend 의 RLS 와 같게 흉내 낸다.
 */
import { addMonths, isoOf, monthOf, todayIso } from '../core/dates'
import { generateCode, INVITE_DAYS, isCodeShape, normalizeCode } from '../core/invite'
import type { Bracket, SetOverride, SetPlan } from '../core/sets'
import { sameEvent } from '../core/time'
import { rosterMatch } from '../core/naver'
import { competitionProblem, entryProblem } from '../core/competitions'
import type {
  Competition,
  CompetitionEntry,
  CompetitionEvent,
  CompetitionInput,
  Goal,
  JoinRequest,
  Meeting,
  MeetingInput,
  Member,
  RecordInput,
  Rsvp,
  SwimEvent,
  SwimRecord,
} from '../core/types'
import {
  type Backend,
  type IssuedInvite,
  type MeetingEntry,
  type MemberProfile,
  type NaverResult,
  type NewMemberInput,
  type PasswordEntry,
  type PasswordResult,
  UserFacingError,
} from './backend'
import { PASSWORD_MIN } from '../core/invite'

/** localStorage 와 같은 모양. 테스트는 Map 으로 대신한다. */
export interface KeyValue {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** v2 — 대회 신청 · 영법별 기록이 들어간 데모 데이터로 다시 심는다(데모라서 버려도 된다). */
const KEY = 'nineteen-demo-v2'
const SESSION_KEY = 'nineteen-demo-session'

interface StoredMember extends Omit<Member, 'naverLinked'> {
  password: string | null
  /** 운영자가 정해 준 비밀번호를 아직 쓰는 중. */
  tempPassword?: boolean
  /** 네이버 연결. 데모에서는 `naver-실명` 이다. */
  naverId?: string | null
}

interface StoredJoinRequest extends JoinRequest {
  naverId: string
  status: 'pending' | 'rejected'
}

interface Invite {
  code: string
  memberId: string
  expiresOn: string
  usedAt: string | null
}

interface State {
  members: StoredMember[]
  meetings: Meeting[]
  /** `${meetingId}|${memberId}` — 참석만 담는다. */
  present: string[]
  invites: Invite[]
  /** 아래 셋은 기록 · 세트가 들어오며 생겼다. 그 전에 심은 데모 데이터에는 없다. */
  records?: SwimRecord[]
  goals?: (Goal & { memberId: string })[]
  overrides?: SetOverride[]
  /** 참석 여부 답. 이것도 나중에 생겼다. */
  rsvps?: Rsvp[]
  /** 네이버 가입 신청. */
  joinRequests?: StoredJoinRequest[]
  /** 대회 참가 신청. 이것도 나중에 생겼다. */
  competitions?: Competition[]
  entries?: CompetitionEntry[]
}

export const DEMO_ADMIN = { name: '운영자', password: 'demo1234' }
export const DEMO_MEMBER = { name: '홍길동', password: 'demo1234' }
/** '회원 08' 의 초대코드. 헷갈리는 글자(O·I·1·0)가 없는 알파벳 안에서 골랐다. */
export const DEMO_INVITE = 'TEAM2345'

export class LocalBackend implements Backend {
  readonly demo = true

  constructor(
    private readonly store: KeyValue,
    private readonly today: () => string = () => todayIso(),
    private readonly random: () => number = Math.random,
  ) {}

  async me(): Promise<Member | null> {
    const id = this.store.getItem(SESSION_KEY)
    const member = this.load().members.find((m) => m.id === id)
    return member && member.status === 'active' ? strip(member) : null
  }

  async signIn(displayName: string, password: string): Promise<Member> {
    const member = this.load().members.find((m) => m.displayName === displayName.trim())
    if (!member || member.password === null || member.password !== password) {
      throw new UserFacingError('이름 또는 비밀번호가 맞지 않습니다.')
    }
    if (member.status !== 'active') throw new UserFacingError('사용이 중지된 계정입니다. 운영자에게 문의하세요.')
    this.store.setItem(SESSION_KEY, member.id)
    return strip(member)
  }

  async redeemInvite(code: string, password: string): Promise<Member> {
    const state = this.load()
    const normalized = normalizeCode(code)
    const invite = state.invites.find((i) => i.code === normalized)
    if (!isCodeShape(normalized) || !invite || invite.usedAt !== null || invite.expiresOn < this.today()) {
      throw new UserFacingError('초대코드가 맞지 않거나 기한이 지났습니다. 운영자에게 새 코드를 받으세요.')
    }
    const member = state.members.find((m) => m.id === invite.memberId)
    if (!member || member.status === 'inactive') throw new UserFacingError('사용이 중지된 계정입니다.')

    member.password = password
    member.tempPassword = false
    member.status = 'active'
    invite.usedAt = this.today()
    this.save(state)
    this.store.setItem(SESSION_KEY, member.id)
    return strip(member)
  }

  async signOut(): Promise<void> {
    this.store.removeItem(SESSION_KEY)
  }

  /**
   * 데모: 네이버 대신 `demo:실명:출생연도` 를 code 로 받는다(출생연도는 비울 수 있다 — 제공 동의를 끈 경우).
   * 판정은 Edge Function 과 같다.
   */
  /** 데모에는 네이버가 없다. 화면이 먼저 막지만, 불려도 넣은 척하지 않는다. */
  async addToNaverCalendar(): Promise<{ added: number; failed: number }> {
    throw new UserFacingError('데모 모드에서는 캘린더에 넣지 않습니다.')
  }

  async naverSignIn(code: string, _state: string): Promise<NaverResult> {
    const [name = '', yearText = ''] = code.startsWith('demo:') ? code.slice('demo:'.length).split(':').map((s) => s.trim()) : []
    if (!name) throw new UserFacingError('네이버 로그인을 확인하지 못했습니다. 다시 시도해 주세요.')
    const year = Number(yearText)
    const birthYear = Number.isInteger(year) && year >= 1920 && year <= 2020 ? year : null
    const naverId = `naver-${name}-${birthYear ?? ''}`
    const state = this.load()
    let member = state.members.find((m) => m.naverId === naverId)
    if (!member) {
      const match = rosterMatch(state.members.map((m) => ({ ...m, naverLinked: Boolean(m.naverId) })), name, birthYear)
      member = match ? state.members.find((m) => m.id === match.id) : undefined
      if (member) member.naverId = naverId
    }
    if (!member) {
      const requests = (state.joinRequests ??= [])
      const existing = requests.find((r) => r.naverId === naverId)
      if (existing?.status === 'rejected') throw new UserFacingError('가입 신청이 승인되지 않았습니다. 운영진에게 문의하세요.')
      if (!existing) {
        requests.push({
          id: crypto.randomUUID(),
          naverId,
          name,
          nickname: '',
          sex: null,
          birthYear,
          createdAt: new Date().toISOString(),
          status: 'pending',
        })
      }
      this.save(state)
      return { kind: 'pending', name }
    }
    if (member.status === 'inactive') throw new UserFacingError('사용이 중지된 계정입니다. 운영자에게 문의하세요.')
    member.status = 'active'
    // 운영자가 비워 둔 칸만 네이버 값으로 채운다(Edge Function 과 같다).
    member.birthYear ??= birthYear
    this.save(state)
    this.store.setItem(SESSION_KEY, member.id)
    return { kind: 'member', member: strip(member) }
  }

  async changePassword(current: string, next: string): Promise<void> {
    const me = await this.requireMember()
    const state = this.load()
    const member = state.members.find((m) => m.id === me.id)
    if (!member || member.password !== current) throw new UserFacingError('지금 비밀번호가 맞지 않습니다.')
    if (current === next) throw new UserFacingError('지금 비밀번호와 다른 비밀번호를 넣어 주세요.')
    member.password = next
    member.tempPassword = false
    this.save(state)
  }

  async passwordIsTemporary(): Promise<boolean> {
    const me = await this.me()
    return this.load().members.find((m) => m.id === me?.id)?.tempPassword === true
  }

  async meetings(): Promise<Meeting[]> {
    await this.requireMember()
    return this.load().meetings.map((m) => ({ ...m }))
  }

  async myPresentMeetingIds(): Promise<Set<string>> {
    const me = await this.requireMember()
    const suffix = `|${me.id}`
    return new Set(
      this.load()
        .present.filter((key) => key.endsWith(suffix))
        .map((key) => key.slice(0, -suffix.length)),
    )
  }

  async myRecords(): Promise<SwimRecord[]> {
    const me = await this.requireMember()
    return (this.load().records ?? []).filter((r) => r.memberId === me.id).map((r) => ({ ...r }))
  }

  async addRecord(input: RecordInput): Promise<void> {
    const me = await this.requireMember()
    const state = this.load()
    const records = (state.records ??= [])
    records.push({ id: crypto.randomUUID(), memberId: me.id, ...input, note: input.note.trim(), source: 'self', meetingId: null })
    this.save(state)
  }

  async updateRecord(id: string, input: RecordInput): Promise<void> {
    const state = this.load()
    const record = await this.ownSelfRecord(state, id, '고칠')
    Object.assign(record, { ...input, note: input.note.trim() })
    this.save(state)
  }

  async deleteRecord(id: string): Promise<void> {
    const state = this.load()
    const record = await this.ownSelfRecord(state, id, '지울')
    state.records = (state.records ?? []).filter((r) => r !== record)
    this.save(state)
  }

  async myGoals(): Promise<Goal[]> {
    const me = await this.requireMember()
    return (this.load().goals ?? [])
      .filter((g) => g.memberId === me.id)
      .map(({ memberId: _memberId, ...goal }) => goal)
  }

  async saveGoal(event: SwimEvent, targetCs: number): Promise<void> {
    const me = await this.requireMember()
    const state = this.load()
    const goals = (state.goals ?? []).filter((g) => !(g.memberId === me.id && sameEvent(g, event)))
    goals.push({ memberId: me.id, stroke: event.stroke, distance: event.distance, targetCs, updatedAt: new Date().toISOString() })
    state.goals = goals
    this.save(state)
  }

  async setOverrides(): Promise<SetOverride[]> {
    await this.requireMember()
    return structuredClone(this.load().overrides ?? [])
  }

  async competitions(): Promise<Competition[]> {
    await this.requireMember()
    return structuredClone(this.load().competitions ?? [])
  }

  async myEntries(): Promise<CompetitionEntry[]> {
    const me = await this.requireMember()
    return structuredClone((this.load().entries ?? []).filter((e) => e.memberId === me.id))
  }

  /** `save_entry` 함수와 같은 규칙 — 마감 전, 대회 종목 안에서, 개수 안에서. */
  async saveEntry(competitionId: string, events: readonly CompetitionEvent[], relay: boolean, note: string): Promise<void> {
    const me = await this.requireMember()
    const state = this.load()
    const competition = (state.competitions ?? []).find((c) => c.id === competitionId)
    if (!competition) throw new UserFacingError('대회를 찾을 수 없습니다.')
    const problem = entryProblem(competition, events, relay, this.today())
    if (problem) throw new UserFacingError(problem)
    if (note.length > 100) throw new UserFacingError('메모는 100자까지입니다.')
    const rest = (state.entries ?? []).filter((e) => !(e.competitionId === competitionId && e.memberId === me.id))
    state.entries = [
      ...rest,
      {
        competitionId,
        memberId: me.id,
        events: events.map((e) => ({ stroke: e.stroke, distance: e.distance, fins: e.fins })),
        relay,
        note: note.trim(),
        updatedAt: new Date().toISOString(),
      },
    ]
    this.save(state)
  }

  async deleteEntry(competitionId: string): Promise<void> {
    const me = await this.requireMember()
    const state = this.load()
    const competition = (state.competitions ?? []).find((c) => c.id === competitionId)
    if (competition && competition.deadline < this.today()) {
      throw new UserFacingError('신청이 마감돼 취소할 수 없습니다. 운영진에게 문의하세요.')
    }
    state.entries = (state.entries ?? []).filter((e) => !(e.competitionId === competitionId && e.memberId === me.id))
    this.save(state)
  }

  async createCompetition(input: CompetitionInput): Promise<Competition> {
    await this.requireAdmin()
    const problem = competitionProblem(input)
    if (problem) throw new UserFacingError(problem)
    const state = this.load()
    const competition: Competition = { id: crypto.randomUUID(), ...structuredClone(input), name: input.name.trim() }
    state.competitions = [...(state.competitions ?? []), competition]
    this.save(state)
    return structuredClone(competition)
  }

  async updateCompetition(competitionId: string, input: CompetitionInput): Promise<void> {
    await this.requireAdmin()
    const problem = competitionProblem(input)
    if (problem) throw new UserFacingError(problem)
    const state = this.load()
    const competition = (state.competitions ?? []).find((c) => c.id === competitionId)
    if (!competition) throw new UserFacingError('대회를 찾을 수 없습니다.')
    Object.assign(competition, structuredClone(input), { name: input.name.trim() })
    this.save(state)
  }

  async deleteCompetition(competitionId: string): Promise<void> {
    await this.requireAdmin()
    const state = this.load()
    state.competitions = (state.competitions ?? []).filter((c) => c.id !== competitionId)
    state.entries = (state.entries ?? []).filter((e) => e.competitionId !== competitionId)
    this.save(state)
  }

  async competitionEntries(competitionId: string): Promise<CompetitionEntry[]> {
    await this.requireAdmin()
    return structuredClone((this.load().entries ?? []).filter((e) => e.competitionId === competitionId))
  }

  async myRsvps(): Promise<Map<string, boolean>> {
    const me = await this.requireMember()
    return new Map((this.load().rsvps ?? []).filter((r) => r.memberId === me.id).map((r) => [r.meetingId, r.going]))
  }

  async setRsvp(meetingId: string, going: boolean | null): Promise<void> {
    const me = await this.requireMember()
    const state = this.load()
    // set_rsvp 함수와 같은 규칙 — 지난 모임 · 취소된 모임에는 답하지 못한다.
    const meeting = state.meetings.find((m) => m.id === meetingId)
    if (!meeting || meeting.cancelled || meeting.date < this.today()) {
      throw new UserFacingError('지난 모임이나 취소된 모임에는 답할 수 없습니다.')
    }
    const rest = (state.rsvps ?? []).filter((r) => !(r.meetingId === meetingId && r.memberId === me.id))
    state.rsvps = going === null ? rest : [...rest, { meetingId, memberId: me.id, going }]
    this.save(state)
  }

  async rsvpsFor(meetingIds: readonly string[]): Promise<Rsvp[]> {
    await this.requireAdmin()
    const wanted = new Set(meetingIds)
    return (this.load().rsvps ?? []).filter((r) => wanted.has(r.meetingId)).map((r) => ({ ...r }))
  }

  async members(): Promise<Member[]> {
    await this.requireAdmin()
    return this.load().members.map(strip)
  }

  async createMember(input: NewMemberInput): Promise<Member> {
    await this.requireAdmin()
    const state = this.load()
    const displayName = input.displayName.trim()
    if (!displayName) throw new UserFacingError('이름을 넣어주세요.')
    if (state.members.some((m) => m.displayName === displayName)) {
      throw new UserFacingError('같은 이름이 이미 있습니다. 김민수A 처럼 구분해 주세요.')
    }
    const member: StoredMember = {
      id: crypto.randomUUID(),
      displayName,
      role: input.role,
      status: 'invited',
      joinedOn: input.joinedOn,
      sex: input.sex,
      birthYear: input.birthYear,
      password: null,
    }
    state.members.push(member)
    this.save(state)
    return strip(member)
  }

  async setMemberActive(memberId: string, active: boolean): Promise<void> {
    const me = await this.requireAdmin()
    if (memberId === me.id && !active) throw new UserFacingError('자기 계정은 중지할 수 없습니다.')
    const state = this.load()
    const member = state.members.find((m) => m.id === memberId)
    if (!member) return
    member.status = active ? (member.password === null ? 'invited' : 'active') : 'inactive'
    this.save(state)
  }

  async issueInvite(memberId: string): Promise<IssuedInvite> {
    await this.requireAdmin()
    const state = this.load()
    // 새 코드를 내면 그 회원의 안 쓴 옛 코드는 무효다. 코드가 둘 돌아다니면 안 된다.
    for (const invite of state.invites) {
      if (invite.memberId === memberId && invite.usedAt === null) invite.usedAt = this.today()
    }
    const code = generateCode(this.random)
    const expiresOn = addDays(this.today(), INVITE_DAYS)
    state.invites.push({ code, memberId, expiresOn, usedAt: null })
    this.save(state)
    return { code, expiresOn }
  }

  async joinRequests(): Promise<JoinRequest[]> {
    await this.requireAdmin()
    return (this.load().joinRequests ?? [])
      .filter((r) => r.status === 'pending')
      .map(({ naverId: _n, status: _s, ...request }) => request)
  }

  async approveJoinRequest(requestId: string, memberId: string): Promise<void> {
    await this.requireAdmin()
    const state = this.load()
    const request = (state.joinRequests ?? []).find((r) => r.id === requestId)
    if (!request) throw new UserFacingError('가입 신청을 찾을 수 없습니다.')
    const member = state.members.find((m) => m.id === memberId && m.status !== 'inactive')
    if (!member) throw new UserFacingError('연결할 회원을 찾을 수 없습니다.')
    if (member.naverId) throw new UserFacingError('그 회원은 이미 다른 네이버 계정에 연결돼 있습니다.')
    member.naverId = request.naverId
    member.sex ??= request.sex
    member.birthYear ??= request.birthYear
    state.joinRequests = (state.joinRequests ?? []).filter((r) => r.id !== requestId)
    this.save(state)
  }

  async rejectJoinRequest(requestId: string): Promise<void> {
    await this.requireAdmin()
    const state = this.load()
    const request = (state.joinRequests ?? []).find((r) => r.id === requestId)
    if (!request) throw new UserFacingError('가입 신청을 찾을 수 없습니다.')
    request.status = 'rejected'
    this.save(state)
  }

  async unlinkNaver(memberId: string): Promise<void> {
    await this.requireAdmin()
    const state = this.load()
    const member = state.members.find((m) => m.id === memberId)
    if (!member) throw new UserFacingError('회원을 찾을 수 없습니다.')
    member.naverId = null
    this.save(state)
  }

  async updateMemberProfile(memberId: string, profile: MemberProfile): Promise<void> {
    const me = await this.requireAdmin()
    const state = this.load()
    const member = state.members.find((m) => m.id === memberId)
    if (!member) throw new UserFacingError('회원을 찾을 수 없습니다.')
    if (me.id === memberId && profile.role !== me.role) {
      throw new UserFacingError('자기 역할은 바꿀 수 없습니다. 다른 운영자에게 부탁하세요.')
    }
    const displayName = profile.displayName.trim()
    if (!displayName) throw new UserFacingError('이름을 넣어주세요.')
    if (state.members.some((m) => m.id !== memberId && m.displayName === displayName)) {
      throw new UserFacingError('같은 이름이 이미 있습니다. 김민수A 처럼 구분해 주세요.')
    }
    member.displayName = displayName
    member.role = profile.role
    member.sex = profile.sex
    member.birthYear = profile.birthYear
    this.save(state)
  }

  async setPasswords(entries: readonly PasswordEntry[]): Promise<PasswordResult[]> {
    await this.requireAdmin()
    const state = this.load()
    const results = entries.map(({ memberId, password }): PasswordResult => {
      const member = state.members.find((m) => m.id === memberId)
      if (!member) return { memberId, error: '회원을 찾을 수 없습니다.' }
      if (member.status === 'inactive') return { memberId, error: '사용이 중지된 회원입니다.' }
      if (password.length < PASSWORD_MIN) return { memberId, error: `비밀번호는 ${PASSWORD_MIN}자 이상이어야 합니다.` }
      member.password = password
      member.tempPassword = true
      member.status = 'active'
      for (const invite of state.invites) {
        if (invite.memberId === memberId && invite.usedAt === null) invite.usedAt = this.today()
      }
      return { memberId, error: null }
    })
    this.save(state)
    return results
  }

  async createMeeting(input: MeetingInput): Promise<Meeting> {
    await this.requireAdmin()
    const state = this.load()
    const label = input.kind === 'custom' ? input.label.trim() : ''
    if (input.kind === 'custom' && !label) throw new UserFacingError('모임 이름을 넣어 주세요.')
    const meeting: Meeting = { id: crypto.randomUUID(), ...input, label, cancelled: false, checkedAt: null }
    state.meetings.push(meeting)
    this.save(state)
    return { ...meeting }
  }

  async updateMeeting(meetingId: string, input: MeetingInput): Promise<void> {
    await this.requireAdmin()
    const state = this.load()
    const meeting = state.meetings.find((m) => m.id === meetingId)
    if (!meeting) throw new UserFacingError('모임을 찾을 수 없습니다.')
    const label = input.kind === 'custom' ? input.label.trim() : ''
    if (input.kind === 'custom' && !label) throw new UserFacingError('모임 이름을 넣어 주세요.')
    Object.assign(meeting, { date: input.date, kind: input.kind, label, place: input.place })
    for (const r of state.records ?? []) {
      if (r.meetingId === meetingId && r.source === 'meeting') r.date = input.date
    }
    this.save(state)
  }

  async deleteMeeting(meetingId: string): Promise<void> {
    await this.requireAdmin()
    const state = this.load()
    if (!state.meetings.some((m) => m.id === meetingId)) throw new UserFacingError('모임을 찾을 수 없습니다.')
    // DB 의 on delete cascade / set null 과 같게.
    state.meetings = state.meetings.filter((m) => m.id !== meetingId)
    state.present = state.present.filter((key) => !key.startsWith(`${meetingId}|`))
    state.rsvps = (state.rsvps ?? []).filter((r) => r.meetingId !== meetingId)
    for (const r of state.records ?? []) if (r.meetingId === meetingId) r.meetingId = null
    this.save(state)
  }

  async setMeetingCancelled(meetingId: string, cancelled: boolean): Promise<void> {
    await this.requireAdmin()
    const state = this.load()
    const meeting = state.meetings.find((m) => m.id === meetingId)
    if (meeting) meeting.cancelled = cancelled
    this.save(state)
  }

  async presentMemberIds(meetingId: string): Promise<Set<string>> {
    await this.requireAdmin()
    const prefix = `${meetingId}|`
    return new Set(
      this.load()
        .present.filter((key) => key.startsWith(prefix))
        .map((key) => key.slice(prefix.length)),
    )
  }

  async saveAttendance(meetingId: string, presentMemberIds: readonly string[]): Promise<void> {
    await this.requireAdmin()
    const state = this.load()
    const meeting = state.meetings.find((m) => m.id === meetingId)
    if (!meeting) throw new UserFacingError('모임을 찾을 수 없습니다.')
    const prefix = `${meetingId}|`
    state.present = state.present
      .filter((key) => !key.startsWith(prefix))
      .concat(presentMemberIds.map((id) => prefix + id))
    meeting.checkedAt = new Date().toISOString()
    this.save(state)
  }

  async allRecords(): Promise<SwimRecord[]> {
    await this.requireAdmin()
    return (this.load().records ?? []).map((r) => ({ ...r }))
  }

  async meetingRecords(meetingId: string): Promise<SwimRecord[]> {
    await this.requireAdmin()
    return (this.load().records ?? []).filter((r) => r.meetingId === meetingId && r.source === 'meeting')
  }

  async saveMeetingRecords(meetingId: string, event: SwimEvent, entries: readonly MeetingEntry[]): Promise<void> {
    await this.requireAdmin()
    const state = this.load()
    const meeting = state.meetings.find((m) => m.id === meetingId && !m.cancelled)
    if (!meeting) throw new UserFacingError('모임을 찾을 수 없습니다.')
    state.records = (state.records ?? [])
      .filter((r) => !(r.meetingId === meetingId && r.source === 'meeting' && sameEvent(r, event)))
      .concat(
        entries.map((e) => ({
          id: crypto.randomUUID(),
          memberId: e.memberId,
          stroke: event.stroke,
          distance: event.distance,
          timeCs: e.timeCs,
          date: meeting.date,
          source: 'meeting' as const,
          meetingId,
          note: '',
        })),
      )
    this.save(state)
  }

  async saveSetOverride(event: SwimEvent, bracket: Bracket, plan: SetPlan): Promise<void> {
    await this.requireAdmin()
    const state = this.load()
    const rest = (state.overrides ?? []).filter((o) => !(sameEvent(o, event) && o.bracket === bracket))
    state.overrides = [
      ...rest,
      { stroke: event.stroke, distance: event.distance, bracket, plan: structuredClone(plan), updatedAt: new Date().toISOString() },
    ]
    this.save(state)
  }

  async deleteSetOverride(event: SwimEvent, bracket: Bracket): Promise<void> {
    await this.requireAdmin()
    const state = this.load()
    state.overrides = (state.overrides ?? []).filter((o) => !(sameEvent(o, event) && o.bracket === bracket))
    this.save(state)
  }

  // ── 내부 ───────────────────────────────────────────────

  /** RLS 의 records_update · records_delete 와 같은 규칙 — 내 개인 입력만. */
  private async ownSelfRecord(state: State, id: string, verb: string): Promise<SwimRecord> {
    const me = await this.requireMember()
    const record = (state.records ?? []).find((r) => r.id === id)
    if (!record || record.memberId !== me.id || record.source !== 'self') {
      throw new UserFacingError(`${verb} 수 없는 기록입니다. 모임 기록은 운영자가 고칩니다.`)
    }
    return record
  }

  private async requireMember(): Promise<Member> {
    const me = await this.me()
    if (!me) throw new UserFacingError('다시 로그인해 주세요.')
    return me
  }

  private async requireAdmin(): Promise<Member> {
    const me = await this.requireMember()
    if (me.role !== 'admin') throw new UserFacingError('운영자만 할 수 있습니다.')
    return me
  }

  private load(): State {
    const raw = this.store.getItem(KEY)
    if (raw) {
      try {
        return JSON.parse(raw) as State
      } catch {
        // 깨진 데모 데이터는 버리고 새로 심는다. 데모라서 할 수 있는 일이다.
      }
    }
    const seeded = seed(this.today(), this.random)
    this.save(seeded)
    return seeded
  }

  private save(state: State): void {
    this.store.setItem(KEY, JSON.stringify(state))
  }
}

function strip({ password: _password, tempPassword: _temp, naverId, ...member }: StoredMember): Member {
  return { ...member, naverLinked: Boolean(naverId) }
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  const next = new Date(Date.UTC(y, m - 1, d + days))
  return isoOf(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate())
}

/**
 * 데모 데이터. 지난 6개월 + 다음 달까지 화·목 훈련, 매달 마지막 토요일 자수모임.
 * 지난 모임은 출석이 집계돼 있고, 가장 최근 모임 하나는 **집계 전**으로 남겨
 * 운영자 화면에서 바로 체크해 볼 수 있게 한다.
 */
function seed(today: string, random: () => number): State {
  const startMonth = addMonths(monthOf(today), -5)
  const joinedOn = `${startMonth}-01`
  const names = ['홍길동', '회원 02', '회원 03', '회원 04', '회원 05', '회원 06', '회원 07', '회원 08']

  const members: StoredMember[] = [
    {
      id: 'demo-admin',
      displayName: DEMO_ADMIN.name,
      role: 'admin',
      status: 'active',
      joinedOn,
      // 기존 회원처럼 성별 · 출생연도가 비어 있다.
      sex: null,
      birthYear: null,
      password: DEMO_ADMIN.password,
    },
    ...names.map((displayName, i): StoredMember => ({
      id: `demo-${i + 1}`,
      displayName,
      role: 'member',
      // 회원 08 은 초대만 받은 상태 — 가입 흐름을 시험해 볼 수 있다.
      status: i === names.length - 1 ? 'invited' : 'active',
      joinedOn,
      sex: i % 3 === 1 ? 'F' : 'M',
      birthYear: 1975 + i * 3,
      password: i === 0 ? DEMO_MEMBER.password : i === names.length - 1 ? null : DEMO_MEMBER.password,
    })),
  ]

  const meetings: Meeting[] = []
  for (let offset = 0; offset < 7; offset++) {
    const month = addMonths(startMonth, offset)
    const [y, m] = month.split('-').map(Number) as [number, number]
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
    let lastSaturday = ''
    for (let d = 1; d <= last; d++) {
      const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
      const date = isoOf(y, m, d)
      if (weekday === 2 || weekday === 4) {
        meetings.push({ id: `mt-${date}`, date, kind: 'training', label: '', place: '[수영장 이름]', cancelled: false, checkedAt: null })
      }
      if (weekday === 6) lastSaturday = date
    }
    meetings.push({ id: `mt-${lastSaturday}`, date: lastSaturday, kind: 'record', label: '', place: '[수영장 이름]', cancelled: false, checkedAt: null })
  }
  meetings.sort((a, b) => a.date.localeCompare(b.date))

  const past = meetings.filter((m) => m.date <= today)
  const present: string[] = []
  past.forEach((meeting, index) => {
    if (index === past.length - 1) return // 가장 최근 모임은 집계 전
    if (index % 11 === 5) {
      meeting.cancelled = true
      return
    }
    meeting.checkedAt = `${meeting.date}T22:00:00.000Z`
    for (const member of members) {
      if (member.status !== 'active' || member.role === 'admin') continue
      if (random() < 0.72) present.push(`${meeting.id}|${member.id}`)
    }
  })

  const invites: Invite[] = [
    { code: DEMO_INVITE, memberId: `demo-${names.length}`, expiresOn: addDays(today, INVITE_DAYS), usedAt: null },
  ]

  const records = seedRecords(past, members, random)
  const goals = [
    { memberId: 'demo-1', stroke: 'free' as const, distance: 50 as const, targetCs: 3100, updatedAt: `${today}T00:00:00.000Z` },
  ]

  // 다가오는 모임 둘에 회원 몇이 미리 답해 둔다 — 홈 · 운영 화면에서 바로 보이게.
  const rsvps: Rsvp[] = meetings
    .filter((m) => m.date >= today && !m.cancelled)
    .slice(0, 2)
    .flatMap((meeting, i) =>
      members
        .filter((m) => m.status === 'active' && m.role === 'member' && m.id !== 'demo-1')
        .slice(0, 5 - i * 2)
        .map((m, j) => ({ meetingId: meeting.id, memberId: m.id, going: j !== 1 })),
    )

  // 마감 전 대회 하나. 홍길동만 빼고 몇이 신청해 둔다 — 회원은 신청을, 운영자는 취합 · 단체전을 바로 해 본다.
  const competition: Competition = {
    id: 'demo-competition',
    name: '마스터즈 수영대회 (예시)',
    date: addDays(today, 30),
    place: '[대회 수영장]',
    deadline: addDays(today, 14),
    events: [
      { stroke: 'free', distance: 50, fins: false },
      { stroke: 'back', distance: 50, fins: false },
      { stroke: 'breast', distance: 50, fins: false },
      { stroke: 'fly', distance: 50, fins: false },
      { stroke: 'free', distance: 100, fins: false },
      { stroke: 'im', distance: 100, fins: false },
      { stroke: 'free', distance: 50, fins: true },
    ],
    relays: true,
    maxEvents: 2,
    note: '참가비는 카페 공지를 보세요.',
  }
  const entries: CompetitionEntry[] = members
    .filter((m) => m.status === 'active' && m.role === 'member' && m.id !== 'demo-1')
    .map((m, i) => ({
      competitionId: competition.id,
      memberId: m.id,
      events: [competition.events[i % 4]!, ...(i % 2 === 0 ? [competition.events[4]!] : [])],
      relay: i !== 3,
      note: '',
      updatedAt: `${today}T00:00:00.000Z`,
    }))

  return { members, meetings, present, invites, records, goals, overrides: [], rsvps, competitions: [competition], entries }
}

/**
 * 자수모임마다 회원 전원의 자유형 50m, 홍길동은 그 사이 개인 입력 몇 개.
 * 홍길동의 기록은 들쭉날쭉 줄어든다 — 차트의 PB 마커와 출처 구분이 한 화면에 보이게.
 */
function seedRecords(past: Meeting[], members: StoredMember[], random: () => number): SwimRecord[] {
  const records: SwimRecord[] = []
  const swimmers = members.filter((m) => m.status === 'active' && m.role === 'member')
  const recordMeetings = past.filter((m) => m.kind === 'record' && m.checkedAt !== null)
  recordMeetings.forEach((meeting, round) => {
    swimmers.forEach((member, i) => {
      const base = 3350 + i * 150 - round * 30
      records.push({
        id: `rec-${meeting.id}-${member.id}`,
        memberId: member.id,
        stroke: 'free',
        distance: 50,
        timeCs: Math.round(base + random() * 60),
        date: meeting.date,
        source: 'meeting',
        meetingId: meeting.id,
        note: '',
      })
    })
  })
  // 자수모임마다 자유형 말고 한 영법씩 더 — 단체전(혼계영) 명단을 짤 수 있게. 마지막 자수모임은 자유형 100m 도.
  const extra: Record<'back' | 'breast' | 'fly', number> = { back: 500, breast: 700, fly: 250 }
  recordMeetings.forEach((meeting, round) => {
    swimmers.forEach((member, i) => {
      const stroke = (['back', 'breast', 'fly'] as const)[(round + i) % 3]!
      const base = 3350 + i * 150 - round * 30 + extra[stroke]
      records.push({
        id: `rec-${meeting.id}-${member.id}-${stroke}`,
        memberId: member.id,
        stroke,
        distance: 50,
        timeCs: Math.round(base + random() * 80),
        date: meeting.date,
        source: 'meeting',
        meetingId: meeting.id,
        note: '',
      })
      if (round === recordMeetings.length - 1) {
        records.push({
          id: `rec-${meeting.id}-${member.id}-free100`,
          memberId: member.id,
          stroke: 'free',
          distance: 100,
          // 50m 두 배에 후반 감속을 얹는다. 홍길동(i=0)은 감속이 커서 '후반 25m 버티기'가 뜬다.
          timeCs: Math.round((3350 + i * 150 - round * 30) * 2 + (i === 0 ? 950 : 550) + random() * 60),
          date: meeting.date,
          source: 'meeting',
          meetingId: meeting.id,
          note: '',
        })
      }
    })
  })

  const hong = swimmers[0]
  if (hong) {
    past
      .filter((m) => m.kind === 'training')
      .filter((_, i) => i % 6 === 2)
      .forEach((meeting, i) => {
        records.push({
          id: `rec-self-${meeting.id}`,
          memberId: hong.id,
          stroke: i % 3 === 2 ? 'back' : 'free',
          distance: 50,
          timeCs: Math.round((i % 3 === 2 ? 3900 : 3420) - i * 12 + random() * 80),
          date: meeting.date,
          source: 'self',
          meetingId: null,
          note: i === 0 ? '혼자 잰 기록' : '',
        })
      })
  }
  return records
}
