import { describe, expect, test } from 'bun:test'
import {
  blockEvents,
  defaultSettings,
  googleLink,
  icsStamp,
  icsText,
  mobilityDay,
  nextMonday,
  parseSettings,
  settingsProblem,
  type TrainingSettings,
  weekRows,
} from './calendar'
import { addDays, weekdayIndex } from './dates'
import { drylandProgram } from './dryland'
import { swimNote } from './swimnote'

const TODAY = '2026-12-11' // 금
const settings: TrainingSettings = {
  gear: { bar: false, band: true },
  swimDays: [1, 3, 6],
  swimTime: '07:00',
  dryDays: [2, 4],
  dryTime: '20:30',
  start: '2026-12-14', // 월
}
const program = drylandProgram({ stroke: 'free', focus: 'endurance', weakStroke: null, gear: settings.gear, perWeek: 2 })
const note = swimNote('free', 'endurance', null)
const events = blockEvents({ settings, program, note, eventLabel: '자유형 50m' })
const byKey = (key: string) => events.find((e) => e.key === key)!

describe('날짜', () => {
  test('addDays · weekdayIndex 는 달과 해를 넘는다', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
    expect(weekdayIndex('2026-12-14')).toBe(1)
  })

  test('nextMonday — 월요일이면 다음 주', () => {
    expect(nextMonday(TODAY)).toBe('2026-12-14')
    expect(nextMonday('2026-12-14')).toBe('2026-12-21')
    expect(nextMonday('2026-12-13')).toBe('2026-12-14')
  })
})

describe('settingsProblem', () => {
  test('바른 설정은 통과', () => expect(settingsProblem(settings, TODAY)).toBeNull())
  test('수영 요일은 필수', () => expect(settingsProblem({ ...settings, swimDays: [] }, TODAY)).toContain('수영하는 요일'))
  test('지상훈련은 둘이나 셋', () => {
    expect(settingsProblem({ ...settings, dryDays: [2] }, TODAY)).toContain('둘이나 셋')
    expect(settingsProblem({ ...settings, dryDays: [0, 2, 4, 5] }, TODAY)).toContain('둘이나 셋')
  })
  test('지난 날에서 시작하지 못한다', () => expect(settingsProblem({ ...settings, start: '2026-12-10' }, TODAY)).toContain('오늘부터'))
  test('수영하는 날의 지상훈련은 수영 뒤', () => {
    expect(settingsProblem({ ...settings, dryDays: [1, 4], dryTime: '06:00' }, TODAY)).toContain('수영 뒤')
    expect(settingsProblem({ ...settings, dryDays: [1, 4], dryTime: '07:30' }, TODAY)).toContain('수영 뒤')
    expect(settingsProblem({ ...settings, dryDays: [1, 4], dryTime: '08:00' }, TODAY)).toBeNull()
    expect(settingsProblem({ ...settings, dryTime: '06:00' }, TODAY)).toBeNull()
  })
  test('처음 값은 수영 요일만 비어 있다', () => {
    expect(settingsProblem(defaultSettings(TODAY), TODAY)).toContain('수영하는 요일')
    expect(settingsProblem({ ...defaultSettings(TODAY), swimDays: [1] }, TODAY)).toBeNull()
  })
})

describe('parseSettings', () => {
  test('저장했다 읽으면 같다', () => expect(parseSettings(JSON.parse(JSON.stringify(settings)))).toEqual(settings))
  test('모양이 다르면 버린다', () => {
    expect(parseSettings(null)).toBeNull()
    expect(parseSettings({ ...settings, gear: null })).toBeNull()
    expect(parseSettings({ ...settings, swimDays: [7] })).toBeNull()
    expect(parseSettings({ ...settings, dryTime: '25:00' })).toBeNull()
  })
})

describe('blockEvents', () => {
  test('지상훈련 둘 · 가동성 · 수영 · 다시 만들기', () => {
    expect(events.map((e) => e.key)).toEqual(['dry-A', 'dry-B', 'mobility', 'swim', 'renew'])
  })

  test('지상훈련은 고른 요일에 4번', () => {
    expect(byKey('dry-A')).toMatchObject({ date: '2026-12-15', days: [2], count: 4, time: '20:30' })
    expect(byKey('dry-B')).toMatchObject({ date: '2026-12-17', days: [4], count: 4 })
  })

  test('수영 코멘트는 수영하는 요일 전부 — 요일 수 × 4번', () => {
    expect(byKey('swim')).toMatchObject({ date: '2026-12-14', days: [1, 3, 6], count: 12, time: '07:00' })
    expect(byKey('swim').description).toContain('① ')
  })

  test('가동성은 지상훈련 없는 날', () => {
    expect(mobilityDay([2, 4])).toBe(5)
    expect(mobilityDay([5, 0, 3])).toBe(6)
    expect(byKey('mobility').date).toBe('2026-12-18')
  })

  test('시작일이 주 중간이면 첫 일정은 그 뒤 첫 요일', () => {
    const mid = blockEvents({ settings: { ...settings, start: '2026-12-16' }, program, note, eventLabel: '자유형 50m' })
    expect(mid.find((e) => e.key === 'dry-A')!.date).toBe('2026-12-22')
    expect(mid.find((e) => e.key === 'dry-B')!.date).toBe('2026-12-17')
    expect(mid.find((e) => e.key === 'swim')!.date).toBe('2026-12-16')
  })

  test('마지막 날에 다시 만들기 알림 — 종일', () => {
    expect(byKey('renew')).toMatchObject({ date: '2027-01-10', time: null, days: [] })
  })

  test('제목에 블록 시작일이 든다', () => {
    for (const e of events) expect(e.title).toContain('[나인틴 12/14~]')
  })

  test('설명에 요령과 주의가 들고, 링크용에는 요령이 빠진다', () => {
    const a = byKey('dry-A')
    expect(a.description).toContain('아픈 동작은 뺍니다')
    expect(a.description.length).toBeGreaterThan(a.brief.length)
    expect(a.brief).toContain('1. ')
  })

  test('주 3회면 지상훈련 셋', () => {
    const three = { ...settings, dryDays: [2, 4, 0] }
    const p3 = drylandProgram({ stroke: 'free', focus: null, weakStroke: null, gear: settings.gear, perWeek: 3 })
    const list = blockEvents({ settings: three, program: p3, note, eventLabel: '자유형 50m' })
    expect(list.filter((e) => e.key.startsWith('dry-')).map((e) => e.days[0])).toEqual([2, 4, 0])
  })
})

