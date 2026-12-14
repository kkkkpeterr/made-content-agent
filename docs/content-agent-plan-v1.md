# 콘텐츠 에이전트 대시보드 v1 · Codex 구현 설계서

범위: 정적 웹앱의 설계·파일 구조·가짜 예시만. 실계정 연결, API 실행, 데이터 수집, 게시·예약 실행은 하지 않는다. 아래 계정 ID와 URL은 가상이며, 실제 핸들·유튜브 채널 ID는 배포물에 넣지 않고 설정에서만 지정한다.

## ① 앱 개요·정보구조

| 화면 | 목적과 이동 |
|---|---|
| 홈 · 성과 | 채널별 7일/28일 확인 → 게시물 상세 패널 → 연결된 기획 카드 |
| 레퍼런스 | 우동이 자료 가져오기 → 저장·검색 → ‘기획에 연결’로 카드 생성/연결 |
| 캘린더 · 제작 | 월간/리스트/칸반 전환 → 카드 상세 → 파일 확인·협업 요청 |
| AI 협업 | 리서치 → 카피·대본 초안 → 담당자 검토 → 승인된 초안을 카드에 적용. 구현 요청은 별도 유형으로 분리 |
| 설정 · 가져오기 | 채널·유튜브 채널 ID 입력, JSON/CSV 미리보기·오류 확인, 백업/복원 |

이동: 폰 하단 탭 5개, PC 좌측 탐색, 아이패드 가로는 2열. 홈과 칸반에 읽기 전용 발표 모드: 내부 메모·연결 설정·편집 버튼 제거. 화면 라우팅은 `#/metrics` 같은 해시로 하여 Pages 새로고침 시 404를 피한다.

**확실한 것:** 기존 인스타 보관함·캘린더는 우동이 산출물을 읽고, 여기서 별도 원천 수집기를 만들지 않는다.  
**가정한 것:** 한 운영자·한 기기에서 시작한다.  
**미확인:** 우동이의 정확한 내보내기 형식 및 운영 채널 ID.

## ② 화면별 필수 UI

| 화면 | 요소 / 빈 상태·오류 |
|---|---|
| 홈 · 성과 | 채널 칩(브랜드 Instagram / 매물 Instagram / YouTube), 7일·28일 탭, 마지막 관측 시각, 집계 커버리지, 변화 지표 카드, 게시물별 표와 스파크라인. 폰은 표 대신 목록 카드로 전환. 값 미수집은 ‘미확인’, 해당 없음은 ‘미지원’. 수집 실패 시 마지막 값·기준일을 표시하되 신규 값처럼 보이지 않게 한다. |
| 레퍼런스 | URL·계정·조회/좋아요/저장·캡처일·첫 3초 문구/화면·태그·메모 카드. 채널·계정·태그·재활용 여부 필터. ‘추가’, ‘가져오기’, ‘우리 콘텐츠에 연결’. 중복은 기존 카드 열기·선택 병합. 없는 숫자는 0이 아닌 ‘미확인’. 저장소가 비면 가짜 샘플 또는 수동 입력으로 안내. |
| 캘린더 · 제작 | 월간 달력+선택일 목록, 칸반(기획→스크립트/촬영→편집→예약→발행). 모바일은 드래그 없이 상태 메뉴로 이동. 카드에 채널·포맷·담당·예정일·레퍼런스·완성 파일·차단 사유. 예약은 **내부 일정**, 발행은 확인한 게시 링크·시각을 입력해야 기록. 파일 누락·깨진 참조는 배지와 검토 목록으로. |
| AI 협업 | 역할별 대기열, 작업 ID·요청 버전·초안·승인자, 변경 diff, 충돌 시 ‘내 값 유지 / 가져온 값으로 교체 / 새 복사본’. 승인과 게시를 분리. 대기열이 비면 카드에서 협업 요청을 만드는 동선 표시. |
| 설정 · 가져오기 | 브랜드/매물 계정 슬롯, 유튜브 채널 ID(선택), 미연결 배지. 파일 선택→열 매핑→신규/갱신/충돌/실패 수→적용. 불일치는 행 번호와 이유 표시, 실패 행만 다시 다운로드. ‘전체 백업’ 버튼과 저장공간 오류 시 즉시 내보내기. |

