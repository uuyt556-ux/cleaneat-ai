#!/usr/bin/env python3
"""클린잇 CleanEat — 무한 로딩·타임아웃·캐시 회귀 테스트 (v1.1.3 수정, v1.1.4 기준 실행).

대표님 제보(2026-12-05) "분석이 안되 계속 분석중이야" 에 대응한 수정 검증.

확인하는 것
  1) Gemini가 응답하지 않는 모델은 15초(테스트에서는 단축)에 끊고 다음 모델로 넘어가 분석이 끝나는지
  2) 분석 버튼에 (1/4) → (2/4) 진행 상황이 실시간으로 보이는지
  3) 후보 모델을 최대 4개까지만 시도하는지
  4) 모든 모델이 응답하지 않아도 정해진 시간 안에 실패 안내 + 버튼 복구(무한 '분석 중' 없음)
  5) URL.createObjectURL이 멈추거나 실패해도 FileReader로 우회해 사진이 축소·전송되는지
  6) 서비스워커가 HTML/JS/CSS를 네트워크 우선으로 받아 새 코드가 즉시 반영되는지,
     오프라인에서는 캐시로 열리는지

사용법:
    cd work/food-scan-ai
    python3 -m http.server 8130 &
    python3 tests/v113-timeout-cache-test.py
"""
import json
import pathlib
import shutil
import socket
import subprocess
import sys
import tempfile
import time

from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8130/"
ROOT = pathlib.Path(__file__).resolve().parent.parent
SAMPLE = ROOT / "tests" / "sample_label.png"
SHOTS = ROOT / "screenshots"
FAKE_KEY = "AIzaSyTESTKEY_cleaneat_QmdlbmlfbW9kZWw"

results = []


def ok(name, cond, extra=""):
    results.append((bool(cond), name, extra))
    print(("PASS  " if cond else "FAIL  ") + name + (("  · " + str(extra)) if extra and not cond else ""))


MODELS = {
    "models": [
        {"name": "models/gemini-3.8-flash", "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-3.6-flash", "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-3.5-flash-lite", "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-2.5-pro", "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-2.5-flash-preview-tts", "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/text-embedding-004", "supportedGenerationMethods": ["embedContent"]},
    ]
}

SCAN_JSON = {
    "product_name": "타임아웃 테스트 라면",
    "category": "면·간편식",
    "serving": "1봉지(120g)",
    "nutrition": {"kcal": 505, "sodium": 1790, "sugar": 6, "carb": 79, "protein": 10, "fat": 16, "sat_fat": 8, "trans_fat": 0},
    "additive_count": 7,
    "processed_level": 3,
    "ingredients": "밀가루, 팜유, 정제소금, 글루탐산나트륨",
    "risk_items": [{"name": "나트륨", "level": "매우 높음", "why": "한 봉지에 하루 권장량의 90%예요.", "affects": ["adult", "sodium"]}],
    "positives": ["조리 시간이 짧아요."],
    "alternatives": [{"emoji": "🍜", "name": "삼호 곤약면 저염 라면", "why": "나트륨이 절반이에요."}],
    "summary": "한 봉지로 하루 나트륨 대부분을 채우는 라면이에요.",
    "confidence": "high",
    "note": "",
}

# fetch를 가로채 '서버가 응답하지 않는' 상태를 만든다(프로미스가 영원히 pending).
HANG_SCRIPT = """
(() => {
  const orig = window.fetch.bind(window);
  window.__genTries = [];
  window.fetch = function (url, opts) {
    const u = typeof url === 'string' ? url : (url && url.url) || '';
    if (/:generateContent/.test(u)) window.__genTries.push(u);
    if (window.__hangMatch && window.__hangMatch.test(u)) return new Promise(function () {});
    return orig(url, opts);
  };
})();
"""


def new_page(browser, hang_regex=None):
    ctx = browser.new_context(viewport={"width": 390, "height": 844})
    ctx.add_init_script("localStorage.setItem('cleaneat.apiKey', JSON.stringify(%s));" % json.dumps(FAKE_KEY))
    ctx.add_init_script(HANG_SCRIPT)
    if hang_regex:
        ctx.add_init_script("window.__hangMatch = %s;" % hang_regex)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    return ctx, page, errors


