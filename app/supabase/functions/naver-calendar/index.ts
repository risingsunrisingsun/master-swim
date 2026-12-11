/**
 * 네이버 캘린더에 일정 넣기 (ADR-0015).
 *
 * 로그인한 회원이 네이버 동의 화면에서 돌아오며 받은 `{ code, state }` 와, 앱이 만든
 * 일정들(`icals` — 일정 하나에 iCalendar 문자열 하나)을 보낸다.
 *   1. 부른 사람이 로그인한 회원인지 본다(Authorization 의 세션 토큰).
 *   2. code → 네이버 접근 토큰(client secret 은 이 함수의 환경변수에만 있다)
 *   3. 일정마다 `createSchedule.json` 을 부른다 — 회원의 기본 캘린더에 들어간다.
 *
 * 네이버 토큰은 이 요청 안에서만 쓰고 **어디에도 저장하지 않는다.** 일정 내용도 남기지 않는다.
 * 네이버 오픈 API 는 브라우저에서 직접 부를 수 없어(CORS) 이 함수가 대신 부른다.
 * Deno 런타임 — 앱 번들과 tsconfig 에 들어가지 않는다.
 */
import { createClient } from 'npm:@supabase/supabase-js@2'

const CLIENT_ID = Deno.env.get('NAVER_CLIENT_ID') ?? ''
const CLIENT_SECRET = Deno.env.get('NAVER_CLIENT_SECRET') ?? ''

/** 4주 블록은 일정 5~6개다. 넉넉히 잡되 남용은 막는다. */
const MAX_EVENTS = 10
const MAX_ICAL_LENGTH = 8000

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function reply(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (request.method !== 'POST') return reply(405, { error: 'POST 만 받습니다.' })
  if (!CLIENT_ID || !CLIENT_SECRET) {
    console.error('NAVER_CLIENT_ID / NAVER_CLIENT_SECRET 가 없습니다')
    return reply(503, { error: '네이버 캘린더 연결이 아직 준비되지 않았습니다. 운영진에게 문의하세요.' })
  }

  // ── 1. 로그인한 회원만 ──
  const authorization = request.headers.get('Authorization') ?? ''
  const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })
  const { data: user } = await caller.auth.getUser()
  if (!user?.user) return reply(401, { error: '다시 로그인한 뒤 시도해 주세요.' })

  let code = ''
  let state = ''
  let icals: string[] = []
  try {
    const body = await request.json()
    code = String(body.code ?? '')
    state = String(body.state ?? '')
    icals = Array.isArray(body.icals) ? body.icals.filter((v: unknown): v is string => typeof v === 'string') : []
  } catch {
    return reply(400, { error: '요청 형식이 잘못됐습니다.' })
  }
  if (!code || !state) return reply(400, { error: '네이버 동의를 다시 시도해 주세요.' })
  if (icals.length === 0 || icals.length > MAX_EVENTS || icals.some((text) => text.length > MAX_ICAL_LENGTH || !looksLikeEvent(text))) {
    return reply(400, { error: '넣을 일정을 확인하지 못했습니다. 화면을 새로 고친 뒤 다시 시도해 주세요.' })
  }

  // ── 2. 네이버 토큰 ──
  const tokenUrl = new URL('https://nid.naver.com/oauth2.0/token')
  tokenUrl.search = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    code,
    state,
  }).toString()
  const token = await fetch(tokenUrl, { method: 'POST' })
    .then((response) => response.json())
    .catch(() => null)
  if (!token?.access_token) {
    console.error('naver token failed', token?.error, token?.error_description)
    return reply(400, { error: '네이버 동의를 확인하지 못했습니다. 다시 시도해 주세요.' })
  }

  // ── 3. 일정 넣기 ──
  let added = 0
  let forbidden = false
  /** 처음 실패한 일정의 네이버 응답 — 회원 화면에 그대로 보여 원인을 찾는다. 일정 내용은 들어 있지 않다. */
  let firstFailure = ''
  for (const ical of icals) {
    let result = await createSchedule(token.access_token, ical)
    // 네이버가 그림 문자(4바이트 글자)를 받지 못하는 경우에 대비해, 실패하면 그림 문자를 빼고 한 번 더 넣는다.
    const plain = ical.replace(/[\u{10000}-\u{10FFFF}]\uFE0F? ?/gu, '')
    if (!result.ok && result.status !== 403 && plain !== ical) {
      const retry = await createSchedule(token.access_token, plain)
      if (retry.ok) console.error('createSchedule: 그림 문자를 빼니 들어갔다', result.status, result.detail)
      result = retry.ok ? retry : result
    }
    if (result.ok) {
      added += 1
    } else {
      if (result.status === 403) forbidden = true
      if (!firstFailure) firstFailure = `네이버 응답 ${result.status}${result.detail ? ` · ${result.detail}` : ''}`
      console.error('createSchedule failed', result.status, result.detail)
    }
  }

  if (added === 0 && forbidden) {
    return reply(403, {
      error: `네이버 캘린더 권한을 받지 못했습니다. 동의 화면에서 캘린더 항목을 켰는지 확인해 주세요. 계속 안 되면 운영진에게 알려 주세요. (${firstFailure})`,
    })
  }
  if (added === 0) return reply(502, { error: `네이버 캘린더에 넣지 못했습니다. 잠시 후 다시 시도해 주세요. (${firstFailure})` })
  return reply(200, { added, failed: icals.length - added })
})

/** 일정 하나를 넣는다. 실패하면 네이버의 상태 코드와 오류 문구(짧게)를 돌려준다. */
async function createSchedule(accessToken: string, ical: string): Promise<{ ok: boolean; status: number; detail: string }> {
  const response = await fetch('https://openapi.naver.com/calendar/createSchedule.json', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    },
    body: new URLSearchParams({ calendarId: 'defaultCalendarId', scheduleIcalString: ical }).toString(),
  }).catch(() => null)
  if (!response) return { ok: false, status: 0, detail: '연결 실패' }
  const text = await response.text().catch(() => '')
  let body: Record<string, unknown> | null = null
  try {
    body = JSON.parse(text)
  } catch {
    body = null
  }
  if (response.ok && body?.result === 'success') return { ok: true, status: response.status, detail: '' }
  const detail = body
    ? [body.errorCode, body.errorMessage ?? body.message ?? body.result].filter((v) => v !== undefined && v !== null).join(' ')
    : text
  return { ok: false, status: response.status, detail: String(detail).replace(/\s+/g, ' ').slice(0, 160) }
}

/** 일정 하나짜리 iCalendar 인지만 본다 — 이 함수가 아무 글이나 실어 나르지 않게. */
function looksLikeEvent(text: string): boolean {
  return (
    text.startsWith('BEGIN:VCALENDAR\n') &&
    text.endsWith('\nEND:VCALENDAR') &&
    text.split('BEGIN:VEVENT').length === 2 &&
    text.includes('\nUID:nineteen-')
  )
}
