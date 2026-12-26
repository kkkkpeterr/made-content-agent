# made-content-agent

메이드빌딩(주거·상업용 부동산) 인스타그램·유튜브 콘텐츠 에이전트.
**유튜브 `@메이드빌딩`(`UCBrdNss5PCepvYU1o9ubysw`) 실측 연동 완료.** 인스타 2채널(`@madebuilding_official`·`@made.sale`)과 개인 채널은 아직 연동 전입니다.

- 앱 주소: <https://kkkkpeterr.github.io/made-content-agent/>
- 설계서: [`docs/content-agent-plan-v1.md`](docs/content-agent-plan-v1.md)

## 지금 무엇이 진짜인가

앱은 **실제로 수집했거나 사용자가 직접 넣은 것만** 보여 줍니다. 빈 곳은 `—`/`미연동`/`미확인`으로 두고 수치를 지어내지 않습니다.

| 채널 | 데이터 | 표시 |
|---|---|---|
| `@메이드빌딩` (YouTube) | **실측** — 유튜브 공개 페이지 자동 수집(RSS·채널 정보·동영상 탭·쇼츠 응답), 최신 영상 20편 + 7/28일 비교용 일별 스냅샷 누적 | 채널 칩 `YT·실측`, 헤더 `유튜브 실측 · 3개 채널 연동 전` |
| `@madebuilding_official` (IG) | **연동 전** — 수집하지 않음 | 채널 칩 `IG·미연동`, 수치 `—` |
| `@made.sale` (IG) | **연동 전** — 수집하지 않음 | 채널 칩 `IG·미연동`, 수치 `—` |
| 개인 채널 `@home.land.money` (IG·YT 예정) | **연동 전** — 가칭이며 설정에서 이름·핸들 수정 가능 | 채널 칩 `IG·YT·미연동`, 수치 `—` |

### 첫 실행 상태(빈 스켈레톤)

- 채널 4개 + 출처 표기만 있고, **게시물·지표·레퍼런스·기획 카드는 0건**에서 시작합니다.
- 화면을 열 때 `docs/data/` 의 파일 4개(유튜브 실측 · 우동이 저장 보관함 · 회사 AI 추천 · 개인 채널 추천)만 읽어 채웁니다.
- 예전 버전(가짜 fixture 시절)에 앱을 열었던 브라우저는 **새로고침 한 번으로** 그때 들어간 표시용 레코드만 자동 정리됩니다(`docs/js/domain/migrate.js`). 사용자가 직접 만든 카드·레퍼런스·가져오기 기록은 남습니다.

### 유튜브 실측 수집 (`scripts/fetch-youtube.mjs`)

API 키 없이, 비로그인 공개 응답만 씁니다.

| 경로 | 얻는 것 |
|---|---|
| `https://www.youtube.com/feeds/videos.xml?channel_id=UCBrdNss5PCepvYU1o9ubysw` | 최신 15편 · 게시일(시각) · 조회수 · 좋아요 · 썸네일 |
| `https://www.youtube.com/channel/UC…/about` | 구독자(유튜브 표시값, 반올림) · 영상 수 · 총 조회 · 가입일 |
| `https://www.youtube.com/channel/UC…/videos` | 재생시간(길이) · 보충 영상 ID |
| `https://www.youtube.com/shorts/{id}` | 200 = 쇼츠(재생시간 포함) / 303 = 롱폼 |
| `https://www.youtube.com/watch?v={id}` | RSS에 없는 값(게시일·조회·좋아요) 보완 — 보충분만 호출 |

- 결과 파일: [`docs/data/youtube-live.json`](docs/data/youtube-live.json) — `channel` · `videos` · `history`(일별 스냅샷) · `deltas`(7/28일) · `limitations`
- `history`에 매일 스냅샷이 쌓이고, 비교 기준일은 **‘기준일 − N일’ 이하에서 가장 최근 관측일**입니다. 첫 수집일에는 `비교 전`으로 표시합니다.
- 매일 07:00 KST 자동 수집: [`.github/workflows/sync-youtube.yml`](.github/workflows/sync-youtube.yml) (수동 실행 `workflow_dispatch` 지원, 수집 영상 15편 미만이면 실패 처리)

