/**
 * 수영 코멘트 — 강습에서 지킬 것 세 줄. 순수 함수만.
 *
 * 회원 대부분은 강습을 받는다. 세트를 바꿀 수 없으니 "강습은 그대로, 이것만 지키기"로 적는다.
 * 두 줄은 영법의 기본이고, 한 줄은 기록으로 본 진단(`priority.ts`)에서 온다.
 *
 * **숨을 참거나 줄이라고 적지 않는다**(CONTEXT.md — 저호흡은 처방하지 않는다).
 * 문구는 잠정값이다. 코치와 정한다(PRD-0001 §11-1).
 */
import type { SwimStroke } from './dryland'
import type { FindingKind } from './priority'
import { STROKE_LABEL } from './types'

export interface SwimNote {
  /** 언제나 셋. */
  lines: [string, string, string]
  /** 고른 종목과 다른 영법이 처져 있을 때 덧붙이는 한 줄. */
  tail: string | null
}

const WALL: Record<SwimStroke, string> = {
  free: '모든 벽에서 스트림라인을 잡고 돌핀킥 3번 뒤에 첫 스트로크',
  back: '모든 벽에서 스트림라인을 잡고 돌핀킥 3번 뒤에 첫 스트로크',
  fly: '모든 벽에서 스트림라인을 잡고 돌핀킥 3번 뒤에 첫 스트로크',
  breast: '모든 벽에서 스트림라인을 잡고 물속 동작 한 번을 끝까지 민 뒤에 올라오기',
}

const FORM: Record<SwimStroke, string> = {
  free: '킥은 작게 — 엉덩이에서 시작하고 발이 수면을 때리지 않게',
  back: '머리는 고정하고 엉덩이를 수면 가까이 — 시선은 천장',
  breast: '킥 뒤에 몸을 쭉 편 채 하나를 세고 다음 동작',
  fly: '머리가 팔보다 먼저 입수 — 호흡은 턱을 수면에 붙여 낮게',
}

const FOCUS: Record<Exclude<FindingKind, 'balance'> | 'base', string> = {
  endurance: '세트의 마지막 25m 에서도 킥을 줄이지 않기 — 쉬운 구간에서는 25m 스트로크 수를 세기',
  speed: '강습 중 25m 하나는 전력으로 — 벽을 차는 순간부터 15m 까지',
  plateau: '강습 마지막 세트 하나는 평소보다 한 단계 세게',
  base: '쉬운 구간에서 25m 스트로크 수를 세어 기억하기',
}

const weakLine = (stroke: SwimStroke): string => `쉬운 구간 50m 는 ${STROKE_LABEL[stroke]} 드릴로 바꿔 하기`

export function swimNote(stroke: SwimStroke, focus: FindingKind | null, weakStroke: SwimStroke | null): SwimNote {
  const weak = weakStroke && weakStroke !== stroke ? weakStroke : null
  const third = focus === 'balance' ? (weak ? weakLine(weak) : FOCUS.base) : FOCUS[focus ?? 'base']
  return {
    lines: [WALL[stroke], FORM[stroke], third],
    tail: weak && focus !== 'balance' ? `${STROKE_LABEL[weak]}이 처져 있습니다. 여유가 되면 ${weakLine(weak)}.` : null,
  }
}
