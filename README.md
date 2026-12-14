# made-content-agent

메이드빌딩(주거·상업용 부동산) 인스타그램·유튜브 콘텐츠 에이전트 **1단계 데모**.

- 데모 주소: <https://kkkkpeterr.github.io/made-content-agent/>
- 설계서: [`docs/content-agent-plan-v1.md`](docs/content-agent-plan-v1.md)

## 이 레포에 있는 것

정적 웹앱 한 벌(HTML/CSS/바닐라 JS, ES Modules, 빌드 없음)과 **전부 가짜인** 데모 데이터(`docs/fixtures/workspace.demo.json`)뿐입니다.

- 화면 5개: 홈·성과 / 레퍼런스 / 캘린더·제작 / AI 협업 / 설정·가져오기
- 디자인: 에디토리얼 실무 툴 톤(각진 모서리·1px 괘선·그림자 없음). 데모 여부는 헤더의 작은 `데모` 표기와 설정 화면에서만 알린다.
- 반응형: 폰 하단 탭 + 목록 카드, 아이패드 2열, PC 좌측 탐색
- 라우팅: 해시(`#/metrics`, `#/references`, `#/pipeline`, `#/collab`, `#/settings`) — GitHub Pages 새로고침 404 없음
- 저장: IndexedDB(없으면 메모리) + JSON 전체 백업/복원, 가져오기(JSON/CSV) 미리보기·열 매핑·적용
- 발표 모드(읽기 전용): 홈·칸반에서 내부 메모·편집·연결 설정을 숨김
- **외부 API 호출 0건**, 발행·예약 실행 0건

## 민감정보

- 실제 API 키·토큰·OAuth 자격증명·실매물 개인정보·내부 시트는 **레포에 없습니다.** `.gitignore`가 `.env`, 실제 export, 계정 설정 파일을 막습니다.
- 계정 핸들 표기는 공개된 자사 채널 이름(라벨)일 뿐이고, 외부 ID는 설정 화면에서 직접 입력하는 값(기본 `null`, 미연결)입니다.
- 2단계 이후 실운영 데이터는 GitHub Pages에 올리지 않습니다(설계서 ⑤ 참고: 인증 프록시 또는 Apps Script 서버 측 호출).

## 로컬 실행

`file://`로 열면 ES Module·fetch가 막히므로 정적 서버로 엽니다.

```bash
cd docs
python3 -m http.server 8080
# http://localhost:8080/#/metrics
```

## 1단계 합격 기준 (검수 항목)

| # | 기준 | 데모에서 확인하는 곳 |
|---|---|---|
| 1 | 같은 batch 재적용 0건 | `#/settings` → 가져오기 → 같은 파일(또는 같은 `batchId`) 다시 적용 시 "이미 적용된 batchId"로 건너뜀 |
| 2 | 오래된 revision 충돌 감지 | `#/collab`, `#/references`, `#/pipeline` 편집 시 `baseRevision` 불일치 → 갱신 거부 + diff, 3택(내 값 유지 / 가져온 값 / 새 복사본) |
| 3 | 0과 null 구분 | 레퍼런스 지표·게시물 표: 확인된 0은 `0`, 누락은 `미확인`(저장수 등은 `미지원`) |
| 4 | 가짜 fixture에서 IG 7일 +450 · YT 28일 +2,000 | `#/metrics` 채널별 7일/28일 탭 |
| 5 | 비연결 상태에서 외부 API 호출·발행 실행 0건 | 설정의 모든 계정 슬롯이 `미연결`, 설정 → 저장소 상태의 `외부 요청: fixture 1건 · 외부 호출 0건`, 예약/발행은 내부 일정·확인된 링크 기록만 |

추가: 가져온 텍스트는 항상 `textContent`로 렌더(HTML 실행 없음), 폰 360·390px / 아이패드 가로 / PC 1920px 확인.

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
│  ├─ domain/{normalize,validate,metrics,merge,import}.js
│  ├─ store/{indexed-db,backup}.js
│  ├─ adapters/{mock,udong-import,youtube,meta}.js
│  └─ ui/{dom,format,toast}.js
├─ schemas/workspace.v1.schema.json
└─ fixtures/workspace.demo.json
tests/                        순수 도메인 로직 테스트(node)
```

## 배포

GitHub Pages → `main` 브랜치 `/docs` 폴더. `.nojekyll` 포함, 모든 경로는 상대경로(`./`)입니다.

## 검증 기록 (2026-12-14, 배포 주소 실접속)

| 확인 | 결과 |
|---|---|
| 1920×945 / 834×900 / 390×844 렌더 | 좌측 탐색 / 상단 탭 / 하단 탭 + 목록 카드 전환 정상, 가로 넘침 0건(폰 5개 화면 전수 측정) |
| 콘솔 uncaught error | 5개 화면 이동, 게시물 상세, 발표 모드, 카드 단계 변경, 협업 승인, CSV 가져오기(중복 batchId 차단), 백업 내려받기 중 0건 |
| 누적 차이 | 브랜드 IG 7일 조회 **+450**, YouTube 28일 조회 **+2,000**, 기준점 없는 28일(매물 IG)은 ‘미확인’ |
| 0 / 누락 / 미지원 | 댓글 0은 0, 인스타 저장수는 ‘미확인’, YouTube 저장수는 ‘미지원’ |
| batch 재적용 | 샘플 CSV 두 번째 적용에서 ‘이미 적용된 batchId’로 차단 |
| revision 충돌 | 협업 요청 기준 revision과 카드 revision이 다르면 diff + 3택(내 값 유지 / 가져온 값 / 새 복사본) |
| 외부 요청 | 첫 로드 후 네트워크는 같은 출처 `fixtures/workspace.demo.json` 1건뿐, 발행·예약 실행 0건 |

로직 테스트: `npm test` (Node 20, `tests/*.test.mjs` — 변화 계산·revision 충돌·중복 판정·batch 중복).

---

가짜 데이터 데모입니다. 실계정 연결·데이터 수집·게시 실행은 이 단계에 포함되지 않습니다.