def route_gemini(page, ok_model="gemini-2.5-flash-lite"):
    calls = []

    def handle(route):
        url = route.request.url
        calls.append(url)
        if ":generateContent" in url:
            model = url.split("/models/")[1].split(":")[0]
            if model == ok_model:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"candidates": [{"content": {"parts": [{"text": json.dumps(SCAN_JSON, ensure_ascii=False)}]}}]},
                                              ensure_ascii=False))
            else:
                route.fulfill(status=503, content_type="application/json",
                              body=json.dumps({"error": {"code": 503, "message": "overloaded", "status": "UNAVAILABLE"}}))
            return
        if "/v1beta/models" in url:
            route.fulfill(status=200, content_type="application/json", body=json.dumps(MODELS))
            return
        route.continue_()

    page.route("https://generativelanguage.googleapis.com/**", handle)
    return calls


# ── 1) 응답 없는 모델 → 타임아웃 → 다음 모델 성공 + (1/4)(2/4) 진행 표시 ─────────
def scenario_hang_fallback():
    print("\n[1] 응답 없는 모델 타임아웃 → 다음 모델 폴백 + 진행 표시")
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx, page, errors = new_page(browser, "/gemini-3\\.8-flash:generateContent/")
        calls = route_gemini(page)
        page.goto(BASE, wait_until="load")
        page.wait_for_timeout(400)
        page.evaluate("Object.assign(window.__fs.timeouts, { request: 900, discover: 900, total: 20000 })")

        page.set_input_files("#fileGallery", str(SAMPLE))
        page.wait_for_timeout(250)
        t0 = time.time()
        page.click("#analyzeBtn")

        seen = []
        shown = False
        while time.time() - t0 < 20:
            try:
                txt = page.inner_text("#analyzeBtn").strip()
                if txt and txt not in seen:
                    seen.append(txt)
            except Exception:
                pass
            try:
                if not page.evaluate("document.querySelector('#view-result').hidden"):
                    shown = True
                    break
            except Exception:
                pass
            page.wait_for_timeout(60)
        elapsed = time.time() - t0
        page.wait_for_timeout(300)

        gen = [c for c in calls if ":generateContent" in c]
        ok("응답 없는 1순위 모델을 기다리지 않고 분석 완료", shown, (elapsed, seen))
        ok("1분 이내 완료 (실제 %.1f초)" % elapsed, elapsed < 10, elapsed)
        ok("진행 표시 'AI 분석 중 (1/4)' 노출", any("AI 분석 중 (1/4)" in s for s in seen), seen)
        ok("전환 표시 '다른 모델로 전환 중 (2/4)' 노출", any("다른 모델로 전환 중 (2/4)" in s for s in seen), seen)
        tries = page.evaluate("window.__genTries")
        ok("멈춘 모델을 붙잡지 않고 다음 후보로 이동",
           len(tries) >= 2 and "/gemini-3.8-flash:" in tries[0] and "/gemini-2.5-flash-lite:" in tries[1],
           [t.split("/models/")[1].split(":")[0] for t in tries])
        if shown:
            ok("결과 화면 = AI 사진 분석", page.inner_text("#resultSource").strip() == "AI 사진 분석", page.inner_text("#resultSource"))
            ok("모의 응답 반영", "타임아웃 테스트 라면" in page.inner_text("#prodName"), page.inner_text("#prodName"))
        ok("분석 버튼 원래 문구로 복구", page.inner_text("#analyzeBtn").strip() == "성분 분석하기", page.inner_text("#analyzeBtn"))
        ok("앱 콘솔 에러 0건", not errors, errors)
        page.screenshot(path=str(SHOTS / "v113-timeout-fallback.png"), full_page=True)
        ctx.close()
        browser.close()