자산 종류: 데일리·위클리 PDF, 4:5 PNG 카드 7~8장, 2.1초 모션 훅, 9:16 매물 릴스, 유튜브 쇼츠/롱폼. 카드에 자산 연결과 제작 상태를 유지한다. 실제 바이너리는 레포/브라우저 DB에 기본 저장하지 않고 적절한 접근권한이 있는 파일의 참조를 저장한다. 폰에서는 44px 이상 터치 영역, 표는 스크롤 또는 카드 전환, 발표 모드는 숨긴 값이 고객에게 전달되는 별도 공유 기능으로 취급하지 않는다.

**확실한 것:** 가져오기 실패는 기존 데이터 삭제로 처리하지 않는다.  
**가정한 것:** 1차는 게시 없이 일정과 사용자가 확인한 발행 이력만 관리한다.  
**미확인:** 실제 저장 위치·팀 권한과 모바일 Safari 최종 동작.

## ③ 데이터 JSON 스키마·협업 규칙

| 모듈 | 엔티티·계약 |
|---|---|
| 공통 | `channels`: 고정 내부 ID, platform, role, label, 외부 ID(설정 전 null). 모든 편집 엔티티는 id·revision(정수 1+)·updatedAt(ISO 8601 UTC). 엔벌로프에는 schemaVersion, workspaceId, source, batchId, exportedAt, timezone, isSynthetic 필수. |
| 레퍼런스 | `references`: platform, externalId(없으면 null), canonicalUrl, accountLabel, capturedAt, metrics, hook, tags, memo, reuseStatus(none/planned/used). 중복 기준: platform+externalId 우선, 없으면 정규화 URL(추적 파라미터·해시 제거, 영상 식별 쿼리는 유지). |
| 성과 | `posts`: channelId, externalId, format, publishedAt, URL. `metricSnapshots`: postId, localDate, capturedAt, metricScope, definitionVersion, values, evidenceByMetric. 자연키는 postId+localDate+metricScope+definitionVersion이며 날짜 내 재관측은 출처·관측시각을 확인 후 최신으로 갱신. 채널 공식 합계는 별도 범위로 다루고 추적 게시물 합계와 섞지 않음. |
| 제작 | `contentItems`: channelId, format, stage, ownerId, scheduledAt, publishedAt, postId, referenceIds, assetIds, taskIds. `assets`: 파일 참조(위치·접근 수준)와 포맷 메타데이터. format = reel/short/video/carousel/brief_pdf; stage = idea/script_shoot/editing/scheduled/published. 자산 kind는 daily_pdf/weekly_pdf/carousel_panel/motion_hook/video_9_16/video_long. 카드뉴스에는 정렬된 assetIds, 최대 8장 가정 아님: 현재 제작 관행은 7~8장, 검증은 채널 제약과 별도. |
| AI 협업 | `handoffs`: itemId, kind(research/copy_draft/implementation), from/to, status(requested/draft/awaiting_review/approved/rejected/conflict), inputRefs, baseItemRevision, output, approval(승인자·시각 또는 null). Codex용 구현 요청에는 가짜 fixture·스키마·합격 기준만 포함. |
| 출처 | `evidence`: ID로 조회, origin(provider/manual/import/synthetic/unavailable), status(확인/추정/미확인), sourceLabel, sourceUrl, asOf, 필요시 reason(CAPTURE_MISSING/NOT_EXPORTED/UNSUPPORTED/NOT_AUTHORIZED/STALE 등). 일부만 확인된 경우 값별 evidenceByMetric. 확인값 0은 숫자 0, 누락은 null. |

