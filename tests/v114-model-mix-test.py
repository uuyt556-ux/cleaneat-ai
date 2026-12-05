#!/usr/bin/env python3
"""클린잇 CleanEat v1.1.4 — 무료 한도 모델(2.5-flash-lite·2.0-flash) 포함 후보 조합 검증.

배경(대표님 제보 2026-12-05): v1.1.3에서도 4개 모델 모두 429.
  → 후보를 최신순 점수로만 4개 잘라 3.x 계열로만 채운 탓에
    무료 한도가 넉넉한 2.5-flash-lite·2.0-flash는 시도조차 못 했다.

확인하는 것
  1) 모델 목록이 3.8 계열 5개만 와도 후보 4개가 계열로 섞여
     flash-lite와 gemini-2.0-flash(또는 gemini-flash-latest)가 반드시 들어가는지
     (중복 없음 · tts/embedding 제외 · pro 제외)
  2) 3.8 flash·lite·2.5-flash-lite가 모두 429여도 gemini-2.0-flash로 폴백해 분석이 성공하는지
  3) 그때 성공 모델이 세션 1순위로 기록되고, 429 낸 모델을 두 번 부르지 않는지
  4) 4개가 모두 404일 때 목록을 새로 받아 아직 안 써 본 후보로 한 번 더 시도하는지
  5) 앱 콘솔 에러 0건

사용법:
    cd work/food-scan-ai
    python3 -m http.server 8130 &
    python3 tests/v114-model-mix-test.py [BASE_URL]
기본 BASE_URL=http://127.0.0.1:8130/
"""
import json
import os
import pathlib
import sys

from playwright.sync_api import sync_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get("BASE_URL", "http://127.0.0.1:8130/")).rstrip("/") + "/"
ROOT = pathlib.Path(__file__).resolve().parent.parent
SAMPLE = ROOT / "tests" / "sample_label.png"
SHOTS = ROOT / "screenshots"
FAKE_KEY = "AIzaSyTESTKEY_cleaneat_QmdlbmlfbW9kZWw"

results = []


def ok(name, cond, extra=""):
    results.append((bool(cond), name, extra))
    print(("PASS  " if cond else "FAIL  ") + name + (("  · " + str(extra)) if extra and not cond else ""))


# 3.8 계열만 5개 — 실제로 무료 키에서 흔히 오는 응답(전부 한도 0/매우 낮음)
MODELS_38_ONLY = {
    "models": [
        {"name": "models/gemini-3.8-flash", "supportedGenerationMethods": ["generateContent", "countTokens"]},
        {"name": "models/gemini-3.8-flash-lite", "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-3.8-pro", "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-3.6-flash", "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-3.5-flash-lite", "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/text-embedding-004", "supportedGenerationMethods": ["embedContent"]},
    ]
}

SCAN_JSON = {
    "product_name": "무료한도 테스트 컵라면",
    "category": "면·간편식",
    "serving": "1봉지(120g)",
    "nutrition": {"kcal": 505, "sodium": 1790, "sugar": 6, "carb": 79, "protein": 10, "fat": 16, "sat_fat": 8, "trans_fat": 0},
    "additive_count": 7,
    "processed_level": 3,
    "ingredients": "밀가루, 팜유, 전분, 정제소금, 글루탐산나트륨",
    "risk_items": [
        {"name": "나트륨", "level": "매우 높음", "why": "하루 권장량의 90%예요.", "affects": ["adult", "sodium"]},
    ],
    "positives": ["조리 시간이 짧아요."],
    "alternatives": [{"emoji": "🍜", "name": "삼호 곤약면 저염 라면", "why": "나트륨이 절반이에요."}],
    "summary": "한 봉지로 하루 나트륨 대부분을 채우는 라면이에요.",
    "confidence": "high",
    "note": "",
}


def rate_limited(model="gemini-3.8-flash"):
    return {
        "error": {
            "code": 429,
            "message": ("You exceeded your current quota, please check your plan and billing details. "
                        "Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, "
                        "limit: 0, model: " + model),
            "status": "RESOURCE_EXHAUSTED",
            "details": [{"@type": "type.googleapis.com/google.rpc.QuotaFailure"}],
        }
    }


def unavailable(model):
    return {
        "error": {
            "code": 404,
            "message": "This model " + model + " is no longer available to new users.",
            "status": "NOT_FOUND",
        }
    }


