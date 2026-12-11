/**
 * 4주 블록을 캘린더 일정으로 — 순수 함수만.
 *
 * 처음 결정(ADR-0014)은 회원이 **자기 손으로** 넣는 것이었다:
 * 일정 전부가 든 `.ics` 파일 하나와, 구글 캘린더용 일정별 추가 링크.
 * 일정은 주간 반복이고 4주 뒤에 스스로 끝난다 — 다시 만들어도 겹치지 않는다.
 *
 * 시각은 전부 한국 시간이다. 회원은 전부 한국에 있다.
 */
import { addDays, isValidIso, weekdayIndex } from './dates'
import { doseLabel, type DrylandProgram, type DrylandSession, EMPHASIS_LABEL, type Gear } from './dryland'
import type { SwimNote } from './swimnote'

export const BLOCK_WEEKS = 4
export const WEEKDAY_LABEL = ['일', '월', '화', '수', '목', '금', '토'] as const
/** 화면과 표의 요일 순서 — 월요일부터. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const

/** 기기에만 저장하는 설정. 잃어도 30초면 다시 고른다. */
export interface TrainingSettings {
  gear: Gear
  /** 수영하는 요일. 0 = 일 … 6 = 토. */
  swimDays: number[]
  /** `07:00` */
  swimTime: string
  /** 지상훈련 요일. 둘 또는 셋. */
  dryDays: number[]
  dryTime: string
  /** 블록 첫날. */
  start: string
}

const mondayFirst = (a: number, b: number) => WEEK_ORDER.indexOf(a as 0) - WEEK_ORDER.indexOf(b as 0)

const minutesOf = (time: string): number => {
  const [h, min] = time.split(':').map(Number) as [number, number]
  return h * 60 + min
}

const isTime = (time: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(time)
const isDays = (days: unknown): days is number[] =>
  Array.isArray(days) && days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) && new Set(days).size === days.length

/** 수영하는 날의 지상훈련은 수영이 끝난 뒤여야 한다 — 수영 시작에서 이만큼 뒤. */
export const AFTER_SWIM_MIN = 60

export function settingsProblem(s: TrainingSettings, today: string): string | null {
  if (!isDays(s.swimDays) || s.swimDays.length === 0) return '수영하는 요일을 하나 이상 골라 주세요.'
  if (!isDays(s.dryDays) || s.dryDays.length < 2 || s.dryDays.length > 3) return '지상훈련 요일은 둘이나 셋을 골라 주세요.'
  if (!isTime(s.swimTime) || !isTime(s.dryTime)) return '시각을 확인해 주세요.'
  if (!isValidIso(s.start)) return '시작일을 확인해 주세요.'
  if (s.start < today) return '시작일은 오늘부터 고를 수 있습니다.'
  const clash = s.dryDays.some((d) => s.swimDays.includes(d))
  if (clash && minutesOf(s.dryTime) < minutesOf(s.swimTime) + AFTER_SWIM_MIN) {
    return '수영하는 날의 지상훈련은 수영 뒤로 잡아 주세요. 지상훈련 시각을 늦추거나 다른 요일을 고르세요.'
  }
  return null
}

/** 저장된 값 읽기. 모양이 다르면 버린다 — 예전 판의 값이 화면을 깨지 않게. */
export function parseSettings(value: unknown): TrainingSettings | null {
  if (typeof value !== 'object' || value === null) return null
  const v = value as Record<string, unknown>
  const gear = v.gear as Record<string, unknown> | undefined
  if (!gear || typeof gear.bar !== 'boolean' || typeof gear.band !== 'boolean') return null
  if (!isDays(v.swimDays) || !isDays(v.dryDays)) return null
  if (typeof v.swimTime !== 'string' || typeof v.dryTime !== 'string' || typeof v.start !== 'string') return null
  if (!isTime(v.swimTime) || !isTime(v.dryTime) || !isValidIso(v.start)) return null
  return {
    gear: { bar: gear.bar, band: gear.band },
    swimDays: [...v.swimDays].sort(mondayFirst),
    swimTime: v.swimTime,
    dryDays: [...v.dryDays].sort(mondayFirst),
    dryTime: v.dryTime,
    start: v.start,
  }
}

/** 오늘 다음에 오는 월요일. 오늘이 월요일이면 다음 주 월요일. */
export function nextMonday(today: string): string {
  const ahead = (8 - weekdayIndex(today)) % 7 || 7
  return addDays(today, ahead)
}