- **일별·7일/28일:** 원값에 관측 시각·타임존·단위·정의 버전을 보존한다. 화면 KST 기준 날짜 D와 D−7/D−28의 **동일 지표·범위·정의** 누적 스냅샷 차이만 계산. 끝점 없음·누적 정의 변경은 ‘미확인’, 0이 분모면 변화율은 ‘—’, 차이 건수만 표기. 음수는 검증·취소에 따른 순감소일 수 있어 0으로 보정하지 않고 주석 표시. 중간 누락은 차트에서 선을 끊는다. 일별 제공값은 해당 기간의 실제 일별 합계로 별도 표시하며 누적 차감식과 혼용 금지. 채널 요약에 ‘추적 게시물 n/N개’와 집계 기준일 표시, 결측 포함 총계를 전체로 표현하지 않는다.
- **가져오기:** JSON과 CSV를 같은 엔벌로프로 정규화. CSV 헤더 최소 예: referenceId, platform, externalId, url, accountLabel, capturedAt, views, likes, saves, tags, hookText, hookVisual, reuseStatus; 성과는 channelId, postExternalId, localDate, capturedAt, metricScope, definitionVersion와 지표·출처 열. 헤더 매핑 후 타입·버전·외래키·HTTPS URL을 검사한다. 중복 batchId는 재적용하지 않는다. 알 수 없는 열은 미리보기에서 알리고 비밀키·개인정보 열을 내보내지 않는다. 같은 게시물의 최신 지표를 수집하되 수동 메모와 승인 상태를 덮지 않는다.
- **충돌:** 내부 id 기준으로 upsert, 외부 id 매핑은 조회용. 쓰기는 읽었을 때의 revision을 baseRevision으로 제출하고 일치하면 revision+1; 다르면 갱신 거부하고 diff를 표시. updatedAt은 최신 관측 비교·감사에만 쓰며 시계 오차 때문에 단독 승자 결정에 쓰지 않는다. 행 누락은 삭제 아님. archive는 별도 명시. IndexedDB 트랜잭션으로 배치 적용, 공유로 확장 시 서버가 revision/권한 검증을 책임진다.
- **소유권:** 우동이는 `imports/udong-*.json|csv`(레퍼런스·가져온 지표·일정 원본)를 쓴다. 동동이는 `handoff/copy-*.json` 초안만 쓰고 원본·지표·발행 시각은 수정하지 않는다. 코덱스는 정적 코드와 fixture·검증 파일만 관리하며 실데이터를 커밋하지 않는다. 운영자는 승인·상태·자산 연결을 쓴다. 나중에 시트를 붙이면 같은 엔티티 이름의 탭에 id/revision/updatedAt을 넣고, 작성 권한을 분리한다.

**완성 예시**: 전부 가짜. 12/14 기준 Instagram 조회의 7일 차이는 +450, YouTube 조회의 28일 차이는 +2,000. 역방향 기간은 기준점이 없으므로 미확인.

