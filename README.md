# ❤️ 우리의 하트 달력

은혜(❤️)와 윤이(💚) 두 사람의 생리일·예상 생리일·배란일을 한 달력에서 함께 보는 단독 PWA.

- 주소(배포 후): `https://laima0213-web.github.io/heart-calendar/`
- 폰 홈 화면에 추가해 앱처럼 사용합니다.
- **민감한 건강 기록이므로 서버로 보내지 않고 이 폰의 `localStorage`(`heart_calendar_v1`)에만 저장합니다.**

## 기능

- **2인 동시 관리**: `전체` · `❤️ 은혜` · `💚 윤이` 필터 칩, 사람별 요약 카드(다음 예정 D-day · 주기 · 기간)
- **달력 표시**
  - 실제 생리일: 진한 채운 하트 + 연한 배경
  - 예상 생리일: 점선 하트 (앞으로 6개월치 자동 예측)
  - 배란일: 예상 생리 시작일 `-14일` 계산 → `✦ 배란`
  - 가임기: 배란일 앞뒤 5일~1일 연한 점 (설정에서 켜고 끄기)
  - 같은 날 겹치면 하트를 좌우로 나란히 표시(배경도 반반) — 가려지지 않음
- **간편 기록**: 날짜를 누르거나 `+ 오늘 기록하기` → 바텀시트에서 은혜/윤이 선택, 생리 시작일 지정(설정된 기간만큼 자동 채움), 생리 기간 토글(길게/짧게), 간단 메모, 기록 삭제
- **주기 설정 탭**: 주기 21~45일, 생리 기간 2~10일, 자동 평균 계산(기록 2회 이상이면 실제 간격 평균), 가임기 표시, JSON 백업 내보내기/불러오기, 텍스트 붙여넣기 불러오기, 4자리 PIN 앱 잠금(기본 꺼짐)
- **원터치 링크로 불러오기**: `https://laima0213-web.github.io/heart-calendar/#import=<base64url(UTF-8 JSON)>` 링크를 열면 주소창 해시를 즉시 지우고 `sanitizeProfile`로 검증한 뒤 확인 창 → 기록 덮어쓰기 저장 + “N개월치 기록을 불러왔어요!” 토스트. 해시(`#`)는 서버로 전송되지 않습니다. (안드로이드에서 `.json` 첨부파일이 연결 앱으로 열리는 문제 우회)
- **글씨체**: 기존 가족 앱과 같은 `교보손글씨 2019`(로컬 woff)와 `localStorage['haping_font_pref']` 연동(`font-pref.js`, 교보 기준 102%)
- **오프라인 PWA**: `manifest.json` + `sw.js`(cache `heart-calendar-v3`), 아이콘은 `work/period_heart_2_smallhead.png` 마스터로 생성

## 저장 데이터 구조 (`localStorage['heart_calendar_v1']`)

```json
{
  "v": 1,
  "profiles": {
    "mom": { "cycle": 28, "period": 5, "autoAvg": true, "starts": ["2026-12-06"], "days": {"2026-12-06": true}, "memos": {"2026-12-09": "배 아팠어요"} },
    "yun": { "cycle": 28, "period": 5, "autoAvg": true, "starts": [], "days": {}, "memos": {} }
  },
  "ui": { "filter": "all", "showFertile": true, "lastPid": "mom" },
  "lock": { "enabled": false, "pinHash": null, "salt": null }
}
```

- `starts`: 생리 시작일 목록, `days`: 실제 생리일 표시(기간 토글로 켜고 끈 결과), `memos`: 날짜별 메모
- PIN은 `salt + PIN`의 SHA-256 해시만 저장하며 백업 파일에는 포함하지 않습니다.

## 예측 규칙

- 유효 간격: 연속한 시작일 간격 15~60일. 자동 평균이 켜져 있고 기록이 2회 이상이면 그 평균(소수 1자리 반올림)을 주기로 사용, 아니면 설정한 주기 사용.
- 다음 예정일 = 오늘 이전 마지막 시작일 + 주기. 지났으면 `N일 지남`, 오늘이면 `오늘 예정`, 남았으면 `D-N`.
- 예상 생리일 = 다음 예정일부터 주기 간격으로 약 6개월(190일)까지, 기간만큼 채움.
- 배란일 = 각 예상 생리 시작일 − 14일, 가임기 = 배란일 −5일 ~ +1일.

## 파일

- `index.html` · `styles.css` · `app.js` · `font-pref.js`
- `fonts/KyoboHandwriting2019.woff`
- `manifest.json` · `sw.js`
- `icon-192.png` · `icon-512.png` · `icon-maskable-512.png`(안전영역 76% + 크림색 패딩) · `icon-180.png` · `favicon-96.png`
