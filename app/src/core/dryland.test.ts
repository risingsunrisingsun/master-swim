import { describe, expect, test } from 'bun:test'
import { allMoves, doseLabel, drylandProgram, type DrylandInput } from './dryland'
import type { FindingKind } from './priority'

const base: DrylandInput = { stroke: 'free', focus: null, weakStroke: null, gear: { bar: false, band: false }, perWeek: 2 }
const names = (input: DrylandInput) => drylandProgram(input).sessions.map((s) => s.lines.map((l) => l.name))

describe('drylandProgram', () => {
  test('맨몸만으로도 모든 자리가 찬다', () => {
    const program = drylandProgram(base)
    expect(program.sessions.map((s) => s.key)).toEqual(['A', 'B'])
    for (const s of program.sessions) expect(s.lines.length).toBeGreaterThanOrEqual(4)
    expect(names(base).flat().some((n) => n.includes('밴드') || n.includes('철봉') || n === '턱걸이')).toBe(false)
  })

  test('주 3회면 전신 서킷이 붙는다', () => {
    expect(drylandProgram({ ...base, perWeek: 3 }).sessions.map((s) => s.key)).toEqual(['A', 'B', 'C'])
  })

  test('장비는 당기기 자리를 바꾼다', () => {
    expect(names({ ...base, gear: { bar: true, band: false } })[0]).toContain('턱걸이')
    expect(names({ ...base, gear: { bar: false, band: true } })[0]).toContain('밴드 스트레이트암 풀다운')
    const both = names({ ...base, gear: { bar: true, band: true } })
    expect(both[0]).toContain('턱걸이')
    expect(both[0]).toContain('밴드 외회전')
    expect(both[1]).toContain('밴드 스윔 시뮬레이션')
  })

  test('진단이 동작을 더하고, 정체는 더하지 않고 바꾼다', () => {
    expect(names({ ...base, focus: 'endurance' })[1]).toContain('누워서 플러터 킥')
    expect(names({ ...base, focus: 'speed' })[1]).toContain('제자리 멀리뛰기')
    const plain = names(base)
    const plateau = names({ ...base, focus: 'plateau' })
    expect(plateau[0]!.length).toBe(plain[0]!.length)
    expect(plateau[0]).not.toEqual(plain[0])
  })

  test('영법 균형은 처지는 영법의 동작을 더한다 — 고른 영법과 같으면 더하지 않는다', () => {
    expect(names({ ...base, focus: 'balance', weakStroke: 'breast' })[0]).toContain('개구리 자세 스트레칭')
    const same = drylandProgram({ ...base, focus: 'balance', weakStroke: 'free' })
    expect(same.sessions[0]!.lines.length).toBe(drylandProgram(base).sessions[0]!.lines.length)
  })

  test('한 훈련 안에 같은 동작이 두 번 나오지 않는다 — 모든 조합', () => {
    const focuses: (FindingKind | null)[] = [null, 'endurance', 'speed', 'plateau', 'balance']
    for (const stroke of ['free', 'back', 'breast', 'fly'] as const)
      for (const focus of focuses)
        for (const bar of [false, true])
          for (const band of [false, true])
            for (const s of drylandProgram({ stroke, focus, weakStroke: 'fly', gear: { bar, band }, perWeek: 3 }).sessions) {
              const list = s.lines.map((l) => l.name)
              expect(new Set(list).size).toBe(list.length)
              expect(list.length).toBeLessThanOrEqual(7)
            }
  })

  test('같은 입력이면 같은 블록', () => {
    expect(drylandProgram(base)).toEqual(drylandProgram(base))
  })
})

describe('카탈로그', () => {
  test('모든 동작에 반복 수와 요령이 있다', () => {
    for (const move of allMoves()) {
      expect(move.name).not.toBe('')
      expect(move.dose[0]).not.toBe('')
      expect(move.dose[1]).not.toBe('')
      expect(move.cue.length).toBeGreaterThan(5)
    }
  })

  test('숨을 참으라는 말이 없다', () => {
    for (const move of allMoves()) expect(`${move.name} ${move.cue}`).not.toMatch(/무호흡|숨을 참/)
  })

  test('doseLabel 은 두 구간이 같으면 한 번만 적는다', () => {
    expect(doseLabel({ name: 'x', dose: ['1분', '1분'], cue: '' })).toBe('1분')
    expect(doseLabel({ name: 'x', dose: ['3세트 × 6회', '4세트 × 6회'], cue: '' })).toBe('3세트 × 6회 → 3~4주 4세트 × 6회')
  })
})
