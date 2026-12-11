# Supabase 연결 (v2 운영 모드)

설정이 없으면 앱은 **데모 모드**로 뜬다(ADR-0010). 실제 회원이 쓰려면 아래를 한 번 한다.
대시보드 작업은 사람이 해야 한다 — 계정 생성과 키 발급은 자동화하지 않는다.

## 1. 프로젝트 만들기

1. <https://supabase.com> 에서 무료 프로젝트를 만든다. 지역은 **Northeast Asia (Seoul)**.
2. **Authentication → Sign In / Providers → Email**
   - **Confirm email 끄기** — 내부 주소로는 메일이 가지 않는다(ADR-0011).
   - **Allow new users to sign up 끄기** — 가입은 Edge Function 만 한다. 켜 두면 anon 키로
     누구나 Auth 사용자를 만들 수 있다(members 행이 없어 아무것도 못 보지만, 쓰레기가 쌓인다).

## 2. 스키마

**SQL Editor** 에 `migrations/` 의 파일을 번호 순서대로 하나씩 통째로 붙여 실행한다.

- `0001_members_meetings_attendance.sql` — 테이블 · RLS · 함수
- `0002_table_grants.sql` — 테이블 권한. 빠뜨리면 Edge Function 이 `permission denied` 로
  막혀 가입이 「잠시 후 다시 시도해 주세요」(500)로만 끝난다.
- `0003_records_goals_sets.sql` — 기록 · 목표 · 세트 코치 조정 테이블과 `save_meeting_records`.
  **앱을 배포하기 전에** 실행한다. 없으면 홈 · 기록 · 세트 화면이 「저장하지 못했습니다」로 막힌다.
- `0004_member_profile.sql` — 회원 성별 · 출생연도(운영자가 넣는 선택값). 이것도 배포 전에.
- `0005_meeting_custom_label.sql` — 모임 종류 직접 입력(`kind = 'custom'` + `label`). 배포 전에.
- `0006_rsvps.sql` — 회원이 미리 하는 참석 여부 답(`rsvps`, `set_rsvp`). 출석과 별개. 배포 전에.
- `0007_naver_login.sql` — 네이버 로그인(`members.naver_id`, `join_requests`, `approve_join_request`). ADR-0012.
- `0008_competitions.sql` — 대회 참가 신청(`competitions`, `competition_entries`, `save_entry`, `delete_entry`). ADR-0013.
  **앱을 배포하기 전에** 실행한다. 없으면 홈이 「저장하지 못했습니다」로 막힌다.
- `0009_competition_custom_events.sql` — 대회 종목을 운영자가 적게 한다(200 · 400m, 핀 종목). 0008 의 종목 13개
  check 를 "모양" check(`free-200` · `free-50-fin`)로 바꾼다. 없으면 기본 13종목 밖의 종목을 넣은 대회가 저장되지 않는다.

## 3. Edge Function

Supabase CLI 로 배포한다. 이 함수는 **로그인 전에** 불리므로 JWT 검사를 끈다.

```sh
npx supabase login
npx supabase functions deploy redeem-invite --project-ref <프로젝트 ref> --no-verify-jwt
npx supabase functions deploy set-passwords --project-ref <프로젝트 ref> --no-verify-jwt
npx supabase functions deploy naver-login --project-ref <프로젝트 ref> --no-verify-jwt
```

`set-passwords` 는 운영자가 회원 비밀번호를 직접 정하는 함수다(일괄 추가 · 회원 정보 화면).
로그인한 운영자만 부를 수 있고, 그 검사는 함수 안에서 한다 — 게이트웨이 JWT 검사를 끈 이유는
redeem-invite 와 같게 두기 위해서이고, 토큰 없이 부르면 401 이다.

`SUPABASE_URL` · `SUPABASE_SERVICE_ROLE_KEY` 는 Supabase 가 함수에 자동으로 넣는다.
내부 이메일 도메인을 바꾸려면 **Edge Functions → Secrets** 에 `AUTH_EMAIL_DOMAIN` 을 둔다
(기본 `members.nineteen.invalid`).

> **확인 필요** — Supabase Auth 가 `.invalid` 도메인을 거절하면 가입이 500 으로 실패한다.
> 그때는 `AUTH_EMAIL_DOMAIN` 을 운영자가 소유한 도메인의 하위 도메인으로 바꾼다.
> 메일은 보내지 않으므로 MX 설정은 필요 없다.

## 3-1. 네이버 로그인 (ADR-0012)

1. <https://developers.naver.com> → **Application → 애플리케이션 등록**
   - 사용 API: **네이버 로그인**. 받을 정보: **이름 · 출생연도**(필수), 별명 · 성별(선택).
     자동 연결이 이름 + 출생연도를 본다(ADR-0012 보완). 회원이 출생연도 제공을 끄면 가입 신청으로 간다
   - 서비스 환경: **PC웹 · 모바일웹**, 서비스 URL `https://risingsunrisingsun.github.io`
   - **Callback URL: `https://risingsunrisingsun.github.io/master-swim/app/`** — 한 글자라도 다르면 실패한다
