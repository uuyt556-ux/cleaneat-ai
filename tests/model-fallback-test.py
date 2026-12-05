#!/usr/bin/env python3
"""클린잇 CleanEat — Gemini 모델 자동 탐색·폴백 + 무료 첫 대체식품 검증. (v1.1.4 기준)

가짜 API 키로 /v1beta/models 목록을 모의하고,
가장 먼저 고르는 최신 모델이 404 "no longer available"을 돌려주면
다음 후보(무료 한도가 넉넉한 gemini-2.5-flash-lite)로 자동 폴백해 분석이 성공하는지 확인한다.

사용법:
    python3 -m http.server 8130 &       # work/food-scan-ai 에서
    python3 tests/model-fallback-test.py [BASE_URL]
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
FAKE_KEY = "AIzaSyTESTKEY_cleaneat_QmdlbmlfbW9kZWw"

results = []


def ok(name, cond, extra=""):
    results.append((bool(cond), name, extra))
    print(("PASS  " if cond else "FAIL  ") + name + (("  · " + str(extra)) if extra and not cond else ""))


MODELS = {
    "models": [
        {"name": "models/gemini-2.5-flash", "supportedGenerationMethods": ["generateContent", "countTokens"]},
        {"name": "models/gemini-3.8-flash", "supportedGenerationMethods": ["generateContent", "countTokens"]},
        {"name": "models/gemini-3.5-flash-lite", "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-2.5-pro", "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-2.5-flash-preview-tts", "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/text-embedding-004", "supportedGenerationMethods": ["embedContent"]},
    ]
}

SCAN_JSON = {
    "product_name": "테스트 컵라면",
    "category": "면·간편식",
    "serving": "1봉지(120g)",
    "nutrition": {"kcal": 505, "sodium": 1790, "sugar": 6, "carb": 79, "protein": 10, "fat": 16, "sat_fat": 8, "trans_fat": 0},
    "additive_count": 7,
    "processed_level": 3,
    "ingredients": "밀가루, 팜유, 전분, 정제소금, 글루탐산나트륨, 합성향료",
    "risk_items": [
        {"name": "나트륨", "level": "매우 높음", "why": "한 봉지에 하루 권장량의 90%가 들어 있어요.", "affects": ["adult", "sodium"]},
        {"name": "포화지방", "level": "높음", "why": "팜유에서 온 포화지방이 많아요.", "affects": ["adult"]},
        {"name": "글루탐산나트륨", "level": "주의", "why": "감칠맛 첨가물이에요.", "affects": ["adult", "child"]},
    ],
    "positives": ["열량 대비 단백질이 완전히 없는 편은 아니에요.", "조리 시간이 짧아요."],
    "alternatives": [
        {"emoji": "🍜", "name": "삼호 곤약면 저염 라면", "why": "나트륨이 절반 수준이에요."},
        {"emoji": "🥗", "name": "샐러드 + 비비드키친 저당 드레싱", "why": "나트륨과 열량을 크게 줄일 수 있어요."},
        {"emoji": "🍚", "name": "햇반 현미귀리곤약밥 + 두유", "why": "가공도가 낮고 포만감이 오래가요."},
    ],
    "summary": "한 봉지로 하루 나트륨의 대부분을 채우는 고나트륨 라면이에요.",
    "confidence": "high",
    "note": "",
}

UNAVAILABLE = {
    "error": {
        "code": 404,
        "message": "This model models/gemini-3.8-flash is no longer available to new users. "
                   "Please update your code to use a newer model for the latest features and improvements.",
        "status": "NOT_FOUND",
    }
}


def scenario_list_fail():
    """모델 목록 조회가 실패해도 정적 후보(최신 Flash)로 분석이 되는지."""
    calls = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844})
        ctx.add_init_script("localStorage.setItem('cleaneat.apiKey', JSON.stringify(%s));" % json.dumps(FAKE_KEY))
        page = ctx.new_page()
        page.on("pageerror", lambda e: print("pageerror", e))

        def handle(route):
            url = route.request.url
            calls.append(url)
            if ":generateContent" in url:
                model = url.split("/models/")[1].split(":")[0]
                if model == "gemini-3.8-flash":
                    route.fulfill(status=200, content_type="application/json", body=json.dumps({
                        "candidates": [{"content": {"parts": [{"text": json.dumps(SCAN_JSON, ensure_ascii=False)}]}, "finishReason": "STOP"}]}))
                else:
                    route.fulfill(status=404, content_type="application/json", body=json.dumps(UNAVAILABLE))
                return
            if "/v1beta/models" in url:
                route.fulfill(status=403, content_type="application/json", body=json.dumps({"error": {"code": 403, "message": "denied"}}))
                return
            route.continue_()

        page.route("https://generativelanguage.googleapis.com/**", handle)
        page.goto(BASE, wait_until="load")
        page.wait_for_timeout(500)
        page.set_input_files("#fileGallery", str(SAMPLE))
        page.wait_for_timeout(250)
        page.click("#analyzeBtn")
        try:
            page.wait_for_function("!document.querySelector('#view-result').hidden", timeout=15000)
            shown = True
        except Exception:
            shown = False
        ok("목록 조회 403이어도 정적 후보로 분석 성공", shown and "/models/gemini-3.8-flash:" in "".join(calls), calls[:3])
        if shown:
            ok("정적 폴백 결과 표시", "테스트 컵라면" in page.inner_text("#prodName"), page.inner_text("#prodName"))
        browser.close()


def run():
    calls = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        ctx.add_init_script(
            "localStorage.setItem('cleaneat.apiKey', JSON.stringify(%s));" % json.dumps(FAKE_KEY)
        )
        page = ctx.new_page()
        errors = []
        console_msgs = []

        def on_console(m):
            console_msgs.append((m.type, m.text, (m.location or {}).get("url", "")))
            if m.type == "error" and "Failed to load resource" not in m.text:
                errors.append("console: " + m.text)

        page.on("console", on_console)
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))

        def handle(route):
            url = route.request.url
            calls.append(url)
            if ":generateContent" in url:
                model = url.split("/models/")[1].split(":")[0]
                if model == "gemini-3.8-flash":
                    route.fulfill(status=404, content_type="application/json", body=json.dumps(UNAVAILABLE))
                elif model == "gemini-2.5-flash-lite":
                    route.fulfill(status=200, content_type="application/json", body=json.dumps({
                        "candidates": [{"content": {"role": "model", "parts": [{"text": json.dumps(SCAN_JSON, ensure_ascii=False)}]},
                                        "finishReason": "STOP"}]
                    }))
                else:
                    route.fulfill(status=404, content_type="application/json", body=json.dumps(UNAVAILABLE))
                return
            if "/v1beta/models" in url:
                route.fulfill(status=200, content_type="application/json", body=json.dumps(MODELS))
                return
            route.continue_()

        page.route("https://generativelanguage.googleapis.com/**", handle)

        page.goto(BASE, wait_until="load")
        page.wait_for_timeout(600)

        # 1) 모델 목록에서 최신 Flash가 후보 1순위로 뽑히는지
        cands = page.evaluate("window.__fs.modelCandidates(window.__fs.state.apiKey)")
        ok("모델 후보 1순위 = gemini-3.8-flash", cands and cands[0] == "gemini-3.8-flash", cands)
        ok("tts·embedding 모델은 후보에서 제외", not any("tts" in c or "embedding" in c for c in cands), cands)
        ok("무료 한도가 넉넉한 2.5-flash-lite·2.0-flash이 후보에 포함",
           "gemini-2.5-flash-lite" in cands and "gemini-2.0-flash" in cands, cands)
        ok("후보 2순위 = flash-lite 계열", len(cands) > 1 and "flash-lite" in cands[1], cands)

        # 2) 사진 분석 → 첫 모델 404 → 자동 폴백 성공
        page.set_input_files("#fileGallery", str(SAMPLE))
        page.wait_for_timeout(300)
        page.click("#analyzeBtn")
        page.wait_for_function("!document.querySelector('#view-result').hidden", timeout=15000)
        page.wait_for_timeout(500)

        gen_calls = [c for c in calls if ":generateContent" in c]
        ok("첫 호출은 gemini-3.8-flash", gen_calls and "/gemini-3.8-flash:" in gen_calls[0], gen_calls[:3])
        ok("404 뒤 gemini-2.5-flash-lite로 자동 폴백", len(gen_calls) >= 2 and "/gemini-2.5-flash-lite:" in gen_calls[1], gen_calls[:3])

        src = page.inner_text("#resultSource")
        name = page.inner_text("#prodName")
        score = page.inner_text("#scoreNum")
        ok("결과 화면이 AI 사진 분석으로 표시", src.strip() == "AI 사진 분석", src)
        ok("모의 응답 제품명이 결과에 반영", "테스트 컵라면" in name, name)
        ok("점수가 계산됨", score.strip().isdigit() and int(score) > 0, score)
        ok("성공한 모델이 기록됨", page.evaluate("window.__fs.activeModel()") == "gemini-2.5-flash-lite",
           page.evaluate("window.__fs.activeModel()"))

        # 3) 무료 회원: 대체 식품 첫 카드 열림 + 쿠팡 버튼 + 고지 / 나머지는 잠금
        page.evaluate("document.querySelector('[data-rtab=alternatives]').click()")
        page.wait_for_timeout(400)
        un = page.eval_on_selector_all("#altList .alt:not(.alt-locked)", "els => els.length")
        lk = page.eval_on_selector_all("#altList .alt.alt-locked", "els => els.length")
        buys = page.eval_on_selector_all("#altList .alt:not(.alt-locked) .buy-btn", "els => els.length")
        lock_cta = page.eval_on_selector_all("#altList [data-unlock-alt]", "els => els.length")
        disc_hidden = page.eval_on_selector("#altDisclosure", "el => el.classList.contains('hidden')")
        disc_text = page.inner_text("#altDisclosure")
        ok("무료 회원: 대체식품 1개 열림", un == 1, un)
        ok("무료 회원: 나머지 2개는 잠금", lk == 2, lk)
        ok("열린 카드에 쿠팡 최저가 버튼", buys == 1, buys)
        ok("잠금 CTA 버튼 존재", lock_cta == 1, lock_cta)
        ok("쿠팡 파트너스 고지 노출", disc_hidden is False and "파트너스" in disc_text, (disc_hidden, disc_text[:40]))
        first_alt_link = page.eval_on_selector("#altList .alt:not(.alt-locked) .buy-btn", "el => el.href")
        ok("첫 카드 버튼이 파트너스 링크", "link.coupang.com" in first_alt_link, first_alt_link)

        page.screenshot(path=str(ROOT / "screenshots" / "alt-free-mobile.png"), full_page=True)

        # 4) 잠금 CTA 클릭 → 결제 모달
        page.click("#altList [data-unlock-alt]")
        page.wait_for_timeout(400)
        modal_open = page.eval_on_selector("#payModal", "el => !el.hidden")
        ok("잠금 CTA → 패스 모달 열림", modal_open, modal_open)
        page.evaluate("document.querySelector('#payModal [data-close]').click()")
        page.wait_for_timeout(200)

        # 5) 콘솔 에러 0 (모의 404는 fetch 내부 처리라 콘솔 에러가 아니어야 함)
        real_errors = [e for e in errors]
        net_404 = [t for (ty, t, u) in console_msgs if ty == "error" and "Failed to load resource" in t]
        ok("앱 콘솔 에러 0건", len(real_errors) == 0, real_errors)
        print("     (모의 404 모델 응답으로 생긴 네트워크 로그 %d건은 Chrome 네트워크 로그입니다)" % len(net_404))

        # 6) 유료 이용권 상태에서는 3개 모두 열림
        page.evaluate("window.__fs.activatePass('monthly')")
        page.evaluate("document.querySelector('[data-rtab=balance]').click(); document.querySelector('[data-rtab=alternatives]').click()")
        page.wait_for_timeout(400)
        un2 = page.eval_on_selector_all("#altList .alt:not(.alt-locked)", "els => els.length")
        lk2 = page.eval_on_selector_all("#altList .alt.alt-locked", "els => els.length")
        buys2 = page.eval_on_selector_all("#altList .buy-btn", "els => els.length")
        ok("패스 회원: 3개 모두 열림", un2 == 3 and lk2 == 0, (un2, lk2))
        ok("패스 회원: 쿠팡 버튼 3개", buys2 == 3, buys2)

        browser.close()

    scenario_list_fail()

    passed = sum(1 for c, _, _ in results if c)
    print("\n%d / %d PASS" % (passed, len(results)))
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(run())