/** 처음 여는 회원에게 보여줄 값. 수영 요일은 비워 둔다 — 추측하지 않는다. */
export function defaultSettings(today: string): TrainingSettings {
  return { gear: { bar: false, band: false }, swimDays: [], swimTime: '07:00', dryDays: [2, 4], dryTime: '20:30', start: nextMonday(today) }
}

/** 가동성 하루 — 지상훈련이 없는 날 가운데 금 · 일을 먼저 본다(주말 수영 전날, 쉬는 날). */
export function mobilityDay(dryDays: readonly number[]): number {
  return [5, 0, 3, 6, 2, 4, 1].find((d) => !dryDays.includes(d)) ?? 5
}

// ── 일정 ─────────────────────────────────────────────────────

export interface CalendarEvent {
  /** 블록 안에서 일정을 가르는 이름. 파일의 UID 가 된다. */
  key: string
  title: string
  /** 첫 번째로 열리는 날. */
  date: string
  /** `20:30`. null 이면 종일 일정. */
  time: string | null
  minutes: number
  /** 반복 요일. 비어 있으면 한 번뿐. */
  days: number[]
  /** 반복 횟수(전체). */
  count: number
  /** 요령까지 든 전체 설명 — 파일에 넣는다. */
  description: string
  /** 요령을 뺀 설명 — 링크에 넣는다(주소가 너무 길어지지 않게). */
  brief: string
  /** 몇 분 전에 알릴지. null 이면 알림 없음. */
  alarmMinutes: number | null
}

export interface BlockInput {
  settings: TrainingSettings
  program: DrylandProgram
  note: SwimNote
  /** `자유형 50m` */
  eventLabel: string
}

/** start 부터 처음 만나는 그 요일. */
function firstOn(start: string, day: number): string {
  return addDays(start, (day - weekdayIndex(start) + 7) % 7)
}

function firstOfDays(start: string, days: readonly number[]): string {
  return days.map((d) => firstOn(start, d)).sort()[0] ?? start
}

const CAUTION = '아픈 동작은 뺍니다. 통증이 이어지면 쉬고 진료를 받으세요.'

function sessionText(session: DrylandSession, head: string, withCue: boolean): string {
  const lines = session.lines.map((line, i) => {
    const row = `${i + 1}. ${line.name} — ${doseLabel(line)}`
    return withCue ? `${row}\n   ${line.cue}` : row
  })
  return [head, '', session.intro, '', ...lines, '', CAUTION].join('\n')
}

/** `12/14` */
function monthDay(date: string): string {
  const [, m, d] = date.split('-').map(Number) as [number, number, number]
  return `${m}/${d}`
}

/** 제목 머리. 블록 시작일을 넣어 예전 블록을 캘린더에서 찾아 지우기 쉽게 한다. */
export function blockTag(start: string): string {
  return `[나인틴 ${monthDay(start)}~]`
}

export function blockEvents({ settings, program, note, eventLabel }: BlockInput): CalendarEvent[] {
  const { start } = settings
  const tag = blockTag(start)
  const dryDays = [...settings.dryDays].sort(mondayFirst)
  const swimDays = [...settings.swimDays].sort(mondayFirst)
  const basis = `${eventLabel} 기준 · ${EMPHASIS_LABEL[program.emphasis]}`

  const dryland = program.sessions.flatMap((session, i): CalendarEvent[] => {
    const day = dryDays[i]
    if (day === undefined) return []
    const head = `지상훈련 ${session.title} · ${session.minutes}분 (${basis})`
    return [
      {
        key: `dry-${session.key}`,
        title: `💪 ${tag} 지상훈련 · ${session.title}`,
        date: firstOn(start, day),
        time: settings.dryTime,
        minutes: session.minutes,
        days: [day],
        count: BLOCK_WEEKS,
        description: sessionText(session, head, true),
        brief: sessionText(session, head, false),
        alarmMinutes: 30,
      },
    ]
  })

  const mobDay = mobilityDay(dryDays)
  const mobHead = `가동성 ${program.mobility.minutes}분`
  const mobility: CalendarEvent = {
    key: 'mobility',
    title: `🧘 ${tag} 가동성`,
    date: firstOn(start, mobDay),
    time: settings.dryTime,
    minutes: program.mobility.minutes,
    days: [mobDay],
    count: BLOCK_WEEKS,
    description: sessionText(program.mobility, mobHead, true),
    brief: sessionText(program.mobility, mobHead, false),
    alarmMinutes: 30,
  }

  const noteText = [
    `강습 내용은 그대로, 아래만 지키기 (${basis})`,
    '',
    ...note.lines.map((line, i) => `${'①②③'[i]} ${line}`),
    ...(note.tail ? ['', note.tail] : []),
  ].join('\n')
  const swim: CalendarEvent = {
    key: 'swim',
    title: `🏊 ${tag} 수영 · 오늘 지킬 것`,
    date: firstOfDays(start, swimDays),
    time: settings.swimTime,
    minutes: 60,
    days: swimDays,
    count: BLOCK_WEEKS * swimDays.length,
    description: noteText,
    brief: noteText,
    alarmMinutes: 30,
  }

  const renewText = '4주 블록이 끝났습니다. 그동안 잰 기록을 앱에 넣고, 세트 탭 → 지상훈련에서 새로 만드세요.'
  const renew: CalendarEvent = {
    key: 'renew',
    title: `🔁 ${tag} 4주 끝 · 새 기록으로 다시 만들기`,
    date: addDays(start, BLOCK_WEEKS * 7 - 1),
    time: null,
    minutes: 0,
    days: [],
    count: 1,
    description: renewText,
    brief: renewText,
    alarmMinutes: null,
  }

  return [...dryland, mobility, swim, renew]
}