def gemini_ok():
    return {"candidates": [{"content": {"role": "model", "parts": [{"text": json.dumps(SCAN_JSON, ensure_ascii=False)}]},
                            "finishReason": "STOP"}]}


def new_page(browser):
    ctx = browser.new_context(viewport={"width": 390, "height": 844})
    ctx.add_init_script("localStorage.setItem('cleaneat.apiKey', JSON.stringify(%s));" % json.dumps(FAKE_KEY))
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.on("console", lambda m: errors.append("console: " + m.text)
            if m.type == "error" and "Failed to load resource" not in m.text else None)
    return ctx, page, errors


def model_of(url):
    return url.split("/models/")[1].split(":")[0]


# ── 1) 후보 조합: 3.8 계열만 5개여도 flash-lite·2.0-flash이 들어간다 ─────────
def scenario_candidate_mix():
    print("\n[1] 후보 4개 계열 조합 (목록 = 3.8 계열 5개)")
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx, page, errors = new_page(browser)

        def handle(route):
            if "/v1beta/models" in route.request.url:
                route.fulfill(status=200, content_type="application/json", body=json.dumps(MODELS_38_ONLY))
                return
            route.fulfill(status=429, content_type="application/json", body=json.dumps(rate_limited()))

        page.route("https://generativelanguage.googleapis.com/**", handle)
        page.goto(BASE, wait_until="load")
        page.wait_for_timeout(500)

        cands = page.evaluate("window.__fs.modelCandidates(window.__fs.state.apiKey)")
        ok("후보는 최대 4개", isinstance(cands, list) and 1 <= len(cands) <= 4, cands)
        ok("후보 중복 없음", len(cands) == len(set(cands)), cands)
        ok("1순위 = 최신 flash (gemini-3.8-flash)", bool(cands) and cands[0] == "gemini-3.8-flash", cands)
        ok("pro 모델은 후보에서 제외", not any("pro" in c for c in cands), cands)
        ok("tts·embedding 제외", not any("tts" in c or "embedding" in c for c in cands), cands)
        ok("flash-lite 포함", any("flash-lite" in c for c in cands), cands)
        ok("2.0-flash 또는 flash-latest 포함",
           any(c == "gemini-2.0-flash" or c == "gemini-flash-latest" for c in cands), cands)
        ok("무료 한도 넉넉한 2.5-flash-lite 포함", "gemini-2.5-flash-lite" in cands, cands)
        print("     → 후보: " + " → ".join(cands))

        # 두 번째 호출(skip)은 앞 후보를 빼고 채워지는지
        rest = page.evaluate("window.__fs.modelCandidates(window.__fs.state.apiKey, %s)" % json.dumps(cands))
        ok("앞 후보를 뺀 다음 후보가 서로 다름", bool(rest) and not (set(rest) & set(cands)), rest)
        ok("앱 콘솔 에러 0건", not errors, errors)
        ctx.close()
        browser.close()