2. **Client ID** 는 공개값이다. 저장소 Variables 의 `NINETEEN_NAVER_CLIENT_ID` 와 함수 Secrets 의
   `NAVER_CLIENT_ID` 두 곳에 넣는다.
3. **Client Secret** 은 비밀이다. **Edge Functions → Secrets** 의 `NAVER_CLIENT_SECRET` 에만 넣는다.
4. "개발 중" 상태에서는 **멤버관리 → 테스터 ID** 에 등록한 네이버 아이디만 로그인된다. 운영진이
   시험해 본 뒤 **검수 요청**을 해서 "서비스 적용"이 되면 모든 회원이 쓸 수 있다.

## 3-2. 캘린더에 바로 넣기 (ADR-0015)

지상훈련 화면의 "네이버 캘린더에 넣기" · "구글 캘린더에 넣기" 버튼. 설정한 것만 보인다. 둘 다 안 해도 앱은 돌아간다
(파일 받기만 보인다).

**네이버**

1. 개발자센터 → 내 애플리케이션 → **API 설정**에서 사용 API 에 **캘린더**를 더한다(로그인과 같은 앱).
   Callback URL 은 로그인과 같아서 건드리지 않는다. 검수가 끝난 앱이면 권한 추가로 다시 검수를 받아야 할 수 있다.
2. 함수 배포 — Secrets 는 로그인 때 넣은 `NAVER_CLIENT_ID` · `NAVER_CLIENT_SECRET` 을 같이 쓴다.

   ```sh
   npx supabase functions deploy naver-calendar --project-ref <프로젝트 ref> --no-verify-jwt
   ```

   로그인한 회원인지는 함수 안에서 본다(set-passwords 와 같다).
3. 저장소 Variables 에 `NINETEEN_NAVER_CALENDAR` = `1`. 1 · 2 를 마친 뒤에 넣는다 — 먼저 넣으면 회원이 동의 화면까지 갔다가 막힌다.
4. 운영자 계정으로 먼저 눌러 본다. "개발 중" 상태에서는 테스터 ID 만 된다.

**구글**

1. <https://console.cloud.google.com> 에서 프로젝트를 만들고 **Google Calendar API** 를 사용 설정한다.
2. **OAuth 동의 화면** — 사용자 유형 "외부", 범위에 `.../auth/calendar.events` 하나.
   "테스트" 상태에서는 등록한 테스트 사용자(100명까지)만 되고, "프로덕션"으로 올리되 검증을 받지 않으면
   회원에게 "확인되지 않은 앱" 경고가 뜬다(고급 → 이동). 검증 없이 동의할 수 있는 사람은 프로젝트 평생 100명이다.
3. **사용자 인증 정보 → OAuth 클라이언트 ID → 웹 애플리케이션**
   - 승인된 리디렉션 URI: `https://risingsunrisingsun.github.io/master-swim/app/` — 한 글자라도 다르면 실패한다
4. Client ID(공개값)를 저장소 Variables 의 `NINETEEN_GOOGLE_CLIENT_ID` 에 넣는다. Client Secret 은 쓰지 않는다.

## 4. 첫 운영자

앱에서는 운영자를 만들 수 없다(운영자가 있어야 회원을 만든다). SQL Editor 에서:

```sql
insert into members (display_name, role, status) values ('운영자이름', 'admin', 'invited');
```

`issue_invite` 는 운영자 로그인을 요구하므로 첫 코드만 직접 만든다:

```sql
-- 'ABCD2345' 를 원하는 8자로 바꾼다. 알파벳: ABCDEFGHJKMNPQRSTUVWXYZ23456789
insert into invites (code_hash, member_id, expires_at)
select encode(extensions.digest('ABCD2345', 'sha256'), 'hex'), id, now() + interval '7 days'
from members where display_name = '운영자이름';
```

앱의 **초대코드로 가입**에서 그 코드로 비밀번호를 정하면 운영자로 들어온다.
그 다음부터 회원 추가 · 초대코드 발급은 앱의 **운영 → 회원**에서 한다.

## 5. 빌드에 키 넣기

**Project Settings → API** 의 Project URL 과 anon(public) 키.

```sh
NINETEEN_SUPABASE_URL=https://<ref>.supabase.co NINETEEN_SUPABASE_ANON_KEY=<anon key> bun run app:build
```

anon 키는 공개돼도 된다 — RLS 가 지킨다. **service_role 키는 앱·저장소 어디에도 넣지 않는다.**

### GitHub Pages 배포

main 에 푸시하면 `.github/workflows/deploy.yml` 이 v1 과 함께 `app/` 아래로 배포한다
(<https://risingsunrisingsun.github.io/master-swim/app/>). 키는 저장소
**Settings → Secrets and variables → Actions → Variables** 의
`NINETEEN_SUPABASE_URL` · `NINETEEN_SUPABASE_ANON_KEY` 에서 읽는다. 비어 있으면 배포가 멈춘다.

## 무료 티어 주의

1주일 동안 요청이 없으면 프로젝트가 일시정지된다. 방학처럼 쉬는 달 뒤에는 대시보드에서
**Restore** 를 눌러야 한다(ADR-0010).
