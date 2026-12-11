/**
 * 지상훈련 4주 블록 — 순수 함수만.
 *
 * 세트를 통째로 여러 벌 써 두지 않는다. 한 번의 훈련을 **자리(slot)**로 짜고, 자리마다
 * 장비별 대체 동작을 둔다. 맨몸은 언제나 되고, 철봉 · 밴드는 가진 사람만 켠다.
 * 장비가 바꾸는 것은 주로 "당기기" 자리다 — 수영에 가장 중요한데 맨몸으로는 제대로 하기 어렵다.
 *
 * 무엇을 늘릴지는 **기록으로 본 진단**(`priority.ts`)이 정한다. 고른 종목의 영법은 영법별 동작
 * 하나를 정한다. 공식만 쓴다(ADR-0001) — 같은 입력이면 언제나 같은 블록이 나온다.
 *
 * 동작 · 반복 수 · 강조 매핑은 세트 공식(FORMULA)처럼 **잠정값**이다. 코치와 정한다(PRD-0001 §11-1).
 * 건강 문진은 받지 않는다 — 화면과 일정 설명이 "아프면 뺀다"를 항상 함께 적는다.
 */
import type { FindingKind } from './priority'
import { STROKE_LABEL, type Stroke } from './types'

export type SwimStroke = Exclude<Stroke, 'im'>

export interface Gear {
  /** 철봉 */
  bar: boolean
  /** 밴드(롱밴드) */
  band: boolean
}

type Need = 'none' | 'bar' | 'band'

export interface Move {
  name: string
  /** [1~2주, 3~4주]. 같으면 한 번만 적는다. */
  dose: readonly [string, string]
  /** 한 줄 요령. 이게 없으면 동작 이름만 남는다. */
  cue: string
}

interface Option extends Move {
  need: Need
}

const m = (need: Need, name: string, early: string, late: string, cue: string): Option => ({
  need,
  name,
  dose: [early, late],
  cue,
})

/**
 * 자리마다 앞에서부터 고른다 — 가진 장비로 할 수 있는 첫 번째 동작.
 * 정체(plateau)면 두 번째를 고른다: 같은 자리를 다른 자극으로.
 */
