#!/usr/bin/env python3
"""클린잇 CleanEat v1.1.4 — 429(할당량)/503(혼잡) 자동 폴백 + 이미지 경량화 검증.

확인하는 것
  1) 무료 키에서 흔한 429 RESOURCE_EXHAUSTED가 첫 모델(gemini-3.8-flash)에 걸리면
     멈추지 않고 다음 후보(gemini-2.5-flash-lite)로 넘어가 분석이 성공하는지
  2) 429로 실패한 모델을 세션 1순위(cleaneat.modelGood)로 고정하지 않는지
  3) 업로드한 1.9MB급 사진이 실제로 긴 변 1280px · JPEG 0.82로 줄어 전송되는지
  4) 모든 후보가 429일 때만 "한도" 안내를 띄우고, 쓸데없이 모델 목록을 다시 받지 않는지
  5) 503(서버 혼잡)도 같은 방식으로 다음 모델로 넘어가는지

사용법:
    cd work/food-scan-ai
    python3 -m http.server 8130 &
    python3 tests/rate-limit-fallback-test.py [BASE_URL]
기본 BASE_URL=http://127.0.0.1:8130/
"""
import base64
import io
import json
import os
import pathlib
import random
import sys

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else os.environ.get("BASE_URL", "http://127.0.0.1:8130/")).rstrip("/") + "/"
ROOT = pathlib.Path(__file__).resolve().parent.parent
BIG_PHOTO = ROOT / "tests" / "large_photo.jpg"
FAKE_KEY = "AIzaSyTESTKEY_cleaneat_QmdlbmlfbW9kZWw"

results = []


def ok(name, cond, extra=""):
    results.append((bool(cond), name, extra))
    print(("PASS  " if cond else "FAIL  ") + name + (("  · " + str(extra)) if extra and not cond else ""))


def make_big_photo():
    """실제 폰 사진처럼 큰(약 1.9MB) 3000x2250 성분표 사진을 만든다. 있으면 재사용."""
    if BIG_PHOTO.exists() and 1_700_000 < BIG_PHOTO.stat().st_size < 2_200_000:
        return
    random.seed(11)
    w, h = 3000, 2250
    img = Image.new("RGB", (w, h), (238, 236, 230))
    d = ImageDraw.Draw(img)
    for y in range(h):  # 부드러운 조명 그라데이션
        v = int(18 * (y / h))
        d.line([(0, y), (w, y)], fill=(238 - v, 236 - v, 228 - v))
    d.rectangle([300, 300, 2700, 1950], fill=(252, 251, 247), outline=(180, 178, 170), width=6)
    d.rectangle([420, 420, 2580, 600], fill=(30, 60, 45))
    for i in range(26):  # 원재료명 줄
        y = 680 + i * 46
        d.rectangle([460, y, 460 + random.randint(600, 1900), y + 18], fill=(70 + (i % 5) * 8, 70, 68))
    for i in range(9):  # 영양성분표 줄
        y = 1300 + i * 62
        d.rectangle([460, y, 2500, y + 2], fill=(200, 198, 190))
        d.rectangle([480, y + 12, 480 + random.randint(500, 1500), y + 30], fill=(90, 88, 86))
    # 실제 폰 사진처럼 센서 노이즈를 섞어 1.9MB급으로 만든다
    noise = Image.effect_noise((w, h), 26).convert("L").convert("RGB")
    img = Image.blend(img, noise, 0.20)
    img.save(BIG_PHOTO, "JPEG", quality=92)
    print("     (테스트용 대형 사진 생성: %s · %.2fMB)" % (BIG_PHOTO.name, BIG_PHOTO.stat().st_size / 1024 / 1024))


MODELS = {
    "models": [
        {"name": "models/gemini-3.8-flash", "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-3.5-flash-lite", "supportedGenerationMethods": ["generateContent", "countTokens"]},
        {"name": "models/gemini-3.6-flash", "supportedGenerationMethods": ["generateContent"]},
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
    ],
    "positives": ["조리 시간이 짧아요."],
    "alternatives": [
        {"emoji": "🍜", "name": "삼호 곤약면 저염 라면", "why": "나트륨이 절반 수준이에요."},
        {"emoji": "🥗", "name": "샐러드 + 비비드키친 저당 드레싱", "why": "나트륨과 열량을 줄일 수 있어요."},
        {"emoji": "🍚", "name": "햇반 현미귀리곤약밥 + 두유", "why": "가공도가 낮아요."},
    ],
    "summary": "한 봉지로 하루 나트륨의 대부분을 채우는 고나트륨 라면이에요.",
    "confidence": "high",
    "note": "",
}