> **자동 수집 켜기(1단계 남음).** 이 저장소에 붙은 GitHub 연동(Pickle GitHub App)은 `workflows` 권한이 없어 워크플로우 파일을 푸시할 수 없습니다. 워크플로우 정의는 [`.github/sync-youtube.workflow.yml`](.github/sync-youtube.workflow.yml)에 그대로 들어 있습니다. 다음 중 하나만 하면 매일 수집이 켜집니다.
> - GitHub 웹 → 이 레포 → **Add file → Create new file** → 이름 `.github/workflows/sync-youtube.yml` → `.github/sync-youtube.workflow.yml` 내용 붙여넣기 → Commit
> - 또는 <https://github.com/apps/pickle/installations/new> 에서 이 레포에 **Workflows** 권한을 추가로 허용한 뒤 `git mv .github/sync-youtube.workflow.yml .github/workflows/sync-youtube.yml && git commit && git push`

```bash
node scripts/fetch-youtube.mjs                 # 20편 수집 → docs/data/youtube-live.json 갱신(히스토리 누적)
node scripts/fetch-youtube.mjs --max 15        # 편 수 조절
node scripts/fetch-youtube.mjs --dry-run -v    # 파일 없이 결과만 확인
```

### 유튜브가 공개하지 않는 지표 (숨기지 않고 사유를 적습니다)

- **댓글 수** — 비로그인 페이지·RSS 어디에도 댓글 수가 없어 `미확인`으로 둡니다(값을 지어내지 않음). 저장소 시크릿 `YT_API_KEY`(YouTube Data API v3)를 넣고 수집을 돌리면 `videos.list`로 자동으로 채워집니다 — 스크립트에 경로를 이미 넣어 두었습니다.
- **저장·공유 수** — 유튜브 미제공 지표라 `미지원`.
- **구독자 수** — 유튜브가 `5.05천명`처럼 반올림해 표시하므로 근사값(`subscribersApproximate: true`). 키가 있으면 정확한 값으로 대체됩니다.

## 레퍼런스 탭 — AI 추천 (우동이 큐레이션)

레퍼런스 탭은 `✦ AI 추천`과 `저장한 레퍼런스` 두 보기로 나뉩니다. AI 추천은 **우동이(에이전트 뮤즈, muse.ai)** 가 인스타그램에서 조회한 상업용 빌딩·상가·정책 콘텐츠를 **형식 단위**로 정리한 카드입니다.