const SLOTS = {
  /** 당기기 ① — 캐치 · 풀의 힘 */
  pull: [
    m('bar', '턱걸이', '3세트 × 3~5회', '4세트 × 3~5회', '못 올라가면 뛰어올라 5초에 걸쳐 내려오기만 합니다.'),
    m('band', '밴드 스트레이트암 풀다운', '3세트 × 12회', '3세트 × 15회', '팔꿈치를 편 채 허벅지까지. 물을 잡아 누르는 느낌으로.'),
    m('none', '엎드려 풀다운 (Y → W)', '3세트 × 12회', '3세트 × 15회', '엎드려 팔을 Y 로 뻗었다가 팔꿈치를 옆구리로 당깁니다. 날개뼈를 모으세요.'),
    m('none', '슈퍼맨 수영', '3세트 × 20초', '3세트 × 30초', '엎드려 가슴을 살짝 든 채 자유형 팔 동작을 천천히.'),
  ],
  /** 당기기 ② — 버티는 힘 */
  pullHold: [
    m('band', '밴드 스윔 시뮬레이션', '3세트 × 30초', '3세트 × 40초', '허리를 숙이고 내 영법의 팔 동작을 레이스 템포로.'),
    m('bar', '철봉 매달리기', '3세트 × 20초', '3세트 × 30초', '어깨를 귀에서 멀리. 몸이 흔들리지 않게 배에 힘을 줍니다.'),
    m('none', '슈퍼맨 수영', '3세트 × 30초', '3세트 × 40초', '엎드려 가슴을 살짝 든 채 자유형 팔 동작을 천천히.'),
    m('none', '엎드려 풀다운 (Y → W)', '3세트 × 15회', '3세트 × 20회', '엎드려 팔을 Y 로 뻗었다가 팔꿈치를 옆구리로 당깁니다.'),
  ],
  push: [
    m('none', '푸시업', '3세트 × 8~12회', '3세트 × 10~15회', '몸을 일자로. 힘들면 무릎을 대고 합니다.'),
    m('none', '템포 푸시업', '3세트 × 6~8회', '3세트 × 8~10회', '3초에 걸쳐 내려가고 한 번에 올라옵니다.'),
  ],
  /** 코어 ① — 스트림라인 */
  core: [
    m('none', '할로우 홀드', '3세트 × 20초', '3세트 × 30초', '허리를 바닥에 붙인 채 팔과 다리를 뻗습니다. 스트림라인을 누워서 만드는 동작.'),
    m('none', '사이드 플랭크', '3세트 × 30초 (양쪽)', '3세트 × 40초 (양쪽)', '엉덩이가 뒤로 빠지지 않게 일자로.'),
  ],
  /** 코어 ② — 흔들리지 않기 */
  coreSteady: [
    m('bar', '철봉 무릎 올리기', '3세트 × 8회', '3세트 × 10회', '반동 없이 무릎을 가슴으로. 내릴 때 천천히.'),
    m('band', '밴드 팔로프 프레스', '3세트 × 10회 (양쪽)', '3세트 × 12회 (양쪽)', '밴드가 당겨도 몸통이 돌아가지 않게 앞으로만 밉니다.'),
    m('none', '데드버그', '3세트 × 10회 (양쪽)', '3세트 × 12회 (양쪽)', '허리를 바닥에 붙인 채 반대쪽 팔과 다리를 천천히 뻗습니다.'),
    m('none', '버드독', '3세트 × 10회 (양쪽)', '3세트 × 12회 (양쪽)', '네 발 자세에서 반대쪽 팔과 다리를 뻗고 2초 멈춥니다.'),
  ],
  /** 하체 파워 — 스타트 · 턴 */
  jump: [
    m('none', '스쿼트 점프', '3세트 × 6회', '4세트 × 6회', '조용히 착지합니다. 소리가 크면 높이를 낮추세요.'),
    m('none', '스케이터 점프', '3세트 × 8회 (양쪽)', '4세트 × 8회 (양쪽)', '옆으로 뛰어 한 발로 받고 1초 멈춥니다.'),
  ],
  legs: [
    m('none', '리버스 런지', '3세트 × 10회 (양쪽)', '3세트 × 12회 (양쪽)', '뒤로 한 발 딛고 앞 무릎이 발끝 방향을 보게.'),
    m('none', '한 발 글루트 브리지', '3세트 × 10회 (양쪽)', '3세트 × 12회 (양쪽)', '골반이 기울지 않게 엉덩이로 밀어 올립니다.'),
  ],
  /** 어깨 보호 — 기록이 아니라 훈련을 계속하기 위한 자리 */
  shoulder: [
    m('band', '밴드 외회전', '2세트 × 15회 (양쪽)', '3세트 × 15회 (양쪽)', '팔꿈치를 옆구리에 붙이고 아래팔만 바깥으로. 어깨가 으쓱하면 안 됩니다.'),
    m('none', 'Y-T-W 레이즈', '2세트 × 각 8회', '3세트 × 각 8회', '엎드려 팔을 Y · T · W 모양으로 들어 올립니다. 목에 힘을 빼세요.'),
    m('none', '벽 천사', '2세트 × 10회', '3세트 × 10회', '등과 팔을 벽에 붙인 채 팔을 위아래로 밉니다.'),
  ],
} as const satisfies Record<string, readonly Option[]>

type Slot = keyof typeof SLOTS

/** 영법별 동작 하나. 장비가 필요 없는 것만 둔다 — 어느 회원에게나 나간다. */
const STROKE_MOVES: Record<SwimStroke, Move> = {
  free: {
    name: '사이드 플랭크 로테이션',
    dose: ['2세트 × 8회 (양쪽)', '3세트 × 8회 (양쪽)'],
    cue: '자유형의 몸통 회전입니다. 위쪽 팔을 몸 아래로 넣었다가 천장으로 폅니다.',
  },
  back: {
    name: '힙 브리지 홀드',
    dose: ['3세트 × 20초', '3세트 × 30초'],
    cue: '배영에서 엉덩이가 가라앉지 않게 하는 힘입니다. 어깨부터 무릎까지 일자로.',
  },
  breast: {
    name: '개구리 자세 스트레칭',
    dose: ['2세트 × 30초', '2세트 × 45초'],
    cue: '평영 킥의 고관절 범위입니다. 아프지 않은 데까지만 벌리고 숨을 내쉽니다.',
  },
  fly: {
    name: '슈퍼맨 홀드',
    dose: ['3세트 × 15초', '3세트 × 20초'],
    cue: '접영 리커버리에서 가슴을 드는 힘입니다. 허리가 아니라 등 위쪽으로 듭니다.',
  },
}