def rate_limited(status=429, reason="RATE_LIMIT_EXCEEDED", msg=None):
    """구글 무료 등급 429 응답 형태."""
    if msg is None:
        msg = ("You exceeded your current quota, please check your plan and billing details. "
               "Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, "
               "limit: 0, model: gemini-3.8-flash")
    return {
        "error": {
            "code": status,
            "message": msg,
            "status": "RESOURCE_EXHAUSTED" if status == 429 else "UNAVAILABLE",
            "details": [{"@type": "type.googleapis.com/google.rpc.QuotaFailure"}],
        }
    }


def gemini_ok():
    return {"candidates": [{"content": {"role": "model", "parts": [{"text": json.dumps(SCAN_JSON, ensure_ascii=False)}]},
                            "finishReason": "STOP"}]}


def body_image(post_data):
    """요청 본문에서 inline_data 이미지를 꺼내 (MIME, 바이트, (w,h)) 반환."""
    try:
        body = json.loads(post_data or "{}")
        part = body["contents"][0]["parts"][1]["inline_data"]
        raw = base64.b64decode(part["data"])
        img = Image.open(io.BytesIO(raw))
        return part["mime_type"], len(raw), img.size
    except Exception as e:  # noqa: BLE001
        return None, 0, str(e)


# ── 1) 429 → 다음 모델 자동 폴백 + 이미지 축소 ─────────────────────────────
def scenario_429_fallback():
    print("\n[1] 429 자동 폴백 + 이미지 1280px 축소")
    calls = []
    sent = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844})
        ctx.add_init_script("localStorage.setItem('cleaneat.apiKey', JSON.stringify(%s));" % json.dumps(FAKE_KEY))
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        def handle(route):
            url = route.request.url
            calls.append(url)
            if ":generateContent" in url:
                model = url.split("/models/")[1].split(":")[0]
                if model == "gemini-2.5-flash-lite":
                    route.fulfill(status=200, content_type="application/json", body=json.dumps(gemini_ok(), ensure_ascii=False))
                else:
                    route.fulfill(status=429, content_type="application/json",
                                  body=json.dumps(rate_limited(), ensure_ascii=False))
                return
            if "/v1beta/models" in url:
                route.fulfill(status=200, content_type="application/json", body=json.dumps(MODELS))
                return
            route.continue_()

        page.route("https://generativelanguage.googleapis.com/**", handle)
        page.goto(BASE, wait_until="load")
        page.wait_for_timeout(600)

        page.set_input_files("#fileGallery", str(BIG_PHOTO))
        page.wait_for_timeout(300)
        page.click("#analyzeBtn")
        try:
            page.wait_for_function("!document.querySelector('#view-result').hidden", timeout=20000)
            shown = True
        except Exception:
            shown = False
        page.wait_for_timeout(400)

        gen = [c for c in calls if ":generateContent" in c]
        ok("429여도 분석이 끝까지 진행됨", shown, page.inner_text("#toast") if not shown else "")
        ok("첫 호출은 1순위 gemini-3.8-flash", bool(gen) and "/gemini-3.8-flash:" in gen[0], gen[:3])
        ok("429 뒤 gemini-2.5-flash-lite까지 내려와 성공", any("/gemini-2.5-flash-lite:" in c for c in gen[1:]),
           [c.split("/models/")[1].split(":")[0] for c in gen])
        ok("429 낸 모델을 두 번 부르지 않음", len(gen) == len(set(c.split("/models/")[1] for c in gen)),
           [c.split("/models/")[1].split(":")[0] for c in gen])
        if shown:
            ok("결과 화면 = AI 사진 분석", page.inner_text("#resultSource").strip() == "AI 사진 분석", page.inner_text("#resultSource"))
            ok("모의 응답 제품명 반영", "테스트 컵라면" in page.inner_text("#prodName"), page.inner_text("#prodName"))
            score = page.inner_text("#scoreNum").strip()
            ok("건강 점수 계산됨", score.isdigit() and int(score) > 0, score)
        good = page.evaluate("JSON.parse(sessionStorage.getItem('cleaneat.modelGood') || 'null')")
        ok("성공한 flash-lite가 세션 1순위로 기록", bool(good) and good.get("id") == "gemini-2.5-flash-lite", good)
        ok("429로 실패한 모델은 1순위로 고정되지 않음", bool(good) and good.get("id") != "gemini-3.8-flash", good)
        ok("분당 자동 재시도(activeModel)도 성공 모델", page.evaluate("window.__fs.activeModel()") == "gemini-2.5-flash-lite",
           page.evaluate("window.__fs.activeModel()"))

        # 전송된 이미지가 실제로 줄었는지 (요청 본문 기준)
        req_data = []
        page2 = ctx.new_page()
        page2.route("https://generativelanguage.googleapis.com/**", lambda r: req_data.append(r.request.post_data) or r.fulfill(
            status=200, content_type="application/json", body=json.dumps({"candidates": [{"content": {"parts": [{"text": "{}"}]}}]})))
        page2.goto(BASE, wait_until="load")
        page2.wait_for_timeout(500)
        page2.set_input_files("#fileGallery", str(BIG_PHOTO))
        page2.wait_for_timeout(300)
        page2.click("#analyzeBtn")
        page2.wait_for_timeout(2500)
        mime, nbytes, size = body_image(req_data[-1] if req_data else "")
        ok("전송 이미지 MIME = image/jpeg", mime == "image/jpeg", mime)
        ok("긴 변 1280px로 축소", isinstance(size, tuple) and max(size) == 1280, size)
        ok("용량 400KB 미만 (원본 %.1fMB)" % (BIG_PHOTO.stat().st_size / 1024 / 1024), 0 < nbytes < 400 * 1024,
           "%.1fKB" % (nbytes / 1024) if nbytes else nbytes)
        print("     → 전송 이미지 %s · %.1fKB · %s (원본 %.2fMB)"
              % (mime, nbytes / 1024, size, BIG_PHOTO.stat().st_size / 1024 / 1024))
        ok("앱 콘솔 에러 0건", not errors, errors)
        page.screenshot(path=str(ROOT / "screenshots" / "v112-429-fallback.png"), full_page=True)
        browser.close()


