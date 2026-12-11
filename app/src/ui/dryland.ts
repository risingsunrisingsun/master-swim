/**
 * 지상훈련 · 캘린더 화면 — 세트 탭 안쪽.
 *
 * 순서는 회원이 하는 순서다: 장비와 요일을 고르고 → 4주 블록을 보고 → 캘린더에 넣는다.
 * 동작과 문구가 코치 검수 전의 잠정값이라는 것을 숨기지 않는다(세트 화면과 같은 처지).
 */
import {
  blockTag,
  BLOCK_WEEKS,
  type CalendarEvent,
  googleLink,
  type TrainingSettings,
  WEEK_ORDER,
  WEEKDAY_LABEL,
  type WeekRow,
} from '../core/calendar'
import { longDateLabel } from '../core/dates'
import { doseLabel, type DrylandProgram, type DrylandSession, EMPHASIS_LABEL } from '../core/dryland'
import type { SwimNote } from '../core/swimnote'
import { eventKey, eventLabel } from '../core/time'
import type { SwimEvent } from '../core/types'
import { errorHtml, esc } from './views'

export interface DrylandBlock {
  program: DrylandProgram
  note: SwimNote
  rows: WeekRow[]
  events: CalendarEvent[]
}

export interface DrylandView {
  event: SwimEvent
  /** 폼에 채울 값 — 저장된 것, 없으면 처음 값. */
  settings: TrainingSettings
  /** 설정을 한 번 저장했고 지금도 쓸 수 있으면 블록이 있다. */
  block: DrylandBlock | null
  today: string
  error: string | null
}

function dayChips(name: string, chosen: readonly number[], label: string): string {
  const chips = WEEK_ORDER.map(
    (day) =>
      `<label class="day-chip"><input type="checkbox" name="${name}" value="${day}"${chosen.includes(day) ? ' checked' : ''} /><span>${WEEKDAY_LABEL[day]}</span></label>`,
  ).join('')
  return `<div class="day-chips" role="group" aria-label="${label}">${chips}</div>`
}

function formHtml(view: DrylandView): string {
  const s = view.settings
  const open = view.block === null || view.error !== null
  return `<details class="card goal-details"${open ? ' open' : ''}>
      <summary><h2>${view.block ? '장비 · 요일 바꾸기' : '장비와 요일 고르기'}</h2></summary>
      <form id="training-form" class="stack" novalidate>
        <input type="hidden" name="event" value="${eventKey(view.event)}" />
        <div class="field">
          <span class="label">가진 장비 <span class="muted">(없어도 됩니다 — 맨몸이 기본)</span></span>
          <div class="day-chips" role="group" aria-label="가진 장비">
            <label class="day-chip wide"><input type="checkbox" name="bar"${s.gear.bar ? ' checked' : ''} /><span>철봉</span></label>
            <label class="day-chip wide"><input type="checkbox" name="band"${s.gear.band ? ' checked' : ''} /><span>밴드</span></label>
          </div>
        </div>
        <div class="field">
          <span class="label">수영하는 요일</span>
          ${dayChips('swimDay', s.swimDays, '수영하는 요일')}
        </div>
        <div class="field">
          <label for="swim-time">수영 시작 시각</label>
          <input id="swim-time" name="swimTime" type="time" value="${esc(s.swimTime)}" required />
        </div>
        <div class="field">
          <span class="label">지상훈련 요일 <span class="muted">(둘이나 셋)</span></span>
          ${dayChips('dryDay', s.dryDays, '지상훈련 요일')}
        </div>
        <div class="field">
          <label for="dry-time">지상훈련 시각</label>
          <input id="dry-time" name="dryTime" type="time" value="${esc(s.dryTime)}" required />
        </div>
        <div class="field">
          <label for="block-start">시작일</label>
          <input id="block-start" name="start" type="date" min="${view.today}" value="${esc(s.start)}" required />
        </div>
        ${errorHtml(view.error)}
        <button class="button primary" type="submit">${view.block ? '다시 만들기' : `${BLOCK_WEEKS}주 계획 만들기`}</button>
        <p class="hint">이 설정은 이 기기에만 저장됩니다. 수영하는 날의 지상훈련은 수영 뒤 시각으로 잡습니다.</p>
      </form>
    </details>`
}

function sessionHtml(session: DrylandSession, when: string): string {
  const lines = session.lines
    .map(
      (line) => `<li>
        <p><strong>${esc(line.name)}</strong></p>
        <p class="small num">${esc(doseLabel(line))}</p>
        <p class="small muted">${esc(line.cue)}</p>
      </li>`,
    )
    .join('')
  return `<section class="card step-card">
      <div class="row baseline">
        <h2>${esc(session.title)}</h2>
        <span class="chip chip-formula">${session.minutes}분</span>
      </div>
      <p class="small muted">${esc(when)}</p>
      <p class="small">${esc(session.intro)}</p>
      <ul class="set-lines">${lines}</ul>
    </section>`
}

function weekHtml(rows: readonly WeekRow[]): string {
  const items = rows
    .map(
      (row) => `<li class="week-row${row.items.length ? '' : ' is-rest'}">
        <span class="week-day">${WEEKDAY_LABEL[row.day]}</span>
        <span>${row.items.length ? row.items.map(esc).join(' · ') : '쉬는 날'}</span>
      </li>`,
    )
    .join('')
  return `<section class="card">
      <h2>한 주</h2>
      <ul class="week-list">${items}</ul>
    </section>`
}