/** 진단이 늘리는 동작. 정체는 더하지 않고 자리마다 다른 동작으로 바꾼다. */
const EXTRA: Record<Exclude<FindingKind, 'plateau' | 'balance'>, { upper: Move; lower: Move }> = {
  endurance: {
    upper: {
      name: '플랭크 어깨 터치',
      dose: ['3세트 × 20회', '3세트 × 30회'],
      cue: '후반에 허리가 꺼지지 않게 하는 힘입니다. 골반이 좌우로 흔들리지 않게.',
    },
    lower: {
      name: '누워서 플러터 킥',
      dose: ['3세트 × 30초', '3세트 × 40초'],
      cue: '허리를 바닥에 붙이고 작게 찹니다. 마지막 25m 의 킥입니다.',
    },
  },
  speed: {
    upper: {
      name: '빠른 푸시업',
      dose: ['3세트 × 5회', '4세트 × 5회'],
      cue: '천천히 내려가 올라올 때만 최대한 빠르게. 세트 사이 1분은 쉽니다.',
    },
    lower: {
      name: '제자리 멀리뛰기',
      dose: ['3세트 × 3회', '4세트 × 3회'],
      cue: '스타트와 턴의 한 번 미는 힘입니다. 한 번 뛸 때마다 자세를 다시 잡습니다.',
    },
  },
}

export const EMPHASIS_LABEL: Record<FindingKind | 'base', string> = {
  endurance: '후반 버티기',
  speed: '최고 속도',
  plateau: '자극 바꾸기',
  balance: '약한 영법',
  base: '기본 구성',
}

const EMPHASIS_WHY: Record<FindingKind | 'base', string> = {
  endurance: '후반에 느려지는 편이라 코어와 킥을 버티는 동작을 더했습니다.',
  speed: '후반은 버티고 있어 한 번에 세게 미는 동작을 더했습니다.',
  plateau: '기록이 한동안 그대로라 자리마다 평소와 다른 동작으로 바꿨습니다.',
  balance: '처지는 영법의 동작을 하나 더했습니다.',
  base: '기록으로 짚은 약점이 아직 없어 고르게 짰습니다.',
}

export type SessionKey = 'A' | 'B' | 'C' | 'mobility'

export interface DrylandSession {
  key: SessionKey
  title: string
  minutes: number
  /** 시작 전 한 줄(준비운동 · 하는 방법). */
  intro: string
  lines: Move[]
}

export interface DrylandInput {
  /** 고른 종목의 영법. */
  stroke: SwimStroke
  /** 기록으로 본 최우선 훈련. 없으면 기본 구성. */
  focus: FindingKind | null
  /** 영법 균형이 짚은 영법. focus 가 balance 일 때만 쓴다. */
  weakStroke: SwimStroke | null
  gear: Gear
  perWeek: 2 | 3
}

export interface DrylandProgram {
  emphasis: FindingKind | 'base'
  /** 왜 이렇게 짰는지 한 줄. */
  why: string
  /** 근력 · 파워. perWeek 개. */
  sessions: DrylandSession[]
  /** 주 1회 가동성 15분. */
  mobility: DrylandSession
}

const WARMUP = '준비: 팔 크게 돌리기 · 제자리 걷기 3분'

const MOBILITY: DrylandSession = {
  key: 'mobility',
  title: '가동성',
  minutes: 15,
  intro: '숨을 참지 않고 천천히. 아픈 데까지 누르지 않습니다.',
  lines: [
    { name: '누워서 몸통 열기 (오픈북)', dose: ['10회 (양쪽)', '10회 (양쪽)'], cue: '옆으로 누워 위쪽 팔을 반대편 바닥으로 엽니다. 등 위쪽이 돌아가야 합니다.' },
    { name: '벽 짚고 가슴 내리기', dose: ['1분', '1분'], cue: '두 손을 벽에 짚고 가슴을 바닥 쪽으로. 팔을 머리 위로 넘기는 범위입니다.' },
    { name: '벽 스트림라인', dose: ['1분', '1분'], cue: '등을 벽에 대고 두 팔을 귀 뒤로 포갭니다. 허리가 뜨지 않게.' },
    { name: '무릎 꿇고 발등 펴기', dose: ['1분', '1분'], cue: '킥의 발목 범위입니다. 통증 없는 데까지만 앉습니다.' },
    { name: '고관절 앞쪽 늘리기', dose: ['30초 (양쪽)', '30초 (양쪽)'], cue: '한쪽 무릎을 꿇고 골반을 앞으로 밉니다. 허리를 꺾지 않습니다.' },
    { name: '90/90 고관절', dose: ['1분 (양쪽)', '1분 (양쪽)'], cue: '앉아서 두 다리를 90도로 접고 몸을 앞 다리 쪽으로 기울입니다.' },
  ],
}