// ── 한 주 표 ─────────────────────────────────────────────────

export interface WeekRow {
  day: number
  /** `수영 07:00` 같은 조각들. 비어 있으면 쉬는 날. */
  items: string[]
}

export function weekRows(settings: TrainingSettings, program: DrylandProgram): WeekRow[] {
  const dryDays = [...settings.dryDays].sort(mondayFirst)
  const mob = mobilityDay(dryDays)
  return WEEK_ORDER.map((day) => {
    const items: string[] = []
    if (settings.swimDays.includes(day)) items.push(`수영 ${settings.swimTime}`)
    const session = program.sessions[dryDays.indexOf(day)]
    if (session) items.push(`지상훈련 ${session.title} ${settings.dryTime}`)
    if (day === mob) items.push(`가동성 ${settings.dryTime}`)
    return { day, items }
  })
}

// ── .ics ─────────────────────────────────────────────────────

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const

const compact = (date: string): string => date.replaceAll('-', '')

/** 시작과 끝. 자정을 넘기면 날짜가 넘어간다. */
function span(event: CalendarEvent): { from: string; to: string } {
  if (event.time === null) return { from: compact(event.date), to: compact(addDays(event.date, 1)) }
  const startMin = minutesOf(event.time)
  const endMin = startMin + event.minutes
  const clock = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}${String(min % 60).padStart(2, '0')}00`
  return {
    from: `${compact(event.date)}T${clock(startMin)}`,
    to: `${compact(addDays(event.date, Math.floor(endMin / 1440)))}T${clock(endMin)}`,
  }
}

function rrule(event: CalendarEvent): string | null {
  if (event.days.length === 0) return null
  return `FREQ=WEEKLY;BYDAY=${event.days.map((d) => BYDAY[d]).join(',')};COUNT=${event.count}`
}

const escapeText = (text: string): string =>
  text.replaceAll('\\', '\\\\').replaceAll(';', '\\;').replaceAll(',', '\\,').replaceAll(/\r?\n/g, '\\n')

/**
 * 한 줄은 75옥텟까지다(RFC 5545). 한글은 글자당 3옥텟이라 글자 수가 아니라 바이트로 센다.
 * 글자 중간에서 끊으면 가져오는 쪽에서 깨진다.
 */
function fold(line: string): string {
  const out: string[] = []
  let current = ''
  let bytes = 0
  for (const ch of line) {
    const code = ch.codePointAt(0) ?? 0
    const size = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4
    const limit = out.length === 0 ? 75 : 74 // 이어지는 줄은 앞의 빈칸 하나가 든다.
    if (bytes + size > limit) {
      out.push(current)
      current = ''
      bytes = 0
    }
    current += ch
    bytes += size
  }
  out.push(current)
  return out.join('\r\n ')
}

/**
 * `.ics` 본문. `stamp` 는 만든 시각(UTC, `20261211T010203Z`) — 밖에서 받아 순수 함수로 둔다.
 * UID 는 블록 시작일 + 일정 이름이라, 같은 블록을 다시 받으면 같은 UID 가 나온다.
 */
export function icsText(events: readonly CalendarEvent[], start: string, stamp: string): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NINETEEN//Masters Swim//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:나인틴 훈련',
    'X-WR-TIMEZONE:Asia/Seoul',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Seoul',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0900',
    'TZOFFSETTO:+0900',
    'TZNAME:KST',
    'END:STANDARD',
    'END:VTIMEZONE',
  ]
  for (const event of events) {
    const { from, to } = span(event)
    const rule = rrule(event)
    lines.push(
      'BEGIN:VEVENT',
      `UID:nineteen-${compact(start)}-${event.key}@nineteen-masters-swim`,
      `DTSTAMP:${stamp}`,
      event.time === null ? `DTSTART;VALUE=DATE:${from}` : `DTSTART;TZID=Asia/Seoul:${from}`,
      event.time === null ? `DTEND;VALUE=DATE:${to}` : `DTEND;TZID=Asia/Seoul:${to}`,
      ...(rule ? [`RRULE:${rule}`] : []),
      `SUMMARY:${escapeText(event.title)}`,
      `DESCRIPTION:${escapeText(event.description)}`,
      ...(event.alarmMinutes !== null
        ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(event.title)}`, `TRIGGER:-PT${event.alarmMinutes}M`, 'END:VALARM']
        : []),
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return `${lines.map(fold).join('\r\n')}\r\n`
}