```json
{
  "schemaVersion": "1.0.0",
  "workspaceId": "ws_demo",
  "timezone": "Asia/Seoul",
  "isSynthetic": true,
  "source": "demo",
  "batchId": "batch_demo_01",
  "exportedAt": "2026-12-14T01:00:00Z",
  "channels": [
    {"id":"ch_demo_brand","platform":"instagram","role":"brand","label":"브랜드 Instagram (가상)","externalId":null,"updatedAt":"2026-12-14T01:00:00Z","revision":1},
    {"id":"ch_demo_listing","platform":"instagram","role":"listing","label":"매물 Instagram (가상)","externalId":null,"updatedAt":"2026-12-14T01:00:00Z","revision":1},
    {"id":"ch_demo_youtube","platform":"youtube","role":"video","label":"YouTube (가상)","externalId":null,"updatedAt":"2026-12-14T01:00:00Z","revision":1}
  ],
  "references": [
    {"id":"ref_demo_01","platform":"instagram","externalId":"demo_ig_ref_01","canonicalUrl":"https://example.invalid/reel/demo-01","accountLabel":"가상 채널 A","capturedAt":"2026-12-14T01:00:00Z","metrics":{"views":12000,"likes":315,"saves":null},"evidenceByMetric":{"views":"e_snap","likes":"e_snap","saves":"e_unavailable"},"hook":{"first3sText":"월세가 같아도 순이익은 다릅니다","visual":"임대료와 운영비를 두 칸으로 비교"},"tags":["운영비","숫자형"],"memo":"구조만 참고","reuseStatus":"planned","evidenceRef":"e_snap","updatedAt":"2026-12-14T01:00:00Z","revision":1}
  ],
  "posts": [
    {"id":"post_demo_ig","channelId":"ch_demo_brand","externalId":"demo_ig_01","format":"reel","title":"가상 수익률 카드","publishedAt":"2026-11-08T00:00:00Z","url":"https://example.invalid/reel/demo-own-01","evidenceRef":"e_snap","updatedAt":"2026-12-14T01:00:00Z","revision":1},
    {"id":"post_demo_yt","channelId":"ch_demo_youtube","externalId":"demo_yt_01","format":"short","title":"가상 조달비용 쇼츠","publishedAt":"2026-11-15T00:00:00Z","url":"https://example.invalid/watch/demo-yt-01","evidenceRef":"e_snap","updatedAt":"2026-12-14T01:00:00Z","revision":1}
  ],
  "metricSnapshots": [
    {"id":"s_ig_07","postId":"post_demo_ig","localDate":"2026-12-07","capturedAt":"2026-12-07T01:00:00Z","metricScope":"media.lifetime.observed","definitionVersion":"demo-v1","values":{"views":1000,"likes":40,"comments":5,"saves":null,"shares":null},"evidenceByMetric":{"views":"e_2026-12-07","likes":"e_2026-12-07","comments":"e_2026-12-07","saves":"e_unavailable","shares":"e_unavailable"},"updatedAt":"2026-12-14T01:00:00Z","revision":1},
    {"id":"s_ig_14","postId":"post_demo_ig","localDate":"2026-12-14","capturedAt":"2026-12-14T01:00:00Z","metricScope":"media.lifetime.observed","definitionVersion":"demo-v1","values":{"views":1450,"likes":57,"comments":8,"saves":null,"shares":null},"evidenceByMetric":{"views":"e_2026-12-14","likes":"e_2026-12-14","comments":"e_2026-12-14","saves":"e_unavailable","shares":"e_unavailable"},"updatedAt":"2026-12-14T01:00:00Z","revision":1},
    {"id":"s_yt_16","postId":"post_demo_yt","localDate":"2026-11-16","capturedAt":"2026-11-16T01:00:00Z","metricScope":"media.lifetime.observed","definitionVersion":"demo-v1","values":{"views":500,"likes":23,"comments":1,"saves":null,"shares":null},"evidenceByMetric":{"views":"e_2026-11-16","likes":"e_2026-11-16","comments":"e_2026-11-16","saves":"e_unavailable","shares":"e_unavailable"},"updatedAt":"2026-12-14T01:00:00Z","revision":1},
    {"id":"s_yt_14","postId":"post_demo_yt","localDate":"2026-12-14","capturedAt":"2026-12-14T01:00:00Z","metricScope":"media.lifetime.observed","definitionVersion":"demo-v1","values":{"views":2500,"likes":110,"comments":9,"saves":null,"shares":null},"evidenceByMetric":{"views":"e_2026-12-14","likes":"e_2026-12-14","comments":"e_2026-12-14","saves":"e_unavailable","shares":"e_unavailable"},"updatedAt":"2026-12-14T01:00:00Z","revision":1}
  ],
  "contentItems": [
    {"id":"item_demo_01","channelId":"ch_demo_listing","format":"reel","title":"가상 매물 소개","stage":"editing","ownerId":"role_editor","scheduledAt":"2026-12-17T00:00:00Z","publishedAt":null,"postId":null,"referenceIds":["ref_demo_01"],"assetIds":["asset_demo_01"],"taskIds":["task_demo_01"],"evidenceRef":"e_plan","updatedAt":"2026-12-14T01:00:00Z","revision":2}
  ],
  "assets": [
    {"id":"asset_demo_01","kind":"video_9_16","title":"가상 릴스 편집본","mimeType":"video/mp4","width":1080,"height":1920,"durationMs":14000,"access":"placeholder","url":"https://example.invalid/files/mock-reel.mp4","evidenceRef":"e_plan","updatedAt":"2026-12-14T01:00:00Z","revision":1}
  ],
  "handoffs": [
    {"id":"task_demo_01","itemId":"item_demo_01","kind":"copy_draft","from":"udong","to":"dongdong","status":"awaiting_review","inputRefs":["ref_demo_01"],"baseItemRevision":2,"output":{"draftText":"월세보다 먼저, 실제 남는 돈을 보세요.","notes":"가짜 문구"},"approval":null,"evidenceRef":"e_plan","updatedAt":"2026-12-14T01:00:00Z","revision":1}
  ],
  "evidence": {
    "e_snap": {"origin":"synthetic","status":"추정","sourceLabel":"가짜 관측 예시","sourceUrl":null,"asOf":"2026-12-14T01:00:00Z"},
    "e_unavailable": {"origin":"unavailable","status":"미확인","reason":"NOT_EXPORTED","sourceLabel":null,"sourceUrl":null,"asOf":null},
    "e_plan": {"origin":"synthetic","status":"추정","sourceLabel":"가짜 제작 예시","sourceUrl":null,"asOf":"2026-12-14T01:00:00Z"},
    "e_2026-12-07": {"origin":"synthetic","status":"추정","sourceLabel":"가짜 일별 스냅샷","sourceUrl":null,"asOf":"2026-12-07T01:00:00Z"},
    "e_2026-12-14": {"origin":"synthetic","status":"추정","sourceLabel":"가짜 일별 스냅샷","sourceUrl":null,"asOf":"2026-12-14T01:00:00Z"},
    "e_2026-11-16": {"origin":"synthetic","status":"추정","sourceLabel":"가짜 일별 스냅샷","sourceUrl":null,"asOf":"2026-11-16T01:00:00Z"}
  }
}
```