function pick(slot: Slot, gear: Gear, alternate: boolean): Move {
  const able = (SLOTS[slot] as readonly Option[]).filter((o) => o.need === 'none' || gear[o.need])
  const chosen = able[alternate ? 1 : 0] ?? able[0]
  if (!chosen) throw new Error(`빈 자리: ${slot}`)
  return { name: chosen.name, dose: chosen.dose, cue: chosen.cue }
}

/** 한 훈련 안에 같은 동작이 두 번 나오지 않게 한다. */
function unique(lines: Move[]): Move[] {
  const seen = new Set<string>()
  return lines.filter((line) => (seen.has(line.name) ? false : (seen.add(line.name), true)))
}

export function drylandProgram(input: DrylandInput): DrylandProgram {
  const { gear, stroke } = input
  const emphasis: FindingKind | 'base' = input.focus ?? 'base'
  const alt = emphasis === 'plateau'
  const extra = emphasis === 'endurance' || emphasis === 'speed' ? EXTRA[emphasis] : null
  const weak = emphasis === 'balance' && input.weakStroke && input.weakStroke !== stroke ? input.weakStroke : null

  const upper: DrylandSession = {
    key: 'A',
    title: '상체 · 코어',
    minutes: 30,
    intro: WARMUP,
    lines: unique([
      pick('pull', gear, alt),
      pick('push', gear, alt),
      pick('core', gear, alt),
      pick('shoulder', gear, alt),
      ...(extra ? [extra.upper] : []),
      ...(weak ? [STROKE_MOVES[weak]] : []),
    ]),
  }
  const lower: DrylandSession = {
    key: 'B',
    title: '하체 · 파워',
    minutes: 30,
    intro: `${WARMUP}. 점프는 몸이 풀린 뒤 맨 먼저 합니다.`,
    lines: unique([
      pick('jump', gear, alt),
      ...(extra && emphasis === 'speed' ? [extra.lower] : []),
      pick('legs', gear, alt),
      pick('pullHold', gear, alt),
      pick('coreSteady', gear, alt),
      ...(extra && emphasis === 'endurance' ? [extra.lower] : []),
      STROKE_MOVES[stroke],
    ]),
  }
  const circuit: DrylandSession = {
    key: 'C',
    title: '전신 서킷',
    minutes: 25,
    intro: '아래를 쉬지 않고 이어서 한 바퀴. 바퀴 사이 1분 쉬고 3바퀴(3~4주는 4바퀴).',
    lines: [
      { name: '맨몸 스쿼트', dose: ['15회', '15회'], cue: '엉덩이를 뒤로 빼며 앉습니다.' },
      { name: '푸시업', dose: ['10회', '12회'], cue: '몸을 일자로. 힘들면 무릎을 대고 합니다.' },
      { name: '글루트 브리지', dose: ['15회', '15회'], cue: '엉덩이로 밀어 올리고 1초 멈춥니다.' },
      pickCircuitPull(gear),
      { name: '플랭크', dose: ['40초', '50초'], cue: '엉덩이가 솟거나 꺼지지 않게.' },
    ],
  }

  return {
    emphasis,
    why:
      weak !== null
        ? `${STROKE_LABEL[weak]}이 처져 있어 그 영법의 동작을 하나 더했습니다.`
        : emphasis === 'balance'
          ? EMPHASIS_WHY.base
          : EMPHASIS_WHY[emphasis],
    sessions: input.perWeek === 3 ? [upper, lower, circuit] : [upper, lower],
    mobility: MOBILITY,
  }
}

function pickCircuitPull(gear: Gear): Move {
  if (gear.band) return { name: '밴드 스트레이트암 풀다운', dose: ['12회', '15회'], cue: '팔꿈치를 편 채 허벅지까지.' }
  if (gear.bar) return { name: '철봉 매달리기', dose: ['20초', '30초'], cue: '어깨를 귀에서 멀리.' }
  return { name: '엎드려 풀다운 (Y → W)', dose: ['12회', '15회'], cue: '날개뼈를 모으며 팔꿈치를 옆구리로.' }
}

/** `3세트 × 12회 → 3~4주 3세트 × 15회`. 두 구간이 같으면 한 번만. */
export function doseLabel(move: Move): string {
  const [early, late] = move.dose
  return early === late ? early : `${early} → 3~4주 ${late}`
}

/** 카탈로그 전체 — 코치 검수와 테스트가 본다. */
export function allMoves(): Move[] {
  const slots = (Object.values(SLOTS) as (readonly Option[])[]).flat()
  const extras = Object.values(EXTRA).flatMap((e) => [e.upper, e.lower])
  return [...slots, ...Object.values(STROKE_MOVES), ...extras, ...MOBILITY.lines]
}