/** `Date` → `20261211T010203Z`. */
export function icsStamp(now: Date): string {
  return `${now.toISOString().replaceAll(/[-:]/g, '').slice(0, 15)}Z`
}

export function icsFileName(start: string): string {
  return `나인틴-훈련-${start}.ics`
}

/** 구글 캘린더의 "일정 만들기" 화면을 값이 채워진 채로 여는 주소. 일정 하나에 하나. */
export function googleLink(event: CalendarEvent): string {
  const { from, to } = span(event)
  const params = new URLSearchParams({ action: 'TEMPLATE', text: event.title, dates: `${from}/${to}`, details: event.brief })
  if (event.time !== null) params.set('ctz', 'Asia/Seoul')
  const rule = rrule(event)
  if (rule) params.set('recur', `RRULE:${rule}`)
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

// ── 계정에 바로 넣기 (ADR-0015) ───────────────────────────────
// 회원이 버튼을 누르면 네이버 · 구글 동의 화면을 한 번 거쳐 일정이 바로 들어간다.
// 여기는 보낼 내용을 만드는 순수 함수만 둔다. 토큰을 다루는 것은 main.ts 와 Edge Function 이다.

export type CalendarProvider = 'naver' | 'google'

/** 블록의 마지막 날. 반복은 이날까지다. */
function lastDay(start: string): string {
  return addDays(start, BLOCK_WEEKS * 7 - 1)
}

/** 계정 안에서 일정을 가리는 이름. 같은 블록을 다시 넣으면 같은 이름이라 덮어쓴다. */
function blockUid(start: string, key: string): string {
  return `nineteen-${compact(start)}-${key}`
}

/**
 * 네이버 캘린더 일정 추가 API(`createSchedule.json`)의 `scheduleIcalString` — 일정 하나에 하나.
 *
 * 네이버 문서의 샘플 모양을 그대로 따른다: 줄바꿈은 `\n`, 줄 접기 없음, 반복은 `UNTIL=날짜`.
 * 알림(VALARM)은 샘플에 없어 넣지 않는다 — 회원의 네이버 캘린더 기본 알림이 적용된다.
 * UID 에는 `%` 를 쓸 수 없다(문서).
 */
export function naverIcal(event: CalendarEvent, start: string, stamp: string): string {
  const { from, to } = span(event)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:Naver Calendar',
    'CALSCALE:GREGORIAN',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Seoul',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZNAME:GMT+09:00',
    'TZOFFSETFROM:+0900',
    'TZOFFSETTO:+0900',
    'END:STANDARD',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    'SEQUENCE:0',
    'CLASS:PUBLIC',
    'TRANSP:OPAQUE',
    `UID:${blockUid(start, event.key)}`,
    event.time === null ? `DTSTART;VALUE=DATE:${from}` : `DTSTART;TZID=Asia/Seoul:${from}`,
    event.time === null ? `DTEND;VALUE=DATE:${to}` : `DTEND;TZID=Asia/Seoul:${to}`,
    `SUMMARY:${escapeText(event.title)}`,
    `DESCRIPTION:${escapeText(event.description)}`,
    ...(event.days.length
      ? [`RRULE:FREQ=WEEKLY;BYDAY=${event.days.map((d) => BYDAY[d]).join(',')};INTERVAL=1;UNTIL=${compact(lastDay(start))}`]
      : []),
    `CREATED:${stamp}`,
    `LAST-MODIFIED:${stamp}`,
    `DTSTAMP:${stamp}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.join('\n')
}

/** 구글 캘린더 API 가 받는 일정 하나. */
export interface GoogleEventBody {
  id: string
  summary: string
  description: string
  start: { dateTime: string; timeZone: string } | { date: string }
  end: { dateTime: string; timeZone: string } | { date: string }
  recurrence?: string[]
  reminders: { useDefault: boolean; overrides?: { method: 'popup'; minutes: number }[] }
}

/**
 * 구글 일정 id 는 `0-9a-v` 만 받는다. 블록 시작일 + 일정 이름을 16진수로 적어 만든다 —
 * 같은 블록을 다시 넣으면 같은 id 라 새로 생기지 않고 덮어쓴다.
 */
export function googleEventId(start: string, key: string): string {
  const hex = [...new TextEncoder().encode(blockUid(start, key))].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `n19${hex}`
}

export function googleEventBody(event: CalendarEvent, start: string): GoogleEventBody {
  const rule = rrule(event)
  const base = {
    id: googleEventId(start, event.key),
    summary: event.title,
    description: event.description,
    ...(rule ? { recurrence: [`RRULE:${rule}`] } : {}),
    reminders:
      event.alarmMinutes === null
        ? { useDefault: false }
        : { useDefault: false, overrides: [{ method: 'popup' as const, minutes: event.alarmMinutes }] },
  }
  if (event.time === null) {
    return { ...base, start: { date: event.date }, end: { date: addDays(event.date, 1) } }
  }
  const startMin = minutesOf(event.time)
  const endMin = startMin + event.minutes
  const clock = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00`
  return {
    ...base,
    start: { dateTime: `${event.date}T${clock(startMin)}`, timeZone: 'Asia/Seoul' },
    end: { dateTime: `${addDays(event.date, Math.floor(endMin / 1440))}T${clock(endMin)}`, timeZone: 'Asia/Seoul' },
  }
}

export const GOOGLE_AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth'
/** 일정을 만들고 고치는 권한만. 다른 구글 정보는 받지 않는다. */
export const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events'
export const GOOGLE_EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'

/**
 * 구글 동의 화면 주소. 토큰은 주소의 `#access_token=…` 으로 돌아오고(브라우저에서만 쓰는 방식),
 * 한 시간 뒤 스스로 끝난다 — 서버에도 기기에도 저장하지 않는다.
 */
export function googleAuthorizeUrl(clientId: string, redirectUri: string, state: string): string {
  const url = new URL(GOOGLE_AUTHORIZE)
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'token',
    scope: GOOGLE_CALENDAR_SCOPE,
    state,
  }).toString()
  return url.toString()
}