function noteHtml(note: SwimNote, settings: TrainingSettings): string {
  const days = settings.swimDays.map((d) => WEEKDAY_LABEL[d]).join(' · ')
  return `<section class="card step-card">
      <h2>수영 · 오늘 지킬 것</h2>
      <p class="small muted">${days} ${esc(settings.swimTime)} — 강습 내용은 그대로, 아래만 지킵니다.</p>
      <ol class="note-lines">${note.lines.map((line) => `<li>${esc(line)}</li>`).join('')}</ol>
      ${note.tail ? `<p class="small muted">${esc(note.tail)}</p>` : ''}
    </section>`
}

function calendarHtml(view: DrylandView, block: DrylandBlock): string {
  const tag = blockTag(view.settings.start)
  const links = block.events
    .map(
      (event) =>
        `<li><a class="button small-button" target="_blank" rel="noopener" href="${esc(googleLink(event))}">${esc(event.title.replace(`${tag} `, ''))}</a></li>`,
    )
    .join('')
  return `<section class="card stack">
      <h2>캘린더에 넣기</h2>
      <p class="small">${longDateLabel(view.settings.start)}부터 ${BLOCK_WEEKS}주. 일정 ${block.events.length}개가 주마다 반복되고 ${BLOCK_WEEKS}주 뒤에 스스로 끝납니다.</p>
      <button type="button" class="button primary" data-action="download-ics" data-event="${eventKey(view.event)}">캘린더 파일 받기 (.ics)</button>
      <p class="small muted">받은 파일을 열어 쓰는 캘린더에 넣습니다. 방법은 폰과 캘린더마다 조금씩 다릅니다.</p>
      <details class="calendar-help">
        <summary class="small">파일로 넣는 방법</summary>
        <ul class="small bullets">
          <li><strong>아이폰</strong> — 받은 파일을 열면 캘린더 앱이 전부 추가할지 묻습니다. 넣을 캘린더(구글 · 네이버 계정)를 고르세요.</li>
          <li><strong>갤럭시</strong> — 받은 파일을 눌러 캘린더 앱으로 엽니다. 열리지 않으면 PC 에서 넣어 주세요.</li>
          <li><strong>네이버 캘린더</strong> — PC 에서 캘린더 → 환경설정 → 가져오기에 파일을 올립니다.</li>
          <li><strong>구글 캘린더</strong> — PC 에서 설정 → 가져오기에 파일을 올리거나, 아래 버튼으로 폰에서 하나씩 넣습니다.</li>
        </ul>
      </details>
      <h3>구글 캘린더에 하나씩 넣기</h3>
      <p class="small muted">버튼마다 구글 캘린더가 열립니다. 내용을 확인하고 저장을 누르세요.</p>
      <ul class="calendar-links">${links}</ul>
      <p class="hint">다시 만들어 넣으면 앞서 넣은 일정이 남습니다. 제목이 ${esc(tag)} 로 시작하는 예전 일정은 캘린더에서 직접 지워 주세요.</p>
    </section>`
}

export function drylandHtml(view: DrylandView): string {
  const key = eventKey(view.event)
  const head = `<header class="page-head row">
      <h1>지상훈련 · 캘린더</h1>
      <a class="small" href="#/sets?e=${key}">세트로</a>
    </header>`
  const block = view.block
  if (!block) {
    return `${head}<div class="page-body">
        <section class="card soft stack-s">
          <p>${eventLabel(view.event)} 목표에 맞춘 ${BLOCK_WEEKS}주 지상훈련과, 강습에서 지킬 것 세 줄을 만들어 캘린더에 넣습니다.</p>
          <p class="small muted">장비와 요일을 고르면 바로 만들어집니다.</p>
        </section>
        ${formHtml(view)}
      </div>`
  }

  const { program } = block
  const dryDays = view.settings.dryDays
  const sessions = program.sessions
    .map((session, i) => sessionHtml(session, `${WEEKDAY_LABEL[dryDays[i] ?? 0]}요일 ${view.settings.dryTime} · 지상훈련 ${session.key}`))
    .join('')
  const mobilityRow = block.rows.find((row) => row.items.some((item) => item.startsWith('가동성')))

  return `${head}<div class="page-body">
      <section class="card priority">
        <p class="small priority-eyebrow">${eventLabel(view.event)} · ${BLOCK_WEEKS}주 계획</p>
        <p class="card-title">${EMPHASIS_LABEL[program.emphasis]}</p>
        <p class="small">${esc(program.why)}</p>
        <p class="small"><span class="chip chip-formula">공식 기본값</span> <span class="muted">동작과 횟수는 코치와 정하는 잠정값</span></p>
      </section>
      ${weekHtml(block.rows)}
      ${calendarHtml(view, block)}
      ${noteHtml(block.note, view.settings)}
      ${sessions}
      ${sessionHtml(program.mobility, `${mobilityRow ? WEEKDAY_LABEL[mobilityRow.day] : ''}요일 ${view.settings.dryTime}`)}
      <section class="card soft"><p class="small">아픈 동작은 빼세요. 통증이 이어지면 쉬고 진료를 받으세요. 지병이 있거나 오래 쉬었다면 시작하기 전에 의사와 상의하세요.</p></section>
      ${formHtml(view)}
    </div>`
}

/** 세트 화면에 두는 들어가는 문. */
export function drylandLinkHtml(event: SwimEvent): string {
  return `<a class="card row-link plain" href="#/sets/dryland?e=${eventKey(event)}">
      <span><strong>지상훈련 · 캘린더에 넣기</strong><br /><span class="small muted">${BLOCK_WEEKS}주 지상훈련과 강습에서 지킬 것</span></span>
      <span class="chevron" aria-hidden="true">›</span>
    </a>`
}
