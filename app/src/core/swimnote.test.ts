import { describe, expect, test } from 'bun:test'
import { swimNote } from './swimnote'

describe('swimNote', () => {
  test('언제나 세 줄 — 진단이 없어도', () => {
    const note = swimNote('free', null, null)
    expect(note.lines).toHaveLength(3)
    expect(note.tail).toBeNull()
  })

  test('영법이 앞의 두 줄을, 진단이 셋째 줄을 정한다', () => {
    const free = swimNote('free', 'endurance', null)
    const fly = swimNote('fly', 'endurance', null)
    expect(free.lines[1]).not.toBe(fly.lines[1])
    expect(free.lines[2]).toBe(fly.lines[2])
    expect(swimNote('free', 'speed', null).lines[2]).not.toBe(free.lines[2])
  })

  test('평영은 벽에서 돌핀킥 3번을 시키지 않는다', () => {
    expect(swimNote('breast', null, null).lines[0]).not.toContain('돌핀킥 3번')
  })

  test('영법 균형이 최우선이면 셋째 줄이 그 영법을 가리킨다', () => {
    const note = swimNote('free', 'balance', 'breast')
    expect(note.lines[2]).toContain('평영')
    expect(note.tail).toBeNull()
  })

  test('다른 진단이 최우선이면 처지는 영법은 꼬리 한 줄로만', () => {
    const note = swimNote('free', 'speed', 'breast')
    expect(note.lines[2]).not.toContain('평영')
    expect(note.tail).toContain('평영')
  })

  test('처지는 영법이 고른 영법이면 따로 말하지 않는다', () => {
    expect(swimNote('free', 'balance', 'free').lines[2]).toBe(swimNote('free', null, null).lines[2])
    expect(swimNote('free', 'speed', 'free').tail).toBeNull()
  })

  test('숨을 참으라는 말이 없다', () => {
    for (const stroke of ['free', 'back', 'breast', 'fly'] as const)
      for (const focus of [null, 'endurance', 'speed', 'plateau', 'balance'] as const)
        expect(swimNote(stroke, focus, 'fly').lines.join(' ')).not.toMatch(/무호흡|숨을 참/)
  })
})