# ── 2) 3.8·lite 전부 429 → 2.0-flash로 폴백 성공 ────────────────────────────
def scenario_fallback_to_20flash():
    print("\n[2] 3.8·2.5-flash-lite 429 → gemini-2.0-flash 폴백 성공")
    calls = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx, page, errors = new_page(browser)

        def handle(route):
            url = route.request.url
            calls.append(url)
            if ":generateContent" in url:
                model = model_of(url)
                if model == "gemini-2.0-flash":
                    route.fulfill(status=200, content_type="application/json", body=json.dumps(gemini_ok(), ensure_ascii=False))
                else:
                    route.fulfill(status=429, content_type="application/json",
                                  body=json.dumps(rate_limited(model), ensure_ascii=False))
                return
            if "/v1beta/models" in url:
                route.fulfill(status=200, content_type="application/json", body=json.dumps(MODELS_38_ONLY))
                return
            route.continue_()

        page.route("https://generativelanguage.googleapis.com/**", handle)
        page.goto(BASE, wait_until="load")
        page.wait_for_timeout(500)

        seen_buttons = []

        def poll(t0):
            try:
                t = page.inner_text("#analyzeBtn").strip()
                if t and t not in seen_buttons:
                    seen_buttons.append(t)
            except Exception:
                pass

        page.set_input_files("#fileGallery", str(SAMPLE))
        page.wait_for_timeout(250)
        page.click("#analyzeBtn")
        for _ in range(200):
            poll(0)
            try:
                if not page.evaluate("document.querySelector('#view-result').hidden"):
                    break
            except Exception:
                pass
            page.wait_for_timeout(50)
        page.wait_for_timeout(300)

        gen = [c for c in calls if ":generateContent" in c]
        models = [model_of(c) for c in gen]
        shown = not page.evaluate("document.querySelector('#view-result').hidden")
        ok("429가 이어져도 분석이 끝까지 진행됨", shown, page.inner_text("#toast") if not shown else "")
        ok("1순위 gemini-3.8-flash 시도", bool(models) and models[0] == "gemini-3.8-flash", models)
        ok("3.8-flash-lite 또는 2.5-flash-lite까지 내려옴",
           any(m in ("gemini-3.8-flash-lite", "gemini-2.5-flash-lite") for m in models), models)
        ok("gemini-2.0-flash로 폴백해 성공", "gemini-2.0-flash" in models, models)
        ok("429 낸 모델을 두 번 부르지 않음", len(models) == len(set(models)), models)
        ok("진행 표시 (n/4) 노출", any("(1/4)" in s or "(2/4)" in s or "(3/4)" in s for s in seen_buttons), seen_buttons)
        if shown:
            ok("결과 화면 = AI 사진 분석", page.inner_text("#resultSource").strip() == "AI 사진 분석", page.inner_text("#resultSource"))
            ok("모의 응답 제품명 반영", "무료한도 테스트 컵라면" in page.inner_text("#prodName"), page.inner_text("#prodName"))
        good = page.evaluate("JSON.parse(sessionStorage.getItem('cleaneat.modelGood') || 'null')")
        ok("성공 모델(2.0-flash)이 세션 1순위로 기록", bool(good) and good.get("id") == "gemini-2.0-flash", good)
        ok("분당 재시도의 activeModel도 2.0-flash", page.evaluate("window.__fs.activeModel()") == "gemini-2.0-flash",
           page.evaluate("window.__fs.activeModel()"))
        ok("앱 콘솔 에러 0건", not errors, errors)
        page.screenshot(path=str(SHOTS / "v114-model-mix.png"), full_page=True)
        ctx.close()
        browser.close()


# ── 3) 후보 4개가 모두 404 → 목록 새로 받아 안 써 본 후보로 한 번 더 ─────────
def scenario_all_unavailable_retry():
    print("\n[3] 후보 전부 404 → 목록 재조회 후 새 후보로 재시도")
    calls = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx, page, errors = new_page(browser)

        def handle(route):
            url = route.request.url
            calls.append(url)
            if ":generateContent" in url:
                model = model_of(url)
                # 1차 후보는 모두 종료, 2차에서 처음 보는 3.6-flash만 살아 있다
                if model == "gemini-3.6-flash":
                    route.fulfill(status=200, content_type="application/json", body=json.dumps(gemini_ok(), ensure_ascii=False))
                else:
                    route.fulfill(status=404, content_type="application/json",
                                  body=json.dumps(unavailable(model), ensure_ascii=False))
                return
            if "/v1beta/models" in url:
                route.fulfill(status=200, content_type="application/json", body=json.dumps(MODELS_38_ONLY))
                return
            route.continue_()

        page.route("https://generativelanguage.googleapis.com/**", handle)
        page.goto(BASE, wait_until="load")
        page.wait_for_timeout(500)
        page.set_input_files("#fileGallery", str(SAMPLE))
        page.wait_for_timeout(250)
        page.click("#analyzeBtn")
        try:
            page.wait_for_function("!document.querySelector('#view-result').hidden", timeout=25000)
            shown = True
        except Exception:
            shown = False
        models = [model_of(c) for c in calls if ":generateContent" in c]
        ok("전부 404여도 목록을 새로 받아 분석 성공", shown, models)
        ok("1차·2차 후보가 겹치지 않음", len(models) == len(set(models)), models)
        ok("2차에서 3.6-flash 시도", "gemini-3.6-flash" in models[-4:], models)
        ok("앱 콘솔 에러 0건", not errors, errors)
        ctx.close()
        browser.close()


def run():
    scenario_candidate_mix()
    scenario_fallback_to_20flash()
    scenario_all_unavailable_retry()
    passed = sum(1 for c, _, _ in results if c)
    print("\n%d / %d PASS" % (passed, len(results)))
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(run())
