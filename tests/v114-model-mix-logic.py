#!/usr/bin/env python3
"""클린잇 CleanEat v1.1.4 — 후보 조합·429 폴백 로직 검증 (브라우저 없이 실행).

이 작업 환경에는 Playwright 브라우저가 실행되지 않아(libnspr4.so 없음)
`tests/v114-model-mix-test.py`(UI 전체 검증) 대신, app.js에서 **실제로 배포되는
모델 선택·폴백 코드 구간을 그대로 떼어 내** QuickJS로 실행해 검증한다.

확인하는 것
  1) 목록이 3.8 계열만 5개여도 후보 4개가 계열로 섞여
     flash-lite와 gemini-2.0-flash(또는 gemini-flash-latest)가 들어가는지
  2) 3.8 flash·lite·2.5-flash-lite가 모두 429면 gemini-2.0-flash로 넘어가 성공하는지
  3) 성공 모델이 세션 1순위(cleaneat.modelGood)로 기록되고 429 모델을 반복 호출하지 않는지
  4) 후보가 전부 404면 목록을 새로 받아 아직 안 써 본 후보로 한 번 더 시도하는지
  5) 429만으로는 목록 재조회를 하지 않는지

사용법: python3 tests/v114-model-mix-logic.py
"""
import json
import pathlib
import sys

import quickjs

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = (ROOT / "app.js").read_text(encoding="utf-8")

START = "var GEMINI_BASE ="
END = "var SCAN_PROMPT = ["
if START not in APP or END not in APP:
    print("app.js에서 모델 선택 구간을 찾지 못했습니다")
    sys.exit(2)
SLICE = APP[APP.index(START):APP.index(END)]

results = []


def ok(name, cond, extra=""):
    results.append((bool(cond), name, extra))
    print(("PASS  " if cond else "FAIL  ") + name + (("  · " + str(extra)) if extra and not cond else ""))


HARNESS = r"""
/* ── 테스트용 최소 환경 ─────────────────────────────────────── */
var __store = {};
var sessionStorage = {
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(__store, k) ? __store[k] : null; },
  setItem: function (k, v) { __store[k] = String(v); },
  removeItem: function (k) { delete __store[k]; }
};
var state = { model: '' };
function apiError(res, text) { return 'API 오류 ' + res.status; }

/* 시나리오: 모델별 응답. window.__scenario 에 넣는다. */
var __calls = [];
var __listCalls = 0;
function __resp(status, obj) {
  return {
    ok: status >= 200 && status < 300, status: status,
    text: async function () { return obj ? JSON.stringify(obj) : ''; },
    json: async function () { return obj || {}; }
  };
}
async function fetch(url, opts) {
  if (/:generateContent/.test(url)) {
    var model = url.split('/models/')[1].split(':')[0];
    __calls.push(model);
    var act = Object.prototype.hasOwnProperty.call(__scenario, model) ? __scenario[model] : (__scenario.__default || 'ok');
    if (act === 'ok') return __resp(200, { candidates: [{ content: { parts: [{ text: '{}' }] } }] });
    if (act === '429') return __resp(429, { error: { code: 429, message: 'Quota exceeded, limit: 0', status: 'RESOURCE_EXHAUSTED' } });
    if (act === '404') return __resp(404, { error: { code: 404, message: 'This model is no longer available', status: 'NOT_FOUND' } });
    return __resp(500, { error: { code: 500, message: 'boom' } });
  }
  if (/\/v1beta\/models/.test(url)) {
    __listCalls += 1;
    if (__scenario.__list === 'fail') return __resp(403, { error: { code: 403, message: 'denied' } });
    return __resp(200, { models: __discovery });
  }
  return __resp(404, {});
}
var __scenario = {};
var __discovery = [];
var __done = null;
function __run(p) { p.then(function (v) { __done = v; }, function (e) { __done = { error: String(e && e.message || e) }; }); }
"""
CODE = SLICE + r"""
/* ── 검사 구간 ─────────────────────────────────────────────── */
var __out = {};

/* 1) 3.8 계열만 5개 → 후보 4개 계열 조합 */
__discovery = [
  { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemini-3.8-flash-lite', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemini-3.8-pro', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
  { name: 'models/gemini-2.5-flash-preview-tts', supportedGenerationMethods: ['generateContent'] }
];
__store = {};
__run(modelCandidates('AIzaSyTEST_key_A').then(function (list) {
  __out.cands = list;
  return modelCandidates('AIzaSyTEST_key_A', list);
}).then(function (rest) {
  __out.rest = rest;
  /* 2) 3.8 flash·lite·2.5-flash-lite 429 → 2.0-flash 성공 */
  __calls = []; __listCalls = 0; __store = {};
  __scenario = { __list: 'ok', __default: '429', 'gemini-2.0-flash': 'ok' };
  return callGemini('AIzaSyTEST_key_A', { contents: [] }).then(function (r) {
    __out.cg1 = { model: r.model || '', failed: !!r.failed, tried: r.tried || [], calls: __calls.slice() };
    __out.good1 = JSON.parse(sessionStorage.getItem('cleaneat.modelGood') || 'null');
    __out.list1 = __listCalls;
    /* 3) 후보가 전부 404 → 목록 새로 받아 새 후보로 재시도 */
    __calls = []; __listCalls = 0; __store = {};
    __scenario = { __list: 'ok', __default: '404', 'gemini-3.5-flash': 'ok' };
    return callGemini('AIzaSyTEST_key_A', { contents: [] }).then(function (r2) {
      __out.cg2 = { model: r2.model || '', failed: !!r2.failed, calls: __calls.slice() };
      __out.list2 = __listCalls;
      /* 4) 전부 429 → 목록 재조회 없이 한도 안내 */
      __calls = []; __listCalls = 0; __store = {};
      __scenario = { __list: 'ok', __default: '429' };
      return callGemini('AIzaSyTEST_key_A', { contents: [] }).then(function () {
        __out.cg3 = { model: 'ok' };
      }, function (e) {
        __out.cg3 = { error: String(e.message || e), calls: __calls.slice(), lists: __listCalls };
      });
    });
  });
}));
"""