# ── 2) 모든 모델 무응답 → 정해진 시간 안에 실패 안내, 시도는 4개까지 ──────────
def scenario_all_hang():
    print("\n[2] 모든 모델 무응답 → 유한 시간 안에 실패 안내")
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx, page, errors = new_page(browser, "/:generateContent/")
        calls = route_gemini(page)
        page.goto(BASE, wait_until="load")
        page.wait_for_timeout(400)
        page.evaluate("Object.assign(window.__fs.timeouts, { request: 700, discover: 700, total: 20000 })")

        page.set_input_files("#fileGallery", str(SAMPLE))
        page.wait_for_timeout(250)
        t0 = time.time()
        page.click("#analyzeBtn")
        page.wait_for_function("document.querySelector('#toast').classList.contains('show')", timeout=30000)
        elapsed = time.time() - t0
        page.wait_for_timeout(200)
        toast = page.inner_text("#toast")
        tries = page.evaluate("window.__genTries")
        list_calls = [c for c in calls if "/v1beta/models" in c and ":generateContent" not in c]

        ok("무한 대기 없이 실패 안내 (%.1f초)" % elapsed, elapsed < 15, elapsed)
        ok("안내 문구가 '응답하지 않아' 안내", "응답하지 않아" in toast, toast)
        ok("시도 모델은 최대 4개", len(tries) == 4, len(tries))
        ok("결과 화면으로 넘어가지 않음", page.evaluate("document.querySelector('#view-result').hidden") is True)
        ok("분석 버튼 다시 활성화", page.evaluate("!document.querySelector('#analyzeBtn').disabled") is True)
        ok("버튼 문구 복구", page.inner_text("#analyzeBtn").strip() == "성분 분석하기", page.inner_text("#analyzeBtn"))
        ok("무응답일 때 모델 목록 재조회 안 함", len(list_calls) == 1, len(list_calls))
        ok("앱 콘솔 에러 0건", not errors, errors)
        ctx.close()
        browser.close()


# ── 3) blob URL 멈춤/실패 → FileReader 우회 축소 ───────────────────────────
def scenario_shrink_fallback():
    print("\n[3] 이미지 축소 안전장치 (blob URL 실패 → FileReader)")
    with sync_playwright() as p:
        browser = p.chromium.launch()

        def unit(broken_js, label):
            ctx = browser.new_context(viewport={"width": 390, "height": 844})
            ctx.add_init_script(broken_js)
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.route("**/hang.png", lambda route: None)  # 영원히 응답하지 않는 이미지
            page.goto(BASE, wait_until="load")
            page.wait_for_timeout(300)
            out = page.evaluate("""async () => {
                window.__fs.timeouts.shrink = 800;
                const c = document.createElement('canvas');
                c.width = 2400; c.height = 1600;
                const x = c.getContext('2d');
                x.fillStyle = '#eae7dd'; x.fillRect(0, 0, 2400, 1600);
                x.fillStyle = '#333'; for (let i = 0; i < 20; i++) x.fillRect(100, 100 + i * 60, 1200, 14);
                const blob = await new Promise(r => c.toBlob(r, 'image/png'));
                const file = new File([blob], 'unit.png', { type: 'image/png' });
                const t0 = performance.now();
                const url = await window.__fs.shrinkImage(file);
                const ms = Math.round(performance.now() - t0);
                const img = new Image();
                await new Promise(r => { img.onload = r; img.src = url; });
                return { mime: (url.match(/^data:([^;]+);/) || [])[1], w: img.width, h: img.height,
                         bytes: Math.round(url.length * 0.75), ms, reader: !!window.__usedReader };
            }""")
            ok("%s: 축소 결과 image/jpeg" % label, out["mime"] == "image/jpeg", out["mime"])
            ok("%s: 긴 변 1280px" % label, max(out["w"], out["h"]) == 1280, (out["w"], out["h"]))
            ok("%s: FileReader 우회 경로 사용" % label, out["reader"] is True, out["reader"])
            ok("%s: 3초 안에 끝남 (%.0fms)" % (label, out["ms"]), out["ms"] < 3000, out["ms"])
            ok("%s: 앱 콘솔 에러 0건" % label, not errors, errors)
            print("     → %s: %s · %dx%d · %.0fKB · %dms" % (label, out["mime"], out["w"], out["h"], out["bytes"] / 1024, out["ms"]))
            ctx.close()

        # blob URL 생성이 아예 실패하는 경우(삼성 인터넷 일부 버전)
        unit("""
        (() => { const o = FileReader.prototype.readAsDataURL;
          FileReader.prototype.readAsDataURL = function () { window.__usedReader = true; return o.apply(this, arguments); };
          URL.createObjectURL = function () { throw new Error('createObjectURL unsupported'); };
        })();""", "createObjectURL 예외")

        # blob URL 이미지 로딩이 멈추는 경우
        unit("""
        (() => { const o = FileReader.prototype.readAsDataURL;
          FileReader.prototype.readAsDataURL = function () { window.__usedReader = true; return o.apply(this, arguments); };
          URL.createObjectURL = function () { return new URL('/hang.png', location.href).href; };
        })();""", "blob URL 멈춤")

        browser.close()