# ── 2) 모든 후보 429 → 한도 안내 한 번만, 목록 재조회 없음 ──────────────────
def scenario_all_429():
    print("\n[2] 모든 후보 429 → 한도 안내")
    calls = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844})
        ctx.add_init_script("localStorage.setItem('cleaneat.apiKey', JSON.stringify(%s));" % json.dumps(FAKE_KEY))
        page = ctx.new_page()

        def handle(route):
            url = route.request.url
            calls.append(url)
            if ":generateContent" in url:
                route.fulfill(status=429, content_type="application/json", body=json.dumps(rate_limited(), ensure_ascii=False))
                return
            if "/v1beta/models" in url:
                route.fulfill(status=200, content_type="application/json", body=json.dumps(MODELS))
                return
            route.continue_()

        page.route("https://generativelanguage.googleapis.com/**", handle)
        page.goto(BASE, wait_until="load")
        page.wait_for_timeout(500)
        page.set_input_files("#fileGallery", str(ROOT / "tests" / "sample_label.png"))
        page.wait_for_timeout(300)
        page.click("#analyzeBtn")
        page.wait_for_function("document.querySelector('#toast').classList.contains('show')", timeout=30000)
        page.wait_for_timeout(300)
        toast = page.inner_text("#toast")
        gen = [c for c in calls if ":generateContent" in c]
        list_calls = [c for c in calls if "/v1beta/models" in c and ":generateContent" not in c]
        ok("모든 후보를 차례로 시도", len(gen) >= 4, len(gen))
        ok("마지막 안내가 429 한도 문구", "한도" in toast and "요청이 너무 많" not in toast, toast)
        ok("결과 화면으로 넘어가지 않음", page.evaluate("document.querySelector('#view-result').hidden") is True)
        ok("429일 때 모델 목록 재조회 안 함", len(list_calls) == 1, len(list_calls))
        ok("분석 버튼 다시 활성화", page.evaluate("!document.querySelector('#analyzeBtn').disabled") is True)
        print("     → 안내 문구: " + toast)
        browser.close()