- 파일: [`docs/data/ai-picks.json`](docs/data/ai-picks.json) — 우동이 응답을 그대로 정형화한 배치(`batchId`)와 10건(릴스 5 · 캐러셀 5, 좋아요 800+·댓글 50+ 확인분 — 1,000+ 우선, 800~999 허용)
- 카드: 형식 아이콘(9:16 / 4:5) · 훅 문구 · **훅 → 본문 → CTA 3단계** · 왜 먹히나 · 메이드빌딩 적용 포인트 · 태그 · 근거(계정·좋아요·댓글·신뢰도)
- 필터: 릴스 / 캐러셀 (해시에 남아 뒤로가기 유지) · 카테고리 · [이 포맷으로 기획하기](기획 카드 생성) · [레퍼런스로 저장](실제 게시물 URL이 있을 때)
- 수치 원칙: 조회·저장 수는 인스타가 타 계정에 비공개라 `미확인(null)`. 좋아요·댓글만 실제 게시물에서 확인한 값이고, 근거가 없는 형식 카드는 `추정`으로 표시합니다.
- 댓글 유도 훅: 카드마다 `댓글 훅`(자동 DM 키워드형·찬반 투표형·경험 공유형·퀴즈 정답형·위치 맞히기형·저장 공유형 중 1개)이 붙고, `추천 기준` 서랍에 6종 템플릿 문구(릴스 엔딩·캡션·고정 댓글)와 자동 DM 흐름·주의가 있습니다. 자동 DM은 인스타 공식 API·공식 파트너 도구만 사용합니다.
- 저장한 레퍼런스: 우동이 저장 보관함 24건(`docs/data/udong-references.json`)이 배지 `우동이 저장`으로 들어오고, 메모·태그·재활용 상태는 사용자가 고친 값이 유지됩니다.
- 갱신: 우동이가 새 큐레이션을 주면 `docs/data/ai-picks.json`만 교체하고 AI 추천 탭의 [새로 고침]을 누르면 됩니다(인스타 요청 제한 때문에 주 1회 권장).
- 개인 채널 추천: 같은 `✦ AI 추천` 탭 맨 위에 **개인 채널 · 전원합의체 2026-12-26** 섹션이 따로 붙습니다(회사 `ai-picks.json`은 그대로 두고 파일·카드·id를 분리). 파일은 [`docs/data/personal-picks.json`](docs/data/personal-picks.json) — 6개 분야(기업·돈 / 소비·물가·신상 / 직장·연봉·커리어 / 집·동네·주거 각도 / 테크·AI·도구 / 밈·엔터·사회 이슈) 최신 주제 1건씩, 추천 포맷 태그, 확인한 팩트와 출처 URL, Pexels 무료 실사 URL, 우동이 결산 메타(건당 반응 효율 순위 · #광고 강세 분야 · 권장 포맷 태그 · `연휴 스냅샷 / 저장·공유·단가 미확인`)가 들어 있습니다. 카드의 [이 포맷으로 기획하기]는 개인 채널(`ch_personal`) 기획 카드를 만듭니다. 개인 채널 항목에는 실명·소속·계정 이름을 넣지 않습니다.

## 이 레포에 있는 것

정적 웹앱 한 벌(HTML/CSS/바닐라 JS, ES Modules, 빌드 없음) + `docs/data/` 의 실측·큐레이션 파일 3개 + 유튜브 수집 스크립트.

- 화면 5개: 홈·성과 / 레퍼런스 / 캘린더·제작 / AI 협업 / 설정·가져오기
- 디자인: 에디토리얼 실무 툴 톤(각진 모서리·1px 괘선·그림자 없음). 채널 칩 태그(`실측`/`미연동`)와 홈 상단 실측 카드로 데이터 성격을 구분합니다.
- 반응형: 폰 하단 탭 + 목록 카드, 아이패드 2열, PC 좌측 탐색
- 라우팅: 해시(`#/metrics`, `#/references`, `#/pipeline`, `#/collab`, `#/settings`) — GitHub Pages 새로고침 404 없음
- 저장: IndexedDB(없으면 메모리) + JSON 전체 백업/복원, 가져오기(JSON/CSV) 미리보기·열 매핑·적용
- 발표 모드(읽기 전용): 홈·칸반에서 내부 메모·편집·연결 설정을 숨김
- 쓰기·발행 호출 0건(읽기 전용 수집만)

## 민감정보

- 실제 API 키·토큰·OAuth 자격증명·실매물 개인정보·내부 시트는 **레포에 없습니다.** `.gitignore`가 `.env`, 실제 export, 계정 설정 파일을 막습니다.
- 수집 대상은 **자사 공개 채널**뿐이고, 가져오는 값은 누구나 열람 가능한 공개 수치(조회·좋아요·구독자 표시값·재생시간)입니다.
- 인스타 실데이터는 GitHub Pages에 올리지 않습니다(설계서 ⑤ 참고: 인증 프록시 또는 Apps Script 서버 측 호출).

## 로컬 실행

`file://`로 열면 ES Module·fetch가 막히므로 정적 서버로 엽니다.

```bash
cd docs
python3 -m http.server 8080
# http://localhost:8080/#/metrics
```

## 합격 기준 (검수 항목)

| # | 기준 | 확인하는 곳 |
|---|---|---|
| 1 | 첫 실행이 빈 상태(기획·제작·캘린더 0건)이고, 화면 어디에도 표시용(가짜) 수치가 없다 | `#/metrics` 인스타 두 채널 `—`·`연동 전`, `#/pipeline` 달력에 카드 0개 |
| 2 | 예전 버전으로 열었던 브라우저가 새로고침 한 번에 정리된다 | `#/settings` 저장소 상태에 정리 요약, `적용 이력`에 정리 기록 |
| 3 | 같은 batch 재적용 0건 | `#/settings` → 가져오기 → 같은 파일(또는 같은 `batchId`) 다시 적용 시 "이미 적용된 batchId"로 건너뜀 |
| 4 | 오래된 revision 충돌 감지 | `#/collab`, `#/references`, `#/pipeline` 편집 시 `baseRevision` 불일치 → 갱신 거부 + diff, 3택(내 값 유지 / 가져온 값 / 새 복사본) |
| 5 | 0과 null 구분 | 레퍼런스 지표·게시물 표: 확인된 0은 `0`, 누락은 `미확인`(저장수 등은 `미지원`) |
| 6 | 비연결 상태에서 쓰기·발행 실행 0건 | 설정의 인스타 슬롯 `미연결`, 예약/발행은 내부 일정·확인된 링크 기록만 |

## 2단계 1차 합격 기준 (유튜브 실측)

| # | 기준 | 확인 |
|---|---|---|
| 1 | `@메이드빌딩` 탭에 실제 영상 제목·조회·좋아요·길이(쇼츠/롱폼)·게시일 | `#/metrics` → `@메이드빌딩` (실제 채널 최신 20편) |
| 2 | 채널 구독자/영상 수/총 조회 표시 | 실측 카드(구독자 5.05천명 · 동영상 664개 · 총 조회 619,359회) |
| 3 | 7/28일 변화량 설계 | `docs/data/youtube-live.json`의 `history`·`deltas`, 첫 수집일은 `비교 전` 표시 |
| 4 | 매일 자동 수집 | `.github/sync-youtube.workflow.yml`(07:00 KST + 수동) — `.github/workflows/`로 옮기면 켜짐(위 안내 참고) |
| 5 | 실데이터/연동 전 구분 | 채널 칩 `YT·실측` / `IG·미연동`, 홈 상단 실측 카드와 범례 한 줄 |
| 6 | 테스트 | `npm test` — 도메인·유튜브 파서·우동이·AI 추천·정리(migration) 테스트 |

## 구조

```text
docs/
├─ index.html                 앱 셸(탭·발표 레이아웃)
├─ .nojekyll                  Pages Jekyll 처리 끔
├─ styles/{base,layout,components}.css
├─ js/
│  ├─ app.js                  부트스트랩·라우터 연결
│  ├─ router.js               해시 라우팅
│  ├─ screens/{metrics,references,pipeline,collab,settings}.js
│  ├─ domain/{normalize,metrics,merge,import,live,udong,ai-pick,personal-pick,workspace,migrate}.js
│  ├─ store/{state,indexed-db,backup}.js
│  ├─ adapters/{udong-import,udong-references,youtube,youtube-live,ai-picks,personal-picks,meta}.js
│  └─ ui/{dom,format,bits,toast}.js
├─ schemas/workspace.v1.schema.json
└─ data/                      youtube-live.json(유튜브 실측) · udong-references.json(우동이 저장 보관함) · ai-picks.json(회사 AI 추천) · personal-picks.json(개인 채널 추천)
scripts/
├─ fetch-youtube.mjs          수집 CLI
└─ lib/youtube-parse.mjs      RSS·채널·동영상 탭·시청 페이지 파서 + 히스토리/변화량(순수 함수)
tests/                        순수 도메인 로직 테스트(node)
```

## 배포

GitHub Pages → `main` 브랜치 `/docs` 폴더. `.nojekyll` 포함, 모든 경로는 상대경로(`./`)입니다.
`sync-youtube` 워크플로우가 `docs/data/youtube-live.json`을 커밋하면 Pages가 자동 재빌드합니다.

## 검증 기록 (2026-12-15)

| 확인 | 결과 |
|---|---|
| 로직 테스트 | `node --test tests/` **73개 전부 통과**(도메인·유튜브 파서·우동이·AI 추천·개인 채널 추천·정리(migration)) |
| GitHub Actions | `domain tests` 성공 · `pages build and deployment` 성공 |
| 배포 화면 홈 | `@메이드빌딩` 실측 카드(구독자 5.05천명 · 동영상 664개 · 총 조회 619,359회 · 수집 20편), 인스타 2채널 칩 `IG·미연동` · KPI `—`/`연동 전`, `데모`·`가짜` 텍스트 0건 |
| 배포 화면 캘린더 | 카드 0개(단계별 기획 0 · 스크립트·촬영 0 · 편집 0 · 예약 0 · 발행 0) |
| 배포 화면 레퍼런스 | AI 추천 10건(릴스 5 · 캐러셀 5), 저장한 레퍼런스 24건(전부 `우동이 저장` 출처) |
| 예전 저장분 정리 | 이전 버전으로 앱을 열었던 브라우저에서 **첫 로드에 자동 정리**(게시물 4 · 지표 6 · 레퍼런스 6 · 파일 6 · 기획 카드 7 · 협업 작업 5건) → 새로고침하면 `시작 데이터: 저장된 작업공간`으로 더 바뀌지 않음(멱등) |
| 가져오기 CSV 예시 | `CSV 예시 양식 넣기` → 행 2개 · 신규 2 · 갱신 0 · 충돌 0 · **실패 0** |
| 배포된 자산 grep | `index.html`·`js/**` 에 `데모`·`가짜`·`example.invalid` 0건(정리 모듈 `domain/migrate.js` 주석 제외) |

로직 테스트: `npm test` (Node 20, `tests/*.test.mjs`).

---

인스타 2채널과 개인 채널은 아직 연동 전입니다(수치 미수집). 인스타 실데이터 연결과 댓글 수(YouTube Data API)는 다음 단계입니다.