describe('weekRows', () => {
  test('월요일부터 일곱 줄', () => {
    const rows = weekRows(settings, program)
    expect(rows.map((r) => r.day)).toEqual([1, 2, 3, 4, 5, 6, 0])
    expect(rows[0]!.items).toEqual(['수영 07:00'])
    expect(rows[1]!.items[0]).toContain('지상훈련')
    expect(rows[4]!.items).toEqual(['가동성 20:30'])
    expect(rows[6]!.items).toEqual([])
  })
})

describe('icsText', () => {
  const text = icsText(events, settings.start, '20261211T000000Z')
  const unfolded = text.replaceAll('\r\n ', '')

  test('줄 끝은 CRLF 이고 캘린더 하나에 일정 다섯', () => {
    expect(text.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(text.replaceAll('\r\n', '')).not.toContain('\n')
    expect(unfolded.match(/BEGIN:VEVENT/g)).toHaveLength(5)
  })

  test('한 줄은 75옥텟을 넘지 않는다 — 한글은 3옥텟', () => {
    const bytes = new TextEncoder()
    for (const line of text.split('\r\n')) expect(bytes.encode(line).length).toBeLessThanOrEqual(75)
  })

  test('접었다 펴면 글자가 깨지지 않는다', () => {
    expect(unfolded).toContain('SUMMARY:💪 [나인틴 12/14~] 지상훈련 · 상체 · 코어')
    expect(unfolded).not.toContain('�')
  })

  test('한국 시간 · 주간 반복 · 4주로 끝난다', () => {
    expect(unfolded).toContain('DTSTART;TZID=Asia/Seoul:20261215T203000')
    expect(unfolded).toContain('DTEND;TZID=Asia/Seoul:20261215T210000')
    expect(unfolded).toContain('RRULE:FREQ=WEEKLY;BYDAY=TU;COUNT=4')
    expect(unfolded).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,WE,SA;COUNT=12')
    expect(unfolded).toContain('BEGIN:VTIMEZONE')
  })

  test('종일 일정은 날짜만', () => {
    expect(unfolded).toContain('DTSTART;VALUE=DATE:20270110')
    expect(unfolded).toContain('DTEND;VALUE=DATE:20270111')
  })

  test('쉼표 · 줄바꿈을 이스케이프한다', () => {
    const description = unfolded.split('\r\n').find((l) => l.startsWith('DESCRIPTION:지상훈련'))!
    expect(description).toContain('\\n')
    expect(description).not.toMatch(/[^\\],/)
  })

  test('UID 는 블록 시작일과 일정 이름 — 다시 받아도 같다', () => {
    expect(unfolded).toContain('UID:nineteen-20261214-dry-A@nineteen-masters-swim')
    expect(icsText(events, settings.start, '20261211T000000Z')).toBe(text)
  })

  test('자정을 넘는 일정은 끝 날짜가 넘어간다', () => {
    const late = blockEvents({ settings: { ...settings, dryTime: '23:45' }, program, note, eventLabel: '자유형 50m' })
    expect(icsText(late, settings.start, 'X').replaceAll('\r\n ', '')).toContain('DTEND;TZID=Asia/Seoul:20261216T001500')
  })

  test('icsStamp', () => expect(icsStamp(new Date(Date.UTC(2026, 11, 11, 1, 2, 3)))).toBe('20261211T010203Z'))
})

describe('googleLink', () => {
  test('반복 규칙과 한국 시간이 든다', () => {
    const url = new URL(googleLink(byKey('dry-A')))
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render')
    expect(url.searchParams.get('action')).toBe('TEMPLATE')
    expect(url.searchParams.get('dates')).toBe('20261215T203000/20261215T210000')
    expect(url.searchParams.get('ctz')).toBe('Asia/Seoul')
    expect(url.searchParams.get('recur')).toBe('RRULE:FREQ=WEEKLY;BYDAY=TU;COUNT=4')
    expect(url.searchParams.get('text')).toContain('지상훈련')
  })

  test('종일 일정은 날짜만, 반복 없음', () => {
    const url = new URL(googleLink(byKey('renew')))
    expect(url.searchParams.get('dates')).toBe('20270110/20270111')
    expect(url.searchParams.has('recur')).toBe(false)
  })

  test('주소가 너무 길지 않다', () => {
    for (const e of events) expect(googleLink(e).length).toBeLessThan(4000)
  })
})
