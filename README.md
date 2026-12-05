# 클린잇 CleanEat — AI 성분·식단 스캐너

원철프로그램연구소의 수익화 앱 1번 타자. 식품 성분표 사진 한 장으로 **가족 기준 건강 점수·첨가물 판독·대체 식품**을 보여 주고, 체형·목표를 입력하면 **맞춤 식단**까지 짜 주는 모바일 퍼스트 PWA입니다.

- 라이브: `https://uuyt556-ux.github.io/cleaneat-ai/` (GitHub Pages, 2026-12-05 배포)
- 운영: 원철프로그램연구소 · 문의 `uuyt556@gmail.com`
- 버전: 1.1.2 (2026-12-05)

## 화면 구성 (카테고리)

| 탭 | 내용 |
|---|---|
| 📷 스캔 | 사진 업로드(파일/카메라) · 가족 프로필 4종 · 실전 샘플 · Gemini 키 설정 |
| 🍱 제품 | 면·간편식 / 음료·유제품 / 간식·과자 / 도시락·외식 카테고리별 샘플과 읽는 법 |
| 🍽️ 식단 | 체형·체중 입력 → BMR·TDEE·목표 kcal·탄단지 계산 → Day 1 무료, 7일 식단+장보기 잠금 |
| 🗂️ 보관함 | 스캔 히스토리 (패스 회원) |
| ⚙ 설정 | 이용권·API 키·기본 프로필·데이터·쿠팡 제휴 토글 |

### 상세 분석 리포트 (결과 화면)
1. **영양 밸런스** (무료) — 원형 SVG 게이지, A~F 등급, 1줄 요약, 5종 영양 바
2. **첨가물·원재료 판독** (유료 잠금) — 원재료명, 프로필 맞춤 위험 성분·첨가물
3. **대체 식품 추천** (1번은 무료, 2·3번 유료 잠금) — 더 건강한 대안 3가지 + 쿠팡 최저가 버튼

## 수익화 구조

- 월간 패스 6,900원 / 연간 패스 59,000원(월 4,917원꼴) / 평생 소장 89,000원
- 카카오뱅크 계좌이체 `3333-06-3329778` (예금주 이원철) + 이용권 코드 등록
- 무료 회원: 하루 3회 스캔, Day 1 식단, 영양 밸런스, **대체 식품 1순위(쿠팡 최저가 버튼·고지 포함)**까지
- 코드 형식 `CE-<등급>-<페이로드 3자><체크섬 2자>` (M·Y·L·F)
  - 발급: `python3 scripts/make_vouchers.py --prefix Y --count 10`
  - 체크섬이 맞아야 열리므로 아무 문자열은 통과하지 않습니다.

## 기술

- 순수 HTML/CSS/JS (빌드 없음), `engine.js` 분석 엔진 + `app.js` UI
- Gemini — 사용자가 자기 API 키를 등록하면 사진을 실제로 분석 (`responseSchema` JSON).
  모델명은 고정하지 않고 `GET /v1beta/models`로 그 키가 쓸 수 있는 모델을 받아 최신 Flash부터 시도하며,
  모델이 종료·미지원(404/`no longer available`)이면 다음 모델로 자동 폴백합니다(세션 캐시 6시간).
  무료 등급 할당량·서버 혼잡(**429/503**)도 다음 모델로 넘어가 재시도하고, 모든 후보가 429일 때만 한도 안내를 띄웁니다.
  사진은 보내기 전에 **긴 변 1280px · JPEG 0.82**로 줄여(보통 150KB 안팎) 이미지 토큰·전송 시간을 아낍니다.
- 키가 없으면 샘플·시뮬레이션 엔진으로 동작하며 외부 전송 없음
- 모든 기록은 localStorage. 서버 없음
- PWA: `manifest.json`, `sw.js`, 아이콘 192/512/maskable, 오프라인 셸 캐시
- `color-scheme: light only` — 삼성 인터넷 다크모드 강제 반전 방지

## 로컬 실행

```bash
cd work/food-scan-ai
python3 -m http.server 8123
# http://localhost:8123
```

## 검증

```bash
python3 tests/ui-test.py                 # 모바일 390px + PC 1280px 렌더/동작/스크린샷
python3 tests/model-fallback-test.py     # Gemini 모델 자동 탐색·폴백 + 무료 1순위 대체식품
python3 tests/rate-limit-fallback-test.py # 429/503 자동 폴백 + 이미지 1280px·0.82 축소
```
결과 스크린샷은 `screenshots/`에 저장됩니다.

## 쿠팡 파트너스 설정

`app.js` 상단에 실제 파트너스 링크 8종이 연결돼 있습니다 (파트너스 ID `AF1487368`, 채널 `CleanEat`).

| 키 | 상품 | 가격 |
|---|---|---|
| 알룰로스 | 마이노멀 저당 알룰로스 500g | 7,900원 |
| 아몬드브리즈 | 매일 바이오 아몬드브리즈 언스위트 190ml×24 | 15,900원 |
| 곤약면 | 삼호 곤약면 200g×6 | 7,860원 |
| 레몬주스 | 유로푸드 유기농 레몬주스 500ml | 6,340원 |
| 닭가슴살 | 하림 맛닭가슴살 100g×5 | 11,790원 |
| 곤약밥 | 햇반 현미귀리곤약밥 150g×6 | 11,960원 |
| 저당드레싱 | 비비드키친 저당 참깨소이 드레싱 200g | 3,190원 |
| 롤드오트 | 냉장고 쏙 롤드 오트 2.5kg | 10,800원 |

```js
var ENABLE_COUPANG_PARTNERS = true;
var PARTNER_LINKS = { '곤약면': 'https://link.coupang.com/a/jeqjHIPrKm', ... };
var PRODUCT_MAP = { '삼호 곤약면 저염 라면': '곤약면', '닭가슴살': '닭가슴살', ... };
```

- 매핑에 없는 품목은 `https://www.coupang.com/np/search?q=<품목명>` 검색으로 연결됩니다.
- 파트너스 콘솔의 채널 `CleanEat`에 `https://uuyt556-ux.github.io/cleaneat-ai` 사이트를 등록하면 이 앱의 실적이 채널로 분리 집계됩니다.
- Play 스토어 심사용 빌드에서는 `ENABLE_COUPANG_PARTNERS = false`로 두면 모든 제휴 버튼·공정위 문구가 숨겨집니다.
- 공정위 문구는 버튼이 노출되는 카드와 푸터에 자동 표시됩니다.

## 배포 (GitHub Pages)

1. GitHub `uuyt556-ux/cleaneat-ai` (public) 생성
2. 이 폴더의 파일 전체 업로드 (`main` 브랜치)
3. Settings → Pages → Source: `Deploy from a branch`, Branch: `main` / `/ (root)`
4. `https://uuyt556-ux.github.io/cleaneat-ai/` 접속 확인

## 폴더

```
index.html  styles.css  app.js  engine.js
manifest.json  sw.js  privacy.html
icon-180/192/512/maskable-512.png
scripts/make_vouchers.py
tests/ui-test.py
screenshots/
```

## 주의

- 건강 점수·식단은 참고용이며 의학적 진단이 아닙니다.
- API 키는 사용자 기기 localStorage에만 저장되고, 사진은 키를 등록한 경우에만 Google로 전송됩니다.
- 공개 저장소에 발급된 이용권 코드 목록을 올리지 마세요.