**확실한 것:** 출처/기준일/신뢰도를 값과 분리하고 관측 시각을 모르면 null을 유지한다.  
**가정한 것:** 운영 보고서의 날짜 경계는 KST, 예시 수치는 계산 검증용이다.  
**미확인:** 우동이의 원본 열 이름, 실제 데이터 보관·권한 계약.

## ④ GitHub 레포 트리

```text
content-agent-dashboard/
├─ README.md                         # 가짜 데이터 로컬 실행·합격 기준
├─ .gitignore                        # 실제 exports, .env, 계정 설정 제외
├─ docs/                             # Pages 배포 대상으로 이 폴더만 설정
│  ├─ .nojekyll
│  ├─ index.html                     # 앱 쉘, 탭·발표 레이아웃
│  ├─ styles/{base,layout,components,print}.css
│  ├─ js/
│  │  ├─ router.js                   # 해시 라우팅
│  │  ├─ screens/{metrics,references,pipeline,collab,settings}.js
│  │  ├─ domain/{normalize,validate,metrics,merge}.js
│  │  ├─ store/{indexed-db,backup}.js
│  │  └─ adapters/{mock,udong-import,manual-import,youtube,meta}.js
│  │                                 # youtube/meta 초기에는 연결 없음 상태만 반환
│  ├─ schemas/workspace.v1.schema.json
│  └─ fixtures/workspace.demo.json
├─ tests/{fixture,metrics,merge,import}.test.js
└─ design/content-agent-plan-v1.md
```