# ── 3) 503(서버 혼잡)도 다음 모델로 ────────────────────────────────────────
def scenario_503():
    print("\n[3] 503 자동 폴백")
    calls = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844})
        ctx.add_init_script("localStorage.setItem('cleaneat.apiKey', JSON.stringify(%s));" % json.dumps(FAKE_KEY))
        page = ctx.new_page()

        def handle(route):
            url = route.request.url
            calls.append(url)
            if ":generateContent" in url:
                model = url.split("/models/")[1].split(":")[0]
                if model == "gemini-2.5-flash-lite":
                    route.fulfill(status=200, content_type="application/json", body=json.dumps(gemini_ok(), ensure_ascii=False))
                else:
                    route.fulfill(status=503, content_type="application/json",
                                  body=json.dumps(rate_limited(503, msg="The model is overloaded. Please try again later."),
                                                  ensure_ascii=False))
                return
            if "/v1beta/models" in url:
                route.fulfill(status=200, content_type="application/json", body=json.dumps(MODELS))
                return
            route.continue_()

        page.route("https://generativelanguage.googleapis.com/**", handle)
        page.goto(BASE, wait_until="load")
        page.wait_for_timeout(500)
        page.set_input_files("#fileGallery", str(ROOT / "tests" / "sample_label.png"))
        page.wait_for_timeout(300)
        page.click("#analyzeBtn")
        try:
            page.wait_for_function("!document.querySelector('#view-result').hidden", timeout=20000)
            shown = True
        except Exception:
            shown = False
        gen = [c for c in calls if ":generateContent" in c]
        ok("503 뒤에도 분석 성공", shown, gen[:3])
        ok("503 → 다음 모델로 폴백해 성공", any("/gemini-2.5-flash-lite:" in c for c in gen[1:]),
           [c.split("/models/")[1].split(":")[0] for c in gen])
        browser.close()


# ── 4) 축소 함수 단독 확인 (긴 변·용량·MIME) ───────────────────────────────
def scenario_shrink_unit():
    print("\n[4] 축소 함수 단독 확인")
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 390, "height": 844})
        page = ctx.new_page()
        page.goto(BASE, wait_until="load")
        page.wait_for_timeout(400)
        out = page.evaluate("""async () => {
            const c = document.createElement('canvas');
            c.width = 2400; c.height = 1600;
            const x = c.getContext('2d');
            const g = x.createLinearGradient(0, 0, 2400, 1600);
            g.addColorStop(0, '#f4f2ea'); g.addColorStop(1, '#cfd8c8');
            x.fillStyle = g; x.fillRect(0, 0, 2400, 1600);
            x.fillStyle = '#2c3a30';
            for (let i = 0; i < 22; i++) x.fillRect(120, 120 + i * 60, 900 + ((i * 137) % 900), 16);
            const blob = await new Promise(r => c.toBlob(r, 'image/png'));
            const file = new File([blob], 'unit.png', { type: 'image/png' });
            const t0 = performance.now();
            const url = await window.__fs.shrinkImage(file);
            const ms = Math.round(performance.now() - t0);
            const img = new Image();
            await new Promise(r => { img.onload = r; img.src = url; });
            return { inBytes: file.size, outBytes: Math.round(url.length * 0.75), w: img.width, h: img.height,
                     mime: (url.match(/^data:([^;]+);/) || [])[1], ms };
        }""")
        ok("가로 사진 긴 변 1280px", out["w"] == 1280 and out["h"] == 853, (out["w"], out["h"]))
        ok("출력 MIME image/jpeg", out["mime"] == "image/jpeg", out["mime"])
        ok("출력 400KB 미만", 0 < out["outBytes"] < 400 * 1024, "%.0fKB" % (out["outBytes"] / 1024))
        ok("원본보다 작게 축소", out["outBytes"] < out["inBytes"], (out["inBytes"], out["outBytes"]))
        print("     → 원본 %.0fKB → 출력 %.0fKB (%d×%d, %dms)" % (out["inBytes"] / 1024, out["outBytes"] / 1024,
                                                                out["w"], out["h"], out["ms"]))
        browser.close()


def run():
    make_big_photo()
    scenario_429_fallback()
    scenario_all_429()
    scenario_503()
    scenario_shrink_unit()
    passed = sum(1 for c, _, _ in results if c)
    print("\n%d / %d PASS" % (passed, len(results)))
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(run())