def main():
    ctx = quickjs.Context()
    ctx.eval(HARNESS)
    ctx.eval(CODE)
    for _ in range(20000):
        if ctx.execute_pending_job() is False:
            break
    out = json.loads(ctx.eval("JSON.stringify(__out)"))
    cands = out.get("cands") or []
    print("후보:", cands)
    ok("후보는 최대 4개", 1 <= len(cands) <= 4, cands)
    ok("후보 중복 없음", len(cands) == len(set(cands)), cands)
    ok("1순위 = 최신 flash (gemini-3.8-flash)", bool(cands) and cands[0] == "gemini-3.8-flash", cands)
    ok("pro 모델 제외", not any("pro" in c for c in cands), cands)
    ok("tts·embedding 제외", not any("tts" in c or "embedding" in c for c in cands), cands)
    ok("flash-lite 포함", any("flash-lite" in c for c in cands), cands)
    ok("2.0-flash 또는 flash-latest 포함",
       any(c in ("gemini-2.0-flash", "gemini-flash-latest") for c in cands), cands)
    ok("무료 한도 넉넉한 2.5-flash-lite 포함", "gemini-2.5-flash-lite" in cands, cands)
    rest = out.get("rest") or []
    ok("앞 후보를 뺀 다음 후보가 겹치지 않음", bool(rest) and not (set(rest) & set(cands)), rest)
    print("다음 후보:", rest)

    cg1 = out.get("cg1") or {}
    calls1 = cg1.get("calls") or []
    print("\n[2] 429 폴백 호출 순서:", calls1)
    ok("2.0-flash로 폴백해 성공", cg1.get("model") == "gemini-2.0-flash", cg1)
    ok("3.8-flash → flash-lite → 2.0-flash 순서", calls1[:3] and calls1[0] == "gemini-3.8-flash"
       and any("flash-lite" in c for c in calls1[1:3]) and calls1.index("gemini-2.0-flash") >= 2, calls1)
    ok("429 낸 모델 반복 호출 없음", len(calls1) == len(set(calls1)), calls1)
    good = out.get("good1") or {}
    ok("성공 모델이 세션 1순위로 기록", good.get("id") == "gemini-2.0-flash", good)
    ok("429일 때 목록 재조회 안 함", out.get("list1") == 1, out.get("list1"))

    cg2 = out.get("cg2") or {}
    calls2 = cg2.get("calls") or []
    print("\n[3] 전부 404 → 재시도 호출 순서:", calls2)
    ok("전부 404면 새 후보로 재시도해 성공", cg2.get("model") == "gemini-3.5-flash", cg2)
    ok("1·2차 후보 중복 없음", len(calls2) == len(set(calls2)), calls2)
    ok("404일 때 목록을 한 번 더 받음", out.get("list2") == 2, out.get("list2"))

    cg3 = out.get("cg3") or {}
    print("\n[4] 전부 429 안내:", cg3.get("error"))
    ok("전부 429면 한도 안내", "한도" in (cg3.get("error") or ""), cg3)
    ok("429만으로는 목록 재조회 안 함", cg3.get("lists") == 1, cg3.get("lists"))

    passed = sum(1 for c, _, _ in results if c)
    print("\n%d / %d PASS" % (passed, len(results)))
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