# ── 4) 서비스워커: 네트워크 우선 → 새 코드 즉시 반영 / 오프라인 캐시 ─────────
def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def scenario_service_worker():
    print("\n[4] 서비스워커 네트워크 우선 (새 코드 즉시 반영 / 오프라인 캐시)")
    tmp = pathlib.Path(tempfile.mkdtemp(prefix="cleaneat-sw-"))
    for f in ["index.html", "app.js", "engine.js", "styles.css", "sw.js", "manifest.json", "privacy.html",
              "icon-180.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png"]:
        shutil.copy(ROOT / f, tmp / f)
    port = free_port()
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port)], cwd=str(tmp),
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    base = "http://127.0.0.1:%d/" % port
    try:
        time.sleep(1.2)
        with sync_playwright() as p:
            browser = p.chromium.launch()
            ctx = browser.new_context(viewport={"width": 390, "height": 844})
            page = ctx.new_page()
            page.goto(base, wait_until="load")
            page.wait_for_function("navigator.serviceWorker && navigator.serviceWorker.controller !== null", timeout=15000)
            page.wait_for_timeout(600)

            names = page.evaluate("caches.keys()")
            ok("캐시 이름 cleaneat-v1.1.4", "cleaneat-v1.1.4" in names, names)
            ok("구버전 캐시 남지 않음", not any(n.startswith("cleaneat-v1.1.2") for n in names), names)

            # 서버 쪽 app.js를 바꾼 뒤 새로고침 → 네트워크 우선이면 새 코드가 실행돼야 한다
            with open(tmp / "app.js", "a", encoding="utf-8") as f:
                f.write("\nwindow.__swRev = 'REV2';\n")
            page.reload(wait_until="load")
            page.wait_for_timeout(1200)
            rev = page.evaluate("window.__swRev || null")
            ok("새로고침 즉시 새 app.js 반영 (네트워크 우선)", rev == "REV2", rev)

            cache_hit = page.evaluate("""async () => {
                const c = await caches.open('cleaneat-v1.1.4');
                const r = await c.match(new URL('app.js?v=1.1.4', location.href).href) || await c.match('app.js');
                return r ? (await r.text()).slice(-40) : null;
            }""")
            ok("캐시도 새 app.js로 갱신", cache_hit is not None and "REV2" in cache_hit, cache_hit)

            ctx.set_offline(True)
            page.reload(wait_until="load")
            page.wait_for_timeout(800)
            online_gone = page.evaluate("document.title")
            booted = page.evaluate("!!(window.__fs && window.__fs.version)")
            ok("오프라인에서도 앱이 캐시로 열림", booted and "클린잇" in online_gone, (online_gone, booted))
            ok("오프라인 실행 버전 1.1.4", page.evaluate("window.__fs && window.__fs.version") == "1.1.4",
               page.evaluate("window.__fs && window.__fs.version"))
            ctx.close()
            browser.close()
    finally:
        srv.terminate()
        try:
            srv.wait(timeout=5)
        except Exception:
            srv.kill()
        shutil.rmtree(tmp, ignore_errors=True)


def run():
    SHOTS.mkdir(exist_ok=True)
    scenario_hang_fallback()
    scenario_all_hang()
    scenario_shrink_fallback()
    scenario_service_worker()
    passed = sum(1 for c, _, _ in results if c)
    print("\n%d / %d PASS" % (passed, len(results)))
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(run())