export interface GoogleCallback {
  token: string | null
  state: string | null
  error: string | null
}

/** 주소의 `#access_token=…&state=…` · `#error=…&state=…` 를 읽는다. 구글에서 돌아온 게 아니면 null. */
export function readGoogleCallback(hash: string): GoogleCallback | null {
  const text = hash.startsWith('#') ? hash.slice(1) : hash
  if (text.startsWith('/')) return null // 앱의 화면 주소(`#/home`)
  const params = new URLSearchParams(text)
  if (!params.has('state') || (!params.has('access_token') && !params.has('error'))) return null
  return { token: params.get('access_token'), state: params.get('state'), error: params.get('error') }
}

/** 동의 화면에 다녀오는 동안 sessionStorage 에 두는 것. */
export interface PendingCalendar {
  provider: CalendarProvider
  state: string
  /** `free-50` — 돌아와서 어느 종목의 블록을 넣을지. */
  event: string
}
export const CALENDAR_PENDING_KEY = 'nineteen-calendar-pending'

export function parsePending(value: unknown): PendingCalendar | null {
  if (typeof value !== 'object' || value === null) return null
  const v = value as Record<string, unknown>
  if ((v.provider !== 'naver' && v.provider !== 'google') || typeof v.state !== 'string' || !v.state || typeof v.event !== 'string') return null
  return { provider: v.provider, state: v.state, event: v.event }
}