모듈은 바닐라 JS·ES Modules, 상대경로(`./`) 사용. 정적 경로 밖의 실제 파일은 사용자 선택으로만 읽고 레포에 복사하지 않는다. 테스트는 위 fixture와 가짜 오류 파일만 사용한다.

**확실한 것:** 파일 트리와 스키마를 구현의 경계로 삼고, 운영 키나 토큰 파일은 만들지 않는다.  
**가정한 것:** 웹앱 이름·배포 폴더는 제안안이다.  
**미확인:** 실제 레포 가시성·Pages 설정.

## ⑤ 데이터 연동·인증

문서 확인일 2026-12-14. 아래는 기능 설계용 공개 문서이며 실제 API 호출은 하지 않았다.

### YouTube · 읽기 전용 직접 연동 1순위(2단계)

| 용도 | 경로 및 범위 |
|---|---|
| 채널·영상 찾기 | `GET https://www.googleapis.com/youtube/v3/channels` (`id`, `part=contentDetails,statistics`) → `relatedPlaylists.uploads` → `GET …/youtube/v3/playlistItems` (`playlistId`, `part=contentDetails`, `pageToken`) → `GET …/youtube/v3/videos` (`id` 목록, `part=snippet,statistics,contentDetails`). 공개 조회는 제한된 프로젝트 API 키로 가능, 비공개/본인 인증이 필요한 경로는 Google OAuth `https://www.googleapis.com/auth/youtube.readonly`. 업로드·관리 권한 없음. [channels.list](https://developers.google.com/youtube/v3/docs/channels/list) · [playlistItems.list](https://developers.google.com/youtube/v3/docs/playlistItems/list) · [videos.list](https://developers.google.com/youtube/v3/docs/videos/list) · [OAuth](https://developers.google.com/youtube/v3/guides/authentication) |
| 지표·분류 | `viewCount`, `likeCount`, `commentCount`를 읽되 누락·비공개·제한 여부를 따로 표시. **일별 이력·공유·저장수는 Data API의 영상 통계 필드가 아니다.** 쇼츠 조회는 시작·재재생을 포함하는 정의로, 참여 조회(engaged views)와 별개. 영상 길이만으로 쇼츠를 확정하지 말고 설정에서 수동 태그(미분류 허용). [영상 통계](https://developers.google.com/youtube/v3/docs/videos#statistics) |
| 앱 안에서 기간별 성과가 꼭 필요할 때 | 소유자 승인 후 별도 YouTube Analytics API `GET https://youtubeanalytics.googleapis.com/v2/reports`, 채널 `ids=channel==MINE`, 날짜·지표 및 지원되는 차원/필터. 비수익 대시보드 스코프 `yt-analytics.readonly`와 `youtube.readonly`(메서드 문서의 현재 추가 요구). `shares` 및 보고서별 `videosAddedToPlaylists` 후보, 후자는 인스타 ‘저장’과 동등하지 않아 ‘재생목록 추가’로 표시. 권한 승인·실제 지원 조합·할당량은 미확인. [reports.query](https://developers.google.com/youtube/analytics/reference/reports/query) · [지표](https://developers.google.com/youtube/analytics/metrics) · [채널 보고서](https://developers.google.com/youtube/analytics/channel_reports) |
| 쿼터·보관 | 공식 기본치: 위 목록 메서드 **각 1유닛/요청**, 추가 페이지도 별도; 그 밖의 일반 요청 기본 **일 10,000유닛**, `search.list`·`videos.insert` 별도 일 100회 버킷, 정산은 미국 태평양 자정. 이 앱은 search·insert 불필요. 예시 1채널·50영상: uploads 목록 1페이지+채널 1+영상 배치 1 = **3유닛 계산치**(재시도 제외). 실제 프로젝트 쿼터는 콘솔에서 확인. 공개 API 통계 역사본을 30일 초과 저장하지 않으며 갱신을 과거 스냅샷의 보관 연장으로 쓰지 않는다. 정책·승인 확인 전 API 수치로 파생 지표 생성, 플랫폼 합산, 장기 보존은 비활성. 운영 7/28일은 승인된 Analytics 기간 보고 또는 허용된 가져오기로 제공하고, 단순 누적 차이는 샘플·허용 범위에서만 사용. [공식 쿼터](https://developers.google.com/youtube/data/determine_quota_cost) · [개발자 정책](https://developers.google.com/youtube/terms/developer-policies) · [추가지표·저장 정책](https://developers.google.com/youtube/terms/derived-metrics-policy) |

### Instagram · 우동이 가져오기 1순위, 직접 인사이트 2순위(3단계)

- 우동이 JSON/CSV의 레퍼런스·캘린더·허용된 인사이트를 먼저 연결. 운영자는 누락값만 승인된 수동 파일로 보완한다. 공개 URL은 링크로 두고 페이지 자동 수집·타인 영상 복사·저장수 추정은 하지 않는다.
- 본인이 권한을 부여한 **프로 계정(Business/Creator)**의 콘텐츠: `GET /{ig-user-id}/media` 목록, `GET /{ig-media-id}/insights` 게시물, `GET /{ig-user-id}/insights` 계정. 경로 앞에 로그인 방식의 호스트와 문서 검증된 버전을 붙인다. Instagram Login: `graph.instagram.com`, `instagram_business_basic` + `instagram_business_manage_insights`. Facebook Login: `graph.facebook.com`, 연결된 Facebook 페이지, `instagram_basic` + `instagram_manage_insights` + `pages_read_engagement`; 페이지 역할 부여 방식에 따른 추가 권한과 계정 검색용 권한은 승인된 설정에서 확인. Meta는 앱에 등록한 자신이 관리하는 프로 계정과 외부 계정에 대해 접근 레벨을 구분한다. **타사 저장 게시물·타인 릴스의 비공개 지표를 읽는 통로가 아니다.** [Meta 공식 인사이트/권한](https://developers.facebook.com/documentation/instagram-platform/insights) · [IG User Media](https://developers.facebook.com/docs/instagram-api/reference/ig-user/media/)
- 릴스 후보: `views`, `likes`, `comments`, `saved`→saves, `shares`. 계정/게시물, 유기적/광고포함, 교차 게시 조회를 서로 다르게 저장한다. 미디어 종류·버전·토큰별 지원표를 고정하고 지원 안 되거나 빈 응답이면 null; 지연과 최신 기준일도 노출. 실제 계정 유형·권한·승인·활성 버전·일별 호출 한도는 **미확인**, 일괄 고정 한도 숫자를 쓰지 않는다. [미디어 지표·지원표](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights) · [Meta 호출 제한](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)

### 비밀값과 배포

- **GitHub Pages는 비공개 레포여도 게시 사이트가 자동 비공개가 아니다.** 방문자에게 제공하는 JS·JSON·빌드 산출물·소스맵에는 API 키, client secret, 토큰, 운영 export를 넣지 않는다. Actions 시크릿도 번들에 주입하면 공개된다. 1단계는 가짜 샘플만 배포. [Pages 가시성](https://docs.github.com/en/enterprise-cloud@latest/pages/getting-started-with-github-pages/creating-a-github-pages-site)
- 운영 연동 추천: 인증된 백엔드/Apps Script가 허용된 읽기 경로만 조회하고, 화면에는 필요한 결과만 응답. Apps Script를 고르면 회사 권한 제한 및 서버 검증, Script Properties(편집자 접근 제한) 또는 전용 비밀 관리, UrlFetchApp 서버 호출, 캐시·속도제한·로그 마스킹 적용. Pages와 교차 출처 인증이 불확실하면 Apps Script HTML Service에 화면을 함께 두거나 인증 프록시를 사용한다. 웹앱을 ‘누구나’로 열어 키를 대리 호출하게 만들지 않는다. [웹앱](https://developers.google.com/apps-script/guides/web) · [Script Properties](https://developers.google.com/apps-script/guides/properties) · [UrlFetchApp](https://developers.google.com/apps-script/reference/url-fetch/url-fetch-app)
- 로컬 테스트에서만 사용자가 **공개 YouTube 조회용 제한 키**를 세션 메모리에 직접 입력할 수 있다. 네트워크·개발자도구에 보이므로 비밀 토큰 용도가 아니다. 브라우저 암호화는 로컬 캐시의 저장 중 보호에만 쓰고 자동 복호화 키와 운영 토큰을 JS에 같이 저장하지 않는다. 팀 운영은 서버 보관·접근 통제·철회/삭제 정책을 먼저 확정한다.

**확실한 것:** 공개 API의 필드·문서상 권한과 회사 계정에서 확인된 권한은 다르다.  
**가정한 것:** 실연결 시 YouTube는 읽기 전용, Instagram은 가져오기 우선, 유료 광고 성과는 별도다.  
**미확인:** 유튜브 채널 ID, 프로젝트 쿼터, Meta 앱 승인·실측 KPI 범위, 우동이 실제 export에 들어가는 권한별 필드.

## ⑥ 구현 순서

1. **정적 MVP: Codex는 여기만 바로 구현.** 위 5탭 스켈레톤, 데모 JSON 로딩, 레퍼런스 필터·중복방지, 성과 7/28일·미확인, 캘린더/칸반 상태 편집, 협업 초안·승인·충돌 패널, JSON/CSV 미리보기·저장·백업을 만든다. 360/390px 폰·가로 아이패드·PC 확인. 합격: 같은 batch 재적용 0건, 오래된 revision 충돌, 0과 null 구분, 가짜 fixture에서 +450/+2,000 계산, 비연결 상태에서 외부 API 호출·발행 실행 0건. 가져온 텍스트는 HTML이 아닌 텍스트로 렌더한다.
2. **승인 후 읽기 연동.** 우동이 실제 열 매핑을 먼저 확정하고 YouTube Data API v3 읽기 어댑터를 연결. 조회 실패·권한 철회·할당량·보존기간을 검증하며 Analytics는 별도 승인. 운영 데이터는 공개 호스팅·레포로 내보내지 않는다.
3. **팀 운영.** 공용 권한·동시 수정·승인 이력, 담당자별 보기, 필요한 경우에만 본인 Instagram 인사이트 연결 검토. 예약·발행 버튼으로 플랫폼에 실제 실행하는 작업은 별도 설계·별도 승인.

**확실한 것:** 1단계는 계정·API 없이 시작 가능하다.  
**가정한 것:** 이후 연동은 실제 문서·동의·권한이 맞을 때만 켠다.  
**미확인:** 계정 준비 시점, 운영 규모와 알림 요구.

## ⑦ 결정이 필요한 것

| 결정 | 추천 |
|---|---|
| 운영 저장소 | 1단계 IndexedDB+백업. 둘 이상이 동시에 편집하면 비공개 중앙 저장소로 이전. |
| 캘린더 원본 | 우동이 일정은 가져온 외부 원본으로 표시하고, 제작 상태·완성 파일·승인은 새 앱을 기준으로 관리. 변경 권한을 나눈다. |
| YouTube 지표 범위 | 첫 연결은 공개 조회·좋아요·댓글. 공유나 기간별 정확한 조회가 의사결정에 필요할 때만 Analytics 승인. |
| 대시보드 공개 범위 | 가짜 데모만 Pages. 실운영은 인증 붙은 별도 호스팅을 기본값으로 하고, 발표/외부 공유와 관리자 화면을 분리. |
| 최종 승인자 | 영운님 또는 지정 담당자 한 명. AI는 초안만 쓰고 게시/예약 실행 권한을 넣지 않는다. |

**확실한 것:** 이 파일은 설계서이며 계정·레포·발행 상태를 바꾸지 않았다.  
**가정한 것:** 운영자 확인 전에도 가짜 데모 구현은 독립적으로 가능하다.  
**미확인:** 위 5가지의 최종 선택과 계정 권한.
