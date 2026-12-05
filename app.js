/* ============================================================
   클린잇 CleanEat — app.js
   화면 · 상태 · 결제/이용권 · Gemini · 맞춤 식단 플래너
   ============================================================ */
(function () {
  'use strict';

  var ENG = window.FSEngine;
  var APP = { name: '클린잇', en: 'CleanEat', version: '1.1.4', contact: 'uuyt556@gmail.com' };

  /* ── 제휴(쿠팡 파트너스) 설정 ─────────────────────────────
     스토어 심사용 빌드에서는 ENABLE_COUPANG_PARTNERS 를 false 로.
     PARTNER_LINKS 에 대표님 파트너스 단축링크를 이름별로 넣으면
     기본 쿠팡 검색 URL 대신 그 링크가 쓰입니다. */
  var ENABLE_COUPANG_PARTNERS = true;
  /* 대표님 쿠팡 파트너스(AF1487368 · CleanEat 채널) 실제 단축링크 8종 */
  var PARTNER_LINKS = {
    '알룰로스': 'https://link.coupang.com/a/jeqhboFXps',
    '아몬드브리즈': 'https://link.coupang.com/a/jeqit4byVM',
    '곤약면': 'https://link.coupang.com/a/jeqjHIPrKm',
    '레몬주스': 'https://link.coupang.com/a/jeqkVZ7JwO',
    '닭가슴살': 'https://link.coupang.com/a/jeql0BfASO',
    '곤약밥': 'https://link.coupang.com/a/jeqpNZjsCO',
    '저당드레싱': 'https://link.coupang.com/a/jeqqGXLgmy',
    '롤드오트': 'https://link.coupang.com/a/jeqrIYmx5w'
  };
  /* 화면에 보이는 추천명·장보기 품목 → 파트너스 상품 키 */
  var PRODUCT_MAP = {
    '햇반 현미귀리곤약밥 + 채소 반찬': '곤약밥',
    '하림 맛닭가슴살 + 미역국': '닭가슴살',
    '삼호 곤약면 저염 라면': '곤약면',
    '생오렌지 + 유기농 레몬주스 물': '레몬주스',
    '아몬드브리즈 언스위트': '아몬드브리즈',
    '하림 맛닭가슴살 도시락': '닭가슴살',
    '샐러드 + 비비드키친 저당 드레싱': '저당드레싱',
    '햇반 현미귀리곤약밥 + 두유': '곤약밥',
    '롤드 오트 오트밀 죽': '롤드오트',
    '닭가슴살': '닭가슴살',
    '현미': '곤약밥',
    '오트밀': '롤드오트',
    '두유': '아몬드브리즈'
  };
  var COUPANG_SEARCH = 'https://www.coupang.com/np/search?q=';
  var DISCLOSURE = '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';

  var FREE_SCAN_PER_DAY = 3;
  var KEYS = {
    key: 'cleaneat.apiKey', profile: 'cleaneat.profile', pass: 'cleaneat.pass',
    history: 'cleaneat.history', quota: 'cleaneat.quota', used: 'cleaneat.usedCodes',
    shopping: 'cleaneat.shopping', planSettings: 'cleaneat.plan', week: 'cleaneat.week',
    coupang: 'cleaneat.coupang'
  };

  var PLANS = {
    monthly: { id: 'monthly', name: '월간 패스', price: 6900, unit: '/ 월', cycle: '1개월 이용 · 자동갱신 없음', months: 1, badge: '' },
    annual: { id: 'annual', name: '연간 패스', price: 59000, unit: '/ 년', cycle: '12개월 · 월 4,917원꼴', months: 12, badge: '가장 인기' },
    lifetime: { id: 'lifetime', name: '평생 소장', price: 89000, unit: '/ 1회', cycle: '평생 이용 · 추가 결제 없음', months: 0, badge: '한 번이면 끝' }
  };

  var BANK = { bank: '카카오뱅크', account: '3333-06-3329778', holder: '이원철' };

  /* 이용권 코드: CE-<등급>-<페이로드 3자><체크섬 2자>  예) CE-M-K7M2Q */
  var VOUCHER = {
    alpha: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
    salt: 'CLEANEAT-2026',
    prefix: {
      M: { plan: 'monthly', label: '월간 패스' },
      Y: { plan: 'annual', label: '연간 패스' },
      L: { plan: 'lifetime', label: '평생 소장' },
      F: { plan: 'monthly', label: '무료 배포 패스(1개월)' }
    }
  };

  /* ── 저장소 ── */
  function get(k, d) {
    try { var raw = localStorage.getItem(k); return raw == null ? d : JSON.parse(raw); }
    catch (e) { return d; }
  }
  function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function del(k) { try { localStorage.removeItem(k); } catch (e) {} }

  function $(s, root) { return (root || document).querySelector(s); }
  function $$(s, root) { return Array.prototype.slice.call((root || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function won(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  function todayKey(d) {
    var x = d ? new Date(d) : new Date();
    return x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2);
  }
  function fmtDate(v) {
    if (!v) return '—';
    var d = new Date(v);
    return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.';
  }
  function addMonths(date, n) {
    var d = new Date(date.getTime());
    var day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + n);
    var last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return d;
  }
  function daysLeft(iso) {
    if (!iso) return null;
    var ms = new Date(iso).getTime() - Date.now();
    return Math.max(0, Math.ceil(ms / 86400000));
  }
  function toast(msg, bad, ms) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.toggle('bad', !!bad);
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, ms || (bad ? 4600 : 2600));
  }

  /* ── 상태 ── */
  var state = {
    view: 'scan',
    profile: get(KEYS.profile, 'adult') || 'adult',
    result: null,
    resultTab: 'balance',
    file: null,
    pass: null,
    history: [],
    quota: { date: todayKey(), count: 0 },
    apiKey: get(KEYS.key, '') || '',
    coupang: get(KEYS.coupang, true) !== false,
    category: 'all',
    week: null,
    plan: null,
    planDay: 1,
    payReason: 'detail'
  };

  /* ── 이용권 ── */
  function loadPass() {
    var p = get(KEYS.pass, null);
    if (!p || !p.plan || !PLANS[p.plan]) return null;
    if (p.expiresAt && new Date(p.expiresAt).getTime() < Date.now()) {
      del(KEYS.pass);
      return null;
    }
    return p;
  }
  function isPremium() { return !!state.pass; }

  function vHash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function vCheck(prefix, payload) {
    var h = vHash('CE|' + prefix + '|' + payload + '|' + VOUCHER.salt);
    return VOUCHER.alpha[h % 32] + VOUCHER.alpha[(h >>> 5) % 32];
  }
  function parseVoucher(raw) {
    var code = String(raw || '').toUpperCase().replace(/\s+/g, '');
    var m = code.match(/^CE-([MYLF])-([A-Z0-9]{3})([A-Z0-9]{2})$/);
    if (!m) return { ok: false, msg: '이용권 코드 형식이 아니에요. (예: CE-M-XXXXX)' };
    if (vCheck(m[1], m[2]) !== m[3]) return { ok: false, msg: '코드를 다시 확인해 주세요. 한 글자만 달라도 열리지 않아요.' };
    var meta = VOUCHER.prefix[m[1]];
    return { ok: true, code: code, plan: meta.plan, label: meta.label };
  }

  function activatePass(planId, code) {
    var plan = PLANS[planId] || PLANS.monthly;
    var now = new Date();
    var pass = {
      plan: plan.id, code: code || '',
      activatedAt: now.toISOString(),
      expiresAt: plan.months ? addMonths(now, plan.months).toISOString() : null
    };
    state.pass = pass;
    set(KEYS.pass, pass);
    if (code) {
      var used = get(KEYS.used, []) || [];
      if (used.indexOf(code) === -1) used.push(code);
      set(KEYS.used, used.slice(-80));
    }
    syncPassUI();
    if (state.result) renderAlternatives(state.result);
    return pass;
  }

  function syncPassUI() {
    var pill = $('#passPill');
    var q = quotaState();
    if (isPremium()) {
      var p = PLANS[state.pass.plan];
      var left = daysLeft(state.pass.expiresAt);
      pill.classList.add('on');
      pill.textContent = p.name + (left == null ? ' · 평생' : ' · D-' + left);
      $('#passDesc').textContent = p.name + (left == null ? ' · 평생 이용' : ' · ' + left + '일 남음');
      $('#settingsUnlock').textContent = '이용권 추가 등록';
    } else {
      pill.classList.remove('on');
      pill.textContent = '무료 · 남은 ' + q.left + '회';
      $('#passDesc').textContent = '무료 회원 · 하루 ' + FREE_SCAN_PER_DAY + '회 스캔';
      $('#settingsUnlock').textContent = '패스 · 이용권 등록';
    }
    renderPassBox();
    renderSettingsData();
    updateLocks();
  }

  /* ── 무료 스캔 횟수 ── */
  function quotaState() {
    var q = get(KEYS.quota, null);
    var count = q && typeof q.count === 'number' && !isNaN(q.count) ? q.count : 0;
    if (!q || q.date !== todayKey()) count = 0;
    q = { date: todayKey(), count: count };
    state.quota = q;
    return { used: count, left: Math.max(0, FREE_SCAN_PER_DAY - count) };
  }
  function useQuota() {
    var q = get(KEYS.quota, null);
    if (!q || q.date !== todayKey()) q = { date: todayKey(), count: 0 };
    q.count = (Number(q.count) || 0) + 1;
    state.quota = q;
    set(KEYS.quota, q);
    syncPassUI();
  }
  function hasQuota() { return isPremium() || quotaState().left > 0; }

  /* ── 프로필 ── */
  function renderProfiles() {
    var html = ENG.PROFILE_ORDER.map(function (id) {
      var p = ENG.PROFILES[id];
      return '<button class="profile" type="button" role="radio" data-profile="' + id + '" aria-checked="' + (state.profile === id) + '">' +
        '<span class="em">' + p.emoji + '</span><span><b>' + p.name + '</b><small>' + p.desc + '</small></span></button>';
    }).join('');
    $$('#profilePicker, #profilePicker2').forEach(function (el) { el.innerHTML = html; });
    bindProfileButtons();
  }
  function bindProfileButtons() {
    $$('[data-profile]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.profile = b.getAttribute('data-profile');
        set(KEYS.profile, state.profile);
        renderProfiles();
        if (state.result && !state.result.simulated) {
          toast(ENG.PROFILES[state.profile].name + ' 기준으로 다시 계산할게요');
          var r = state.result.source === 'sample'
            ? ENG.analyzeSample(state.result.sampleId || 'ramen', state.profile)
            : reAnalyze(state.result);
          showResult(r);
        }
      });
    });
  }
  function selProfile() { return ENG.PROFILES[state.profile] || ENG.PROFILES.adult; }

  /* ── 샘플/카테고리 ── */
  function sampleCard(s) {
    return '<button class="sample tone-' + s.tone + '" type="button" data-sample="' + s.id + '">' +
      '<span class="sample-art">' + s.emoji + '<span class="sample-flag">샘플</span></span>' +
      '<span class="sample-body"><span class="sample-cat">' + esc(s.category) + '</span>' +
      '<b>' + esc(s.name) + '</b><span class="go">눌러서 분석</span></span></button>';
  }
  function renderSamples() {
    $('#sampleList').innerHTML = ENG.SAMPLES.slice(0, 4).map(sampleCard).join('');
    bindSampleButtons($('#sampleList'));
  }
  function bindSampleButtons(root) {
    var scope = root || document;
    Array.prototype.slice.call(scope.querySelectorAll('[data-sample]')).forEach(function (b) {
      b.addEventListener('click', function () { startSample(b.getAttribute('data-sample')); });
    });
  }
  function renderCategory() {
    var chips = [{ id: 'all', name: '전체', emoji: '🧭' }].concat(ENG.CATEGORIES).map(function (c) {
      return '<button class="chip" type="button" data-cat="' + c.id + '" aria-pressed="' + (state.category === c.id) + '">' + c.emoji + ' ' + c.name + '</button>';
    }).join('');
    $('#catChips').innerHTML = chips;
    $$('[data-cat]').forEach(function (b) {
      b.addEventListener('click', function () { state.category = b.getAttribute('data-cat'); renderCategory(); });
    });
    var list = ENG.SAMPLES.filter(function (s) { return state.category === 'all' || s.catId === state.category; });
    var cat = ENG.CATEGORIES.filter(function (c) { return c.id === state.category; })[0];
    $('#catGuide').innerHTML = '<span class="g-em">' + (cat ? cat.emoji : '🧭') + '</span><div><b>' +
      (cat ? cat.name + ' 읽는 법' : '전체 카테고리') + '</b>' +
      (cat ? esc(cat.guide) : '자주 먹는 제품군부터 골라 체험해 보세요. 같은 성분표도 카테고리마다 걸리는 지점이 달라요.') + '</div>';
    $('#catCount').textContent = list.length + '종';
    $('#catGrid').innerHTML = list.map(sampleCard).join('');
    bindSampleButtons($('#catGrid'));
  }

  /* ── 사진 선택 ── */
  function setFile(f) {
    if (!f) return;
    if (!/^image\//.test(f.type)) { toast('이미지 파일만 올릴 수 있어요', true); return; }
    if (f.size > 10 * 1024 * 1024) { toast('10MB 이하 사진을 올려 주세요', true); return; }
    state.file = f;
    var url = URL.createObjectURL(f);
    if (setFile._url) URL.revokeObjectURL(setFile._url);
    setFile._url = url;
    $('#previewImg').src = url;
    $('#previewName').textContent = f.name || '카메라 사진';
    $('#previewSize').textContent = (f.size / 1024 / 1024).toFixed(1) + 'MB · ' + (f.type.replace('image/', '').toUpperCase());
    $('#previewBox').classList.remove('hidden');
    $('#dropZone').classList.add('hidden');
    $('#analyzeBtn').disabled = false;
  }
  function clearFile() {
    state.file = null;
    $('#previewBox').classList.add('hidden');
    $('#dropZone').classList.remove('hidden');
    $('#analyzeBtn').disabled = true;
    $('#fileGallery').value = '';
    $('#fileCamera').value = '';
  }

  /* ── Gemini ────────────────────────────────────────────────
     Google은 모델을 자주 갈아치운다(gemini-2.5-flash 종료 등).
     그래서 모델명을 하나로 박아 두지 않고,
       1) 키로 실제 사용 가능한 모델 목록을 먼저 받아
       2) 최신 Flash 계열부터 점수순으로 정렬하고
       3) 첫 모델이 "no longer available / not found"로 거절하면
          곧바로 다음 모델로 자동 폴백한다. */
  var GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
  var MODEL_CACHE_KEY = 'cleaneat.modelCache';
  var MODEL_GOOD_KEY = 'cleaneat.modelGood';
  var MODEL_CACHE_TTL = 6 * 60 * 60 * 1000;
  /* 한 모델이라도 4개까지만 시도한다. 후보를 6~8개 순차 호출하면
     느린 네트워크에서 몇 분씩 '분석 중'에 갇히기 때문(대표님 제보 2026-12-05). */
  var MODEL_MAX_TRY = 4;
  /* 모든 fetch에 상한을 둔다. 응답이 없는 요청 하나 때문에
     화면이 영원히 '분석 중'에 멈추지 않게 하는 최소 장치. */
  var TIMEOUTS = {
    request: 15000,   /* Gemini 생성 요청 1건 */
    discover: 8000,   /* 모델 목록 1페이지 */
    shrink: 5000,     /* 이미지 읽기(blob URL / FileReader) 1단계 */
    total: 70000      /* 분석 1회 전체 상한 */
  };

  function timeoutError(msg) {
    var e = new Error(msg || '요청 시간이 초과됐어요');
    e.timeout = true;
    return e;
  }

  /* AbortController로 ms초 뒤 요청을 끊는다. fetch가 영영 안 끝나도
     이 타이머는 반드시 reject 하므로 호출부가 다음 단계로 넘어간다. */
  function fetchTimeout(url, opts, ms) {
    var o = {}, k;
    for (k in (opts || {})) { if (Object.prototype.hasOwnProperty.call(opts, k)) o[k] = opts[k]; }
    if (typeof AbortController === 'undefined') return fetch(url, o);
    var ctrl = new AbortController();
    o.signal = ctrl.signal;
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        try { ctrl.abort(); } catch (e) {}
        reject(timeoutError('Gemini 응답이 ' + Math.round(ms / 1000) + '초 안에 오지 않았어요'));
      }, ms);
      fetch(url, o).then(function (res) {
        if (done) return;
        done = true; clearTimeout(timer); resolve(res);
      }, function (err) {
        if (done) return;
        done = true; clearTimeout(timer); reject(err);
      });
    });
  }
  /* 목록 조회 자체가 실패해도 쓸 수 있는 정적 후보(2026-12 기준 최신 권장 모델부터) */
  var MODEL_FALLBACK = [
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3-flash',
    'gemini-2.5-flash-lite',
    'gemini-2.0-flash',
    'gemini-flash-latest'
  ];
  /* 사진·텍스트 생성에 쓸 수 없는 모델은 후보에서 제외 */
  var MODEL_SKIP = /(tts|image|imagen|embedding|embed|vision|learnlm|aqa|veo|native-audio|audio)/i;

  function sessionGet(k) {
    try { var raw = sessionStorage.getItem(k); return raw ? JSON.parse(raw) : null; }
    catch (e) { return null; }
  }
  function sessionSet(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function modelFingerprint(key) { return String(key || '').slice(-6); }

  function rankModelName(name) {
    var id = String(name || '').replace(/^models\//, '');
    var score = 0;
    var m = id.match(/^gemini-(\d+)(?:\.(\d+))?/);
    if (m) score += Number(m[1]) * 100 + Number(m[2] || 0) * 10;
    else if (/^gemini/.test(id)) score += 60;
    if (/flash-lite/.test(id)) score += 9;
    else if (/flash/.test(id)) score += 12;
    else if (/pro/.test(id)) score += 5;
    if (/latest/.test(id)) score += 3;
    if (/preview|experimental|exp-|thinking/.test(id)) score -= 15;
    return score;
  }

  function pickModels(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (m) {
      var id = String((m && m.name) || '').replace(/^models\//, '');
      if (!id || seen[id] || MODEL_SKIP.test(id)) return;
      var methods = (m && m.supportedGenerationMethods) || [];
      if (methods.indexOf('generateContent') === -1) return;
      seen[id] = true;
      out.push({ id: id, score: rankModelName(id) });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out.map(function (x) { return x.id; });
  }

  /* 세션 캐시(6시간). 키가 바뀌면 다시 받는다. */
  async function discoverModels(apiKey, force) {
    var fp = modelFingerprint(apiKey);
    var cached = sessionGet(MODEL_CACHE_KEY);
    if (!force && cached && cached.fp === fp && cached.list && cached.list.length && (Date.now() - (cached.t || 0)) < MODEL_CACHE_TTL) {
      return cached.list;
    }
    var found = [];
    var started = Date.now();
    try {
      var token = '';
      for (var page = 0; page < 3; page++) {
        var url = GEMINI_BASE + '/models?pageSize=1000&key=' + encodeURIComponent(apiKey) +
          (token ? '&pageToken=' + encodeURIComponent(token) : '');
        /* 목록 조회가 멈춰도 분석 자체를 막지 않는다(타임아웃 → 정적 후보로 진행) */
        var res = await fetchTimeout(url, { method: 'GET' }, TIMEOUTS.discover);
        if (!res.ok) break;
        var json = await res.json();
        found = found.concat(pickModels(json.models));
        token = json.nextPageToken || '';
        if (!token || Date.now() - started > TIMEOUTS.discover) break;
      }
    } catch (e) { /* 목록 조회 실패 → 정적 후보로 진행 */ }
    if (found.length) sessionSet(MODEL_CACHE_KEY, { t: Date.now(), fp: fp, list: found });
    return found;
  }

  /* ── 후보 조합 ────────────────────────────────────────────
     무료 등급 키는 모델마다 한도가 따로 잡혀 있고, 3.x 계열은 무료 한도가
     0이거나 매우 낮아 429(RESOURCE_EXHAUSTED)가 잦다. 그런데 예전에는 최신순
     점수로만 4개를 잘라 후보가 3.x flash·lite·pro로만 채워졌고, 무료 한도가
     넉넉한 2.5-flash-lite·2.0-flash·gemini-flash-latest는 시도조차 못 했다
     (대표님 제보 2026-12-05: v1.1.3에서도 4개 모두 429).
     → 이제는 세대·계열을 섞어 서로 다른 4개를 고른다. */
  function modelId(x) { return String(x || '').replace(/^models\//, ''); }
  function isPreviewModel(id) { return /preview|experimental|exp-|thinking/i.test(String(id || '')); }
  function modelGen(id) {
    var m = String(id || '').match(/^gemini-(\d+)(?:\.(\d+))?/);
    return m ? Number(m[1]) * 100 + Number(m[2] || 0) : 0;
  }
  function modelKind(id) {
    var s = String(id || '');
    if (/flash-lite/.test(s)) return 'lite';
    if (/pro/.test(s)) return 'pro';
    if (/flash/.test(s)) return 'flash';
    return 'other';
  }
  /* 무료 등급 한도가 넉넉한 세대(2.x 이하)인지 — 3.x는 무료 키에서 429가 잦다 */
  function isFreeGenerous(id) { var g = modelGen(id); return g > 0 && g < 300; }

  /* 풀에서 조건에 맞는 모델 하나. preferFree면 무료 한도가 넉넉한 세대를 먼저,
     같은 조건이면 세대가 높은 것 → 미리보기 아닌 것 순으로 고른다. */
  function newestFirst(a, b) {
    var ga = modelGen(a), gb = modelGen(b);
    if (ga !== gb) return gb - ga;
    return (isPreviewModel(a) ? 1 : 0) - (isPreviewModel(b) ? 1 : 0);
  }
  function pickModel(pool, match, preferFree) {
    var list = pool.filter(match);
    if (preferFree) {
      var free = list.filter(isFreeGenerous).sort(newestFirst);
      if (free.length) return free[0];
    }
    return list.sort(newestFirst)[0] || '';
  }

  /* 1) 이번에 성공한 모델 → 2) 최신 flash → 3) flash-lite(무료 한도 넉넉한 것 우선)
     → 4) 2.0-flash·flash-latest 같은 안정 구세대/별칭 순으로 서로 다른 4개를 채운다.
     skipIds에 든 모델은 빼고 고른다(전부 실패했을 때 다음 후보를 받기 위해). */
  async function modelCandidates(apiKey, skipIds) {
    var fp = modelFingerprint(apiKey);
    var discovered = await discoverModels(apiKey, false);
    var good = sessionGet(MODEL_GOOD_KEY);
    var goodId = good && good.fp === fp ? good.id : '';

    /* 후보 풀: 그 키에서 발견된 모델(점수순) + 정적 후보(중복 제거) */
    var pool = [], seen = {};
    (discovered || []).concat(MODEL_FALLBACK).forEach(function (raw) {
      var id = modelId(raw);
      if (!id || seen[id] || MODEL_SKIP.test(id)) return;
      seen[id] = true;
      pool.push(id);
    });
    var skip = {};
    (skipIds || []).forEach(function (id) { skip[modelId(id)] = true; });

    var out = [], used = {};
    function add(id) {
      id = modelId(id);
      if (!id || used[id] || skip[id] || MODEL_SKIP.test(id)) return false;
      used[id] = true; out.push(id); return true;
    }

    /* 1) 이 세션에서 실제로 성공했던 모델 — 같은 키면 가장 믿을 만하다 */
    add(goodId);
    /* 2) 최신 flash (pro는 무료 한도가 0이거나 느려서 제외) */
    add(pickModel(pool, function (id) { return modelKind(id) === 'flash'; }, false));
    /* 3) flash-lite — 2.5-flash-lite처럼 무료 한도가 넉넉한 경량 모델 먼저 */
    add(pickModel(pool, function (id) { return modelKind(id) === 'lite'; }, true));
    /* 4) 안정 구세대·별칭 — gemini-2.0-flash → gemini-flash-latest */
    add(pickModel(pool, function (id) { return id === 'gemini-2.0-flash'; }, false));
    add(pickModel(pool, function (id) { return id === 'gemini-flash-latest'; }, false));

    /* 위 모델이 목록에 없어 4개가 안 차면 남은 후보(비 pro)로 채운다 */
    for (var i = 0; i < pool.length && out.length < MODEL_MAX_TRY; i++) {
      if (modelKind(pool[i]) !== 'pro') add(pool[i]);
    }
    return out.slice(0, MODEL_MAX_TRY);
  }

  function activeModel() {
    if (state.model) return state.model;
    var good = sessionGet(MODEL_GOOD_KEY);
    return (good && good.id) || MODEL_FALLBACK[0];
  }

  function geminiErrorText(text) {
    try { var j = JSON.parse(text); return (j.error && j.error.message) || ''; } catch (e) { return ''; }
  }

  /* 모델 자체가 이 키에서 안 되는 오류인지 (다음 모델로 넘어갈 신호) */
  function isModelUnavailable(status, msg) {
    if (status === 404) return true;
    if (status !== 400) return false;
    return /no longer available|not found|not supported|does not exist|unsupported model|is not available|is not supported/i.test(msg || '');
  }

  /* 이 모델이 지금 붐비거나 무료 할당량이 찬 상태(429·503).
     무료 등급은 모델마다 분당·일일 한도가 따로 잡혀 있어서,
     한 모델이 429라고 해서 다른 모델까지 막히는 것은 아니다.
     → 예전에는 429에서 바로 포기해 "요청이 너무 많아요"만 떴지만,
       이제는 다음 후보 모델로 넘어가 본다. */
  function isModelBusy(status, msg) {
    if (status === 429 || status === 503) return true;
    return /RESOURCE_EXHAUSTED|rate.?limit|quota|too many requests|overloaded|temporarily unavailable|service unavailable/i.test(msg || '');
  }

  /* onStep(i, total, model, phase) — 화면에 (1/4) 진행 상황을 그리는 콜백 */
  async function tryModels(apiKey, body, models, onStep) {
    var last = { kind: 'unavailable', status: 0, msg: '' };
    var started = Date.now();
    for (var i = 0; i < models.length; i++) {
      if (Date.now() - started > TIMEOUTS.total) {
        last = { kind: 'timeout', status: 0, msg: '', model: models[i] };
        break;
      }
      var model = models[i];
      if (onStep) onStep(i, models.length, model, 'try');
      var res, text;
      try {
        res = await fetchTimeout(GEMINI_BASE + '/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(apiKey), {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
        }, TIMEOUTS.request);
      } catch (e) {
        if (e && e.timeout) {
          /* 응답 없이 멈춘 모델은 붙잡지 않고 바로 다음 후보로 */
          last = { kind: 'timeout', status: 0, msg: '', model: model };
          continue;
        }
        throw new Error('인터넷 연결을 확인해 주세요. Gemini에 연결하지 못했어요.');
      }
      text = await res.text();
      if (res.ok) {
        state.model = model;
        sessionSet(MODEL_GOOD_KEY, { fp: modelFingerprint(apiKey), id: model, t: Date.now() });
        return { model: model, text: text };
      }
      var msg = geminiErrorText(text);
      if (isModelBusy(res.status, msg)) { last = { kind: 'busy', status: res.status, msg: msg, model: model }; continue; }
      if (isModelUnavailable(res.status, msg)) { last = { kind: 'unavailable', status: res.status, msg: msg, model: model }; continue; }
      throw new Error(apiError(res, text));
    }
    return { failed: true, kind: last.kind, status: last.status, msg: last.msg, tried: models };
  }

  async function callGemini(apiKey, body, onStep) {
    var first = await modelCandidates(apiKey);
    var r = await tryModels(apiKey, body, first, onStep);
    if (r.model) return r;
    /* 후보가 전부 막혔다면 목록을 강제로 새로 받아 새 모델까지 한 번 더 시도.
       429·503·무응답은 목록을 새로 받아도 달라지지 않으므로 건너뛴다. */
    if (r.kind !== 'busy' && r.kind !== 'timeout') {
      await discoverModels(apiKey, true);
      var fresh = (await modelCandidates(apiKey, first)).filter(function (id) { return first.indexOf(id) === -1; });
      if (fresh.length) {
        var r2 = await tryModels(apiKey, body, fresh, function (i, total, m) {
          if (onStep) onStep(i, total, m, 'retry');
        });
        if (r2.model) return r2;
        if (r2.kind === 'busy' || r2.kind === 'timeout') r = r2;
      }
    }
    if (r.kind === 'busy') {
      throw new Error(r.status === 503
        ? 'Gemini 서버가 잠시 붐비고 있어요. 1분쯤 뒤에 다시 시도해 주세요.'
        : '지금 Gemini 무료 요청 한도(분당·하루)에 걸렸어요. 1~2분 뒤 다시 시도해 주세요. 계속 그렇다면 Google AI Studio에서 이 키의 무료 한도를 확인해 주세요.');
    }
    if (r.kind === 'timeout') {
      throw new Error('Gemini가 응답하지 않아 분석을 멈췄어요. 인터넷 연결을 확인하고 1분 뒤 다시 시도해 주세요.');
    }
    throw new Error('지금 이 API 키로 쓸 수 있는 Gemini 모델을 찾지 못했어요. Google AI Studio에서 새 키를 만들어 등록해 주세요.');
  }

  var SCAN_PROMPT = [
    '너는 한국 식품의 원재료명·영양성분표를 읽는 영양 분석 도우미다.',
    '사진에서 제품명, 원재료명, 영양성분표를 읽어 아래 규칙으로 JSON만 답한다.',
    '- 영양성분은 사진에 표시된 1회 제공량 기준 숫자만 적는다. 나트륨은 mg, 당류·탄수화물·단백질·지방·포화지방은 g, 열량은 kcal.',
    '- 영양성분표가 없거나 가려져 있으면 제품명과 원재료로 합리적으로 추정하고 confidence를 "low", note에 "영양성분표가 보이지 않아 추정값입니다"라고 적는다.',
    '- risk_items는 이 식품에서 실제로 문제가 되는 3~6개. affects에는 특히 주의할 대상(adult 일반성인, child 어린이, sugar 당류·혈당 관리, sodium 나트륨·혈압 관리)을 적는다.',
    '- alternatives는 이 식품 대신 먹을 수 있는 더 건강한 한국 식품 3개.',
    '- summary는 한 문장 존댓말. positives는 좋은 점 2~4개.',
    '- 사진이 식품 성분표가 아니면 product_name을 "식품 아님"으로 한다.'
  ].join('\n');

  var SCAN_SCHEMA = {
    type: 'object',
    properties: {
      product_name: { type: 'string' }, category: { type: 'string' }, serving: { type: 'string' },
      nutrition: {
        type: 'object',
        properties: {
          kcal: { type: 'number' }, sodium: { type: 'number' }, sugar: { type: 'number' },
          carb: { type: 'number' }, protein: { type: 'number' }, fat: { type: 'number' },
          sat_fat: { type: 'number' }, trans_fat: { type: 'number' }
        },
        required: ['kcal', 'sodium', 'sugar']
      },
      additive_count: { type: 'integer' }, processed_level: { type: 'integer' },
      ingredients: { type: 'string' },
      risk_items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' }, level: { type: 'string', enum: ['매우 높음', '높음', '주의', '낮음'] },
            why: { type: 'string' },
            affects: { type: 'array', items: { type: 'string', enum: ['adult', 'child', 'sugar', 'sodium'] } }
          },
          required: ['name', 'level', 'why']
        }
      },
      positives: { type: 'array', items: { type: 'string' } },
      alternatives: {
        type: 'array',
        items: {
          type: 'object',
          properties: { emoji: { type: 'string' }, name: { type: 'string' }, why: { type: 'string' } },
          required: ['name']
        }
      },
      summary: { type: 'string' },
      confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
      note: { type: 'string' }
    },
    required: ['product_name', 'nutrition']
  };

  function apiError(res, body) {
    var msg = geminiErrorText(body);
    if (res.status === 400 && /API key not valid/i.test(msg)) return 'API 키가 올바르지 않아요. 키를 다시 확인해 주세요.';
    if (res.status === 403) return 'API 키 권한이 없어요. Google AI Studio에서 키를 다시 확인해 주세요.';
    if (res.status === 404 || isModelUnavailable(res.status, msg)) return '지금은 이 API 키로 쓸 수 없는 AI 모델이에요. 잠시 후 다시 시도해 주세요.';
    if (res.status === 429) return '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.';
    if (res.status >= 500) return 'Gemini 서버가 잠시 응답하지 않아요. 다시 시도해 주세요.';
    return 'AI 분석에 실패했어요' + (msg ? ' (' + msg.slice(0, 140) + ')' : '') + '. 잠시 후 다시 시도해 주세요.';
  }

  /* 사진을 Gemini에 보내기 전에 줄인다.
     요즘 폰 사진은 2~5MB라 그대로 base64로 보내면 이미지 토큰이 크게 늘고
     업로드도 느리며 무료 등급 한도(분당 토큰·요청)에 빨리 걸린다.
     긴 변 1280px·JPEG 품질 0.82로 줄이면 보통 150KB 안팎이 되고,
     영양성분표 글자는 충분히 읽힌다. */
  var SHRINK_MAX = 1280;
  var SHRINK_QUALITY = 0.82;

  /* ms 안에 이미지가 로드되지 않으면 reject. blob URL이 멈춰도 다음 단계로 간다. */
  function loadImageBounded(src, ms) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        img.onload = img.onerror = null;
        try { img.src = ''; } catch (e) {}
        reject(timeoutError('이미지를 읽는 데 ' + Math.round(ms / 1000) + '초 넘게 걸렸어요'));
      }, ms);
      img.onload = function () {
        if (done) return;
        done = true; clearTimeout(timer); resolve(img);
      };
      img.onerror = function () {
        if (done) return;
        done = true; clearTimeout(timer); reject(new Error('이미지를 읽을 수 없어요'));
      };
      img.src = src;
    });
  }

  function readFileDataUrl(file, ms) {
    return new Promise(function (resolve, reject) {
      if (typeof FileReader === 'undefined') { reject(new Error('이미지를 읽을 수 없어요')); return; }
      var fr = new FileReader();
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        try { fr.abort(); } catch (e) {}
        reject(timeoutError('이미지를 읽는 데 ' + Math.round(ms / 1000) + '초 넘게 걸렸어요'));
      }, ms);
      fr.onload = function () {
        if (done) return;
        done = true; clearTimeout(timer); resolve(String(fr.result || ''));
      };
      fr.onerror = fr.onabort = function () {
        if (done) return;
        done = true; clearTimeout(timer); reject(new Error('이미지를 읽을 수 없어요'));
      };
      fr.readAsDataURL(file);
    });
  }

  /* 안드로이드·삼성 인터넷에서 URL.createObjectURL 결과가 멈추거나 실패해도
     ① 5초 안에 결과가 없으면 FileReader로 우회하고,
     ② 그래도 축소를 못 하면 원본 data URL로 분석을 계속한다. */
  async function shrinkImage(file) {
    var url = '';
    var dataUrl = '';
    var img = null;
    try { url = URL.createObjectURL(file); } catch (e) { url = ''; }
    if (url) {
      try { img = await loadImageBounded(url, TIMEOUTS.shrink); } catch (e) { img = null; }
    }
    if (!img) {
      dataUrl = await readFileDataUrl(file, TIMEOUTS.shrink);
      img = await loadImageBounded(dataUrl, TIMEOUTS.shrink);
    }
    try {
      if (!img.width || !img.height) throw new Error('이미지를 읽을 수 없어요');
      var max = SHRINK_MAX;
      var ratio = Math.min(1, max / Math.max(img.width, img.height));
      var w = Math.max(1, Math.round(img.width * ratio));
      var h = Math.max(1, Math.round(img.height * ratio));
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      var ctx = c.getContext('2d');
      /* PNG 투명 배경을 검게 만들지 않도록 흰색으로 깔아 준다 */
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      return c.toDataURL('image/jpeg', SHRINK_QUALITY);
    } catch (e) {
      if (dataUrl) return dataUrl;
      throw new Error('이미지를 줄이지 못했어요. 다른 사진으로 다시 시도해 주세요.');
    } finally {
      if (url) { try { URL.revokeObjectURL(url); } catch (e) {} }
    }
  }

  async function geminiScan(file, onStep) {
    var dataUrl = await shrinkImage(file);
    var mime = (dataUrl.match(/^data:(image\/[a-z]+);/) || [])[1] || 'image/jpeg';
    var base64 = dataUrl.split(',')[1];
    var body = {
      contents: [{ role: 'user', parts: [{ text: SCAN_PROMPT }, { inline_data: { mime_type: mime, data: base64 } }] }],
      generationConfig: { temperature: 0.15, responseMimeType: 'application/json', responseSchema: SCAN_SCHEMA }
    };
    var r = await callGemini(state.apiKey, body, onStep);
    var text = r.text;
    var json;
    try { json = JSON.parse(text); } catch (e) { throw new Error('AI 응답을 읽지 못했어요. 다시 시도해 주세요.'); }
    var cand = json.candidates && json.candidates[0];
    var out = cand && cand.content && cand.content.parts ? cand.content.parts.map(function (p) { return p.text || ''; }).join('') : '';
    if (!out) throw new Error('사진에서 성분표를 찾지 못했어요. 밝은 곳에서 다시 찍어 주세요.');
    var data;
    try { data = JSON.parse(out); } catch (e) { throw new Error('AI 응답 형식이 올바르지 않아요. 다시 시도해 주세요.'); }
    if (data.product_name === '식품 아님' || data.product_name === '인식 실패') {
      throw new Error('사진에서 식품 성분표를 찾지 못했어요. 원재료명과 영양성분표가 보이게 다시 찍어 주세요.');
    }
    return ENG.normalizeGemini(data, state.profile);
  }

  function reAnalyze(r) {
    /* 같은 결과를 다른 프로필 기준으로 다시 계산 */
    var raw = {
      name: r.product.name, category: r.product.category, emoji: r.product.emoji, tone: r.product.tone,
      serving: r.product.serving, ingredients: r.product.ingredients,
      kcal: r.nutrition.kcal, sodium: r.nutrition.sodium, sugar: r.nutrition.sugar,
      carb: r.nutrition.carb, protein: r.nutrition.protein, fat: r.nutrition.fat,
      satFat: r.nutrition.satFat, transFat: r.nutrition.transFat,
      additiveCount: r.additiveCount, processedLevel: r.processedLevel,
      alerts: r.alerts, positives: r.positives, alternatives: r.alternatives,
      confidence: r.product.confidence
    };
    return ENG.normalizeGemini({
      product_name: raw.name, category: raw.category, serving: raw.serving, ingredients: raw.ingredients,
      nutrition: { kcal: raw.kcal, sodium: raw.sodium, sugar: raw.sugar, carb: raw.carb, protein: raw.protein, fat: raw.fat, sat_fat: raw.satFat, trans_fat: raw.transFat },
      additive_count: raw.additiveCount, processed_level: raw.processedLevel,
      risk_items: raw.alerts, positives: raw.positives, alternatives: raw.alternatives, summary: r.summary
    }, state.profile);
  }

  /* ── 분석 실행 ── */
  function startSample(id) {
    if (!hasQuota()) { openPaywall('quota'); return; }
    var r = ENG.analyzeSample(id, state.profile);
    r.sampleId = id;
    afterAnalysis(r);
  }

  function analyzeUpload() {
    if (!state.file) { toast('사진을 먼저 선택해 주세요'); return; }
    if (!hasQuota()) { openPaywall('quota'); return; }
    if (!state.apiKey) { openNoKeySheet(); return; }
    runGeminiScan();
  }

  function setScanButton(btn, text) {
    btn.innerHTML = '<span class="spin"></span> ' + esc(text);
  }

  async function runGeminiScan() {
    var btn = $('#analyzeBtn');
    btn.disabled = true;
    setScanButton(btn, 'AI 분석 준비 중…');
    try {
      var r = await geminiScan(state.file, function (i, total, model, phase) {
        setScanButton(btn, (phase === 'retry' || i > 0 ? '다른 모델로 전환 중 ' : 'AI 분석 중 ') +
          '(' + (i + 1) + '/' + total + ')…');
      });
      afterAnalysis(r);
      toast('분석 완료! ' + r.score + '점 · ' + r.grade.grade + '등급');
    } catch (e) {
      toast(e.message || '분석에 실패했어요', true);
    } finally {
      btn.disabled = !state.file;
      btn.textContent = '성분 분석하기';
    }
  }

  function afterAnalysis(r) {
    if (!isPremium()) useQuota();
    state.result = r;
    addHistory(r);
    showResult(r);
    setView('result');
    setReportTab('balance');
  }

  function openNoKeySheet() {
    ask({
      title: 'Gemini API 키가 없어요',
      body: '사진을 실제로 읽으려면 API 키가 필요해요. 키 없이도 샘플 4종으로 화면을 체험할 수 있고, 데모 결과를 미리 볼 수도 있어요.',
      actions: [
        { label: '샘플로 체험하기', cls: 'btn', onClick: function () { closeAsk(); setView('scan'); var el = $('#samplesCard'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } },
        { label: 'API 키 등록하기', cls: 'btn soft', onClick: function () { closeAsk(); var i = $('#apiKeyInput'); if (i) { i.focus(); i.scrollIntoView({ behavior: 'smooth', block: 'center' }); } } },
        { label: '데모 결과 미리보기', cls: 'btn soft', onClick: function () { closeAsk(); var r = ENG.analyzeSimulation('dosirak', state.profile); r.sampleId = 'dosirak'; afterAnalysis(r); } }
      ]
    });
  }

  /* ── 결과 렌더 ── */
  var GRADE_TONE = {
    great: { color: '#0f9d63', soft: '#eaf9f1', line: '#cfedde', ink: '#0a6b45' },
    good: { color: '#7cb518', soft: '#f4fbe6', line: '#e0f0c2', ink: '#4d7308' },
    soso: { color: '#e5a012', soft: '#fff8e6', line: '#f5e3b5', ink: '#8a5c00' },
    warn: { color: '#ef7a2e', soft: '#fff3e9', line: '#f8dcc7', ink: '#9c4a12' },
    bad: { color: '#e5484d', soft: '#fff0ef', line: '#f8d2d0', ink: '#a3262a' },
    worst: { color: '#c92a2a', soft: '#ffeded', line: '#f5c9c9', ink: '#8f1d1d' }
  };

  function levelClass(level) {
    return level === '매우 높음' ? 'lv4' : level === '높음' ? 'lv3' : level === '주의' ? 'lv2' : 'lv1';
  }

  function metricRatio(alert, r) {
    var L = ENG.PROFILES[r.profileId].limits;
    if (alert.metric === 'sodium') return Math.round(r.nutrition.sodium / L.sodium * 100);
    if (alert.metric === 'sugar') return Math.round(r.nutrition.sugar / L.sugar * 100);
    if (alert.metric === 'satFat') return Math.round(r.nutrition.satFat / L.satFat * 100);
    return null;
  }

  function showResult(r) {
    state.result = r;
    var t = GRADE_TONE[r.grade.tone] || GRADE_TONE.good;
    var card = $('#scoreCard');
    card.style.setProperty('--grade', t.color);
    card.style.setProperty('--grade-soft', t.soft);
    card.style.setProperty('--grade-line', t.line);
    card.style.setProperty('--grade-ink', t.ink);

    $('#prodEmoji').textContent = r.product.emoji;
    $('#prodName').textContent = r.product.name;
    $('#prodSub').textContent = r.product.serving + ' · ' + r.product.category + ' · ' + fmtDate(r.createdAt);
    $('#resultProfile').textContent = r.profileName;
    $('#resultSource').textContent = r.source === 'gemini' ? 'AI 사진 분석' : r.simulated ? '데모 시뮬레이션' : '샘플 체험';
    $('#simBanner').classList.toggle('hidden', !r.simulated);
    $('#aiBanner').classList.toggle('hidden', r.source !== 'gemini');

    $('#scoreNum').textContent = r.score;
    $('#gradeMini').textContent = r.grade.grade;
    $('#gradeBadge').innerHTML = '<b>' + r.grade.grade + '</b><span>' + r.grade.label + '</span>';
    $('#summaryLine').textContent = r.summary;

    var p = ENG.PROFILES[r.profileId];
    $('#scoreMeta').innerHTML =
      '<span class="meta-chip">' + p.emoji + ' ' + p.name + ' 기준</span>' +
      '<span class="meta-chip">첨가물 ' + r.additiveCount + '개</span>' +
      '<span class="meta-chip">가공도 ' + r.processedLevel + '/3</span>' +
      (r.source === 'gemini' ? '<span class="meta-chip">AI 판독</span>' : '<span class="meta-chip">샘플 데이터</span>');

    var c = 2 * Math.PI * 68;
    var fill = $('#gaugeFill');
    fill.setAttribute('stroke-dasharray', c.toFixed(2));
    fill.setAttribute('stroke-dashoffset', c.toFixed(2));
    $('#gaugeG1').setAttribute('stop-color', t.color);
    $('#gaugeG2').setAttribute('stop-color', t.color);
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        fill.setAttribute('stroke-dashoffset', (c * (1 - r.score / 100)).toFixed(2));
      });
    });

    renderBars(r);
    renderAlerts(r);
    renderAlternatives(r);
    renderPositives(r);
    renderIngredients(r);
    updateLocks();
    $('#histPromo').textContent = isPremium() ? (state.history.length + '건 저장됨') : '무료 회원은 잠겨 있어요';
    document.querySelector('#view-result').scrollTop = 0;
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function renderBars(r) {
    var L = ENG.PROFILES[r.profileId].limits;
    var n = r.nutrition;
    var rows = [
      { name: '열량', icon: '🔥', val: won(n.kcal) + 'kcal', pct: Math.round(n.kcal / 2000 * 100), hint: '하루 2,000kcal' },
      { name: '당류', icon: '🍬', val: n.sugar + 'g', pct: Math.round(n.sugar / L.sugar * 100), hint: '내 기준 ' + L.sugar + 'g' },
      { name: '나트륨', icon: '🧂', val: won(n.sodium) + 'mg', pct: Math.round(n.sodium / L.sodium * 100), hint: '내 기준 ' + won(L.sodium) + 'mg' },
      { name: '단백질', icon: '💪', val: n.protein + 'g', pct: Math.round(n.protein / 60 * 100), hint: '하루 60g 중', good: true },
      { name: '지방', icon: '🥑', val: n.fat + 'g', pct: Math.round(n.fat / 55 * 100), hint: '하루 55g 중' }
    ];
    $('#bars').innerHTML = rows.map(function (row) {
      var cls = row.good ? 'good' : row.pct >= 85 ? 'bad' : row.pct >= 50 ? 'mid' : 'good';
      return '<div class="bar-row ' + cls + '">' +
        '<span class="bar-name"><i>' + row.icon + '</i>' + row.name + '</span>' +
        '<span class="bar-track"><i class="bar-fill" data-w="' + Math.min(100, row.pct) + '"></i></span>' +
        '<span class="bar-val">' + row.val + '<small>' + row.hint + ' · ' + row.pct + '%</small></span></div>';
    }).join('');
    requestAnimationFrame(function () {
      $$('#bars .bar-fill').forEach(function (el) { el.style.width = el.getAttribute('data-w') + '%'; });
    });
    $('#barsNote').textContent = '내 기준(' + ENG.PROFILES[r.profileId].name + ') 대비 비율이에요. 포화지방 ' + n.satFat + 'g · 첨가물 ' + r.additiveCount + '개 감지.';
  }

  function renderIngredients(r) {
    $('#ingredientsText').textContent = r.product.ingredients || '사진에서 원재료명을 읽지 못했어요.';
    $('#alertSub').textContent = r.profileName + ' 기준으로 ' + r.alerts.length + '개를 골랐어요';
    var top = r.alerts[0];
    $('#alertSummary').innerHTML = top
      ? '<span class="alert-chip">주의 성분 ' + r.alerts.length + '개</span>' +
        '<span class="alert-chip hot">가장 높은 단계 · ' + top.level + '</span>' +
        '<span class="alert-chip">' + esc(top.name) + '</span>'
      : '<span class="alert-chip ok">내 기준에서 두드러진 위험 성분이 없어요</span>';
  }

  function renderAlerts(r) {
    var box = $('#alertList');
    if (!r.alerts.length) {
      box.innerHTML = '<div class="alert-ok">이 프로필 기준으로 크게 주의할 성분이 없어요. 양과 횟수만 지켜 주세요.</div>';
      return;
    }
    box.innerHTML = r.alerts.map(function (a) {
      var ratio = metricRatio(a, r);
      return '<div class="alert"><span class="alert-lv ' + levelClass(a.level) + '">' + a.level + '</span>' +
        '<div><b>' + esc(a.name) + '</b><p>' + esc(a.why) + '</p>' +
        (ratio != null ? '<span class="ratio">내 기준의 ' + ratio + '%</span>' : '') + '</div></div>';
    }).join('');
  }

  function coupangEnabled() { return ENABLE_COUPANG_PARTNERS && state.coupang; }
  function partnerUrl(name) {
    var key = PRODUCT_MAP[name] || name;
    if (PARTNER_LINKS[key]) return PARTNER_LINKS[key];
    return COUPANG_SEARCH + encodeURIComponent(name);
  }
  function buyBtn(name) {
    if (!coupangEnabled()) return '';
    return '<a class="buy-btn" href="' + partnerUrl(name) + '" target="_blank" rel="noopener sponsored">쿠팡에서 최저가 보기<span>↗</span></a>';
  }

  function renderAlternatives(r) {
    var prem = isPremium();
    var list = r.alternatives || [];
    var html = '';
    if (!list.length) {
      html = '<p class="fine">대체 식품 추천이 없어요.</p>';
    } else {
      /* 무료 회원도 첫 번째 추천은 잠금 없이 열어 둔다(쿠팡 파트너스 버튼 · 고지 노출). */
      html = altCard(list[0], false);
      if (!prem && list.length > 1) {
        html += '<div class="alt-lock"><b>🔒 2·3순위 추천 ' + (list.length - 1) + '개는 패스로 열려요</b>' +
          '<p>칼로리·나트륨 비교와 구매 링크까지 한 번에 볼 수 있어요. 첫 번째 추천은 무료예요.</p>' +
          '<button class="btn tiny" type="button" data-unlock-alt>패스로 열기</button>' +
          '</div>';
        html += '<div class="alt-locked-list">' +
          list.slice(1).map(function (a) { return altCard(a, true); }).join('') + '</div>';
      } else {
        list.slice(1).forEach(function (a) { html += altCard(a, false); });
      }
    }
    $('#altList').innerHTML = html;
    $$('[data-unlock-alt]').forEach(function (b) {
      b.addEventListener('click', function () { openPaywall('detail'); });
    });
    $('#altDisclosure').classList.toggle('hidden', !coupangEnabled() || !list.length);
    var sub = $('#altSub');
    if (sub) sub.textContent = prem ? '같은 상황에서 바꿔 볼 수 있는 선택' : '첫 번째 추천은 무료로 열려 있어요';
  }

  function altCard(a, locked) {
    return '<div class="alt' + (locked ? ' alt-locked' : '') + '"' + (locked ? ' aria-hidden="true"' : '') + '>' +
      '<span class="alt-em">' + esc(a.emoji) + '</span>' +
      '<div><b>' + esc(a.name) + '</b><p>' + esc(a.why) + '</p>' +
      (locked ? '' : buyBtn(a.name)) + '</div></div>';
  }

  function renderPositives(r) {
    $('#positives').innerHTML = (r.positives && r.positives.length)
      ? r.positives.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('')
      : '<li>표시된 좋은 점이 없어요.</li>';
  }

  function setReportTab(name) {
    state.resultTab = name;
    $$('.rtab').forEach(function (b) {
      var on = b.getAttribute('data-rtab') === name;
      b.setAttribute('aria-selected', String(on));
    });
    ['balance', 'ingredients', 'alternatives'].forEach(function (n) {
      var el = $('#panel-' + n);
      if (el) el.hidden = n !== name;
    });
  }

  /* ── 잠금 ── */
  function updateLocks() {
    var prem = isPremium();
    $$('.locked-wrap').forEach(function (w) { w.classList.toggle('locked', !prem); });
    $$('.js-lockdot').forEach(function (el) { el.classList.toggle('hidden', prem); });
    $$('.js-disclosure').forEach(function (el) { el.classList.toggle('hidden', !coupangEnabled()); });
    var shop = $('#shopDisclosure');
    if (shop) shop.classList.toggle('hidden', !coupangEnabled());
  }

  /* ── 보관함 ── */
  function addHistory(r) {
    var entry = JSON.parse(JSON.stringify(r));
    entry.sampleId = r.sampleId || null;
    state.history = state.history.filter(function (h) { return !(h.product.name === r.product.name && Math.abs(new Date(h.createdAt) - new Date(r.createdAt)) < 4000); });
    state.history.unshift(entry);
    state.history = state.history.slice(0, 60);
    set(KEYS.history, state.history);
    renderHistory();
  }

  function renderHistory() {
    var prem = isPremium();
    var list = state.history;
    $('#historySub').textContent = list.length + '건 · ' + (prem ? '전체 열람 가능' : '패스로 열람');
    $('#historyLocked').classList.toggle('hidden', prem || !list.length);
    $('#historyLockedText').textContent = '지금까지 ' + list.length + '건이 저장돼 있어요. 패스로 열면 바로 볼 수 있어요.';
    $('#historyEmpty').classList.toggle('hidden', list.length > 0);
    $('#historyList').innerHTML = (!prem || !list.length) ? '' : list.map(function (h) {
      var t = GRADE_TONE[h.grade.tone] || GRADE_TONE.good;
      return '<button class="hist" type="button" data-hist="' + h.id + '">' +
        '<span class="hist-em">' + h.product.emoji + '</span>' +
        '<span class="hist-mid"><b>' + esc(h.product.name) + '</b><span>' + h.profileName + ' · ' + fmtDate(h.createdAt) + '</span></span>' +
        '<span class="hist-score" style="--g:' + t.color + ';--g-soft:' + t.soft + ';--g-line:' + t.line + '"><b>' + h.score + '</b><span>' + h.grade.grade + '</span></span>' +
        '</button>';
    }).join('');
    $$('[data-hist]').forEach(function (b) {
      b.addEventListener('click', function () {
        var h = state.history.filter(function (x) { return x.id === b.getAttribute('data-hist'); })[0];
        if (!h) return;
        state.result = h;
        showResult(h);
        setView('result');
        setReportTab('balance');
      });
    });
    renderSettingsData();
  }

  /* ── 설정 렌더 ── */
  function renderPassBox() {
    var box = $('#passBox');
    if (!box) return;
    if (isPremium()) {
      var p = PLANS[state.pass.plan];
      var left = daysLeft(state.pass.expiresAt);
      box.innerHTML = '<b>' + p.name + ' 이용 중</b>' +
        '<span>' + (left == null ? '평생 이용 · 추가 결제 없음' : left + '일 남음 · ' + fmtDate(state.pass.expiresAt) + '까지') + '</span>' +
        (state.pass.code ? '<span>등록 코드 <code>' + esc(state.pass.code) + '</code></span>' : '<span>계좌이체 코드로 등록된 이용권이에요</span>');
    } else {
      box.innerHTML = '<b>무료 회원</b><span>하루 ' + FREE_SCAN_PER_DAY + '회 스캔 · 성분 상세는 패스로 열려요</span>';
    }
  }

  function renderSettingsData() {
    var q = quotaState();
    var el;
    if ((el = $('#dataHistCount'))) el.textContent = state.history.length + '건';
    if ((el = $('#dataQuota'))) el.textContent = isPremium() ? '무제한' : q.used + ' / ' + FREE_SCAN_PER_DAY;
    if ((el = $('#dataKey'))) el.textContent = state.apiKey ? '등록됨' : '없음';
    if ((el = $('#dataPlan'))) el.textContent = state.plan ? (state.plan.target + 'kcal') : '없음';
    if ((el = $('#settingsKeyState'))) el.textContent = state.apiKey ? '등록됨 · ' + activeModel() : '연결 안 됨 · 샘플 모드';
    if ((el = $('#appVersion'))) el.textContent = APP.version;
  }

  /* ── 결제 모달 ── */
  function openPaywall(reason) {
    state.payReason = reason || 'detail';
    var title = $('#payTitle'), lead = $('#payLead');
    if (reason === 'quota') {
      title.textContent = '오늘 무료 스캔을 다 썼어요';
      lead.textContent = '패스로 열면 무제한으로 스캔하고 보관함도 볼 수 있어요.';
    } else if (reason === 'week') {
      title.textContent = '7일 식단 · 장보기 열기';
      lead.textContent = 'Day 1은 무료예요. 패스로 일주일 전체를 열어 보세요.';
    } else if (reason === 'history') {
      title.textContent = '보관함 열기';
      lead.textContent = '지금까지 기록한 스캔을 모두 볼 수 있어요.';
    } else {
      title.textContent = '성분 상세 · 맞춤 경고 열기';
      lead.textContent = '첨가물 맞춤 경고와 대체 식품 2·3순위까지 열려요. 한 번 열면 자동갱신 없이 계속 써요.';
    }
    renderPlans();
    $('#payModal').hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(function () { $('#voucherInput').focus({ preventScroll: true }); }, 120);
  }
  function closePaywall() {
    $('#payModal').hidden = true;
    document.body.style.overflow = '';
  }
  var selectedPlan = 'annual';
  function renderPlans() {
    $('#planList').innerHTML = Object.keys(PLANS).map(function (id) {
      var p = PLANS[id];
      return '<button class="plan" type="button" role="radio" data-plan="' + id + '" aria-checked="' + (selectedPlan === id) + '">' +
        (p.badge ? '<span class="plan-badge">' + p.badge + '</span>' : '') +
        '<span class="p-radio"></span>' +
        '<span class="plan-mid"><b>' + p.name + '</b><span>' + p.cycle + '</span></span>' +
        '<span class="plan-price"><b>' + won(p.price) + '원</b><span>' + p.unit + '</span></span></button>';
    }).join('');
    $$('[data-plan]').forEach(function (b) {
      b.addEventListener('click', function () { selectedPlan = b.getAttribute('data-plan'); renderPlans(); });
    });
  }

  function redeem() {
    var input = $('#voucherInput');
    var msg = $('#voucherMsg');
    var parsed = parseVoucher(input.value);
    msg.classList.remove('err', 'ok');
    if (!parsed.ok) { msg.textContent = parsed.msg; msg.classList.add('err'); return; }
    var used = get(KEYS.used, []) || [];
    if (used.indexOf(parsed.code) !== -1) {
      msg.textContent = '이 기기에서 이미 사용한 코드예요.'; msg.classList.add('err'); return;
    }
    activatePass(parsed.plan, parsed.code);
    msg.textContent = parsed.label + '이 열렸어요! 이제 상세 분석을 볼 수 있어요.';
    msg.classList.add('ok');
    toast(parsed.label + ' 이용권이 등록됐어요');
    if (state.result) updateLocks();
    renderHistory();
    renderWeek();
    setTimeout(closePaywall, 900);
  }

  /* ── 안내 모달 ── */
  function ask(opts) {
    $('#askTitle').textContent = opts.title || '알림';
    $('#askBody').textContent = opts.body || '';
    $('#askActions').innerHTML = '';
    (opts.actions || []).forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = a.cls || 'btn soft';
      b.textContent = a.label;
      b.addEventListener('click', a.onClick || closeAsk);
      $('#askActions').appendChild(b);
    });
    $('#askModal').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeAsk() {
    $('#askModal').hidden = true;
    document.body.style.overflow = '';
  }

  /* ── 식단 플래너 ──────────────────────────────────────── */
  var ACTIVITY = {
    low: { name: '거의 앉아서', factor: 1.2 },
    light: { name: '가볍게', factor: 1.375 },
    normal: { name: '보통', factor: 1.55 },
    high: { name: '많이', factor: 1.725 },
    very: { name: '매우 많이', factor: 1.9 }
  };
  var BODY = {
    slim: { name: '마른 체형', adj: 80, protein: 0.05 },
    standard: { name: '표준 체형', adj: 0, protein: 0 },
    belly: { name: '복부·하체', adj: -80, protein: 0.1 },
    muscular: { name: '근육·탄탄', adj: 100, protein: 0.2 }
  };
  var GOAL = { cut: '체지방 감량', keep: '건강 유지', bulk: '근력·벌크업' };

  var SLOTS = [
    { key: 'breakfast', label: '아침', emoji: '🌅' },
    { key: 'lunch', label: '점심', emoji: '☀️' },
    { key: 'dinner', label: '저녁', emoji: '🌙' },
    { key: 'snack', label: '간식', emoji: '🍎' }
  ];
  var SHARES = { breakfast: 0.26, lunch: 0.34, dinner: 0.28, snack: 0.12 };

  var MEAL_BANK = {
    breakfast: [
      { name: '현미밥 2/3공기 + 계란 2개 + 김치', kcal: 430, p: 22, c: 48, f: 14, note: '계란은 반숙으로', shop: ['현미', '계란', '김치'] },
      { name: '그릭요거트 150g + 베리 + 아몬드 10g', kcal: 320, p: 18, c: 28, f: 15, note: '무가당 요거트', shop: ['그릭요거트', '베리', '아몬드'] },
      { name: '두부 1/2모 부침 + 현미밥 1/2공기 + 미역국', kcal: 390, p: 24, c: 36, f: 15, note: '간장은 1/2큰술', shop: ['두부', '현미', '미역'] },
      { name: '오트밀 50g + 우유 200mL + 바나나 1/2개', kcal: 360, p: 15, c: 55, f: 9, note: '설탕 없이', shop: ['오트밀', '우유', '바나나'] },
      { name: '닭가슴살 샐러드 + 삶은 계란 1개', kcal: 330, p: 30, c: 14, f: 17, note: '드레싱은 오일 1작은술', shop: ['닭가슴살', '샐러드채소', '계란'] },
      { name: '김밥 1줄 + 두유', kcal: 470, p: 16, c: 70, f: 14, note: '단무지는 빼고', shop: ['김밥재료', '두유'] }
    ],
    lunch: [
      { name: '현미밥 1공기 + 닭가슴살 120g + 브로콜리', kcal: 560, p: 38, c: 62, f: 14, note: '닭가슴살은 수비드', shop: ['현미', '닭가슴살', '브로콜리'] },
      { name: '비빔밥 + 계란 1개 (고추장 1/2)', kcal: 620, p: 22, c: 92, f: 16, note: '나물 많이', shop: ['현미', '시금치', '콩나물', '계란'] },
      { name: '연어구이 + 현미밥 2/3공기 + 샐러드', kcal: 590, p: 32, c: 50, f: 26, note: '연어 120g', shop: ['연어', '현미', '샐러드채소'] },
      { name: '소고기 미역국 + 현미밥 + 나물 2종', kcal: 600, p: 30, c: 72, f: 18, note: '국은 싱겁게', shop: ['소고기', '현미', '미역', '시금치'] },
      { name: '통밀 샌드위치 + 그릭요거트', kcal: 520, p: 26, c: 52, f: 20, note: '마요네즈 대신 머스터드', shop: ['통밀빵', '닭가슴살', '그릭요거트'] },
      { name: '김치찌개(돼지고기) + 현미밥 2/3 + 계란말이', kcal: 640, p: 28, c: 62, f: 28, note: '김치는 1/2접시', shop: ['돼지고기', '김치', '현미', '계란'] },
      { name: '현미 닭가슴살 볶음밥', kcal: 580, p: 35, c: 68, f: 16, note: '기름 1큰술', shop: ['현미', '닭가슴살', '브로콜리'] }
    ],
    dinner: [
      { name: '두부 김치찌개 + 현미밥 1/2공기', kcal: 480, p: 24, c: 44, f: 22, note: '국물은 적게', shop: ['두부', '김치', '현미'] },
      { name: '닭가슴살 스테이크 + 구운 채소', kcal: 430, p: 36, c: 22, f: 22, note: '올리브오일 1큰술', shop: ['닭가슴살', '브로콜리', '올리브오일'] },
      { name: '고등어구이 + 현미밥 1/2공기 + 미역국', kcal: 520, p: 30, c: 42, f: 24, note: '소금은 앞뒤 살짝', shop: ['고등어', '현미', '미역'] },
      { name: '통밀 파스타 샐러드 + 닭가슴살', kcal: 540, p: 30, c: 58, f: 18, note: '드레싱 1/2', shop: ['통밀파스타', '닭가슴살', '방울토마토'] },
      { name: '잡채 + 현미밥 1/2공기', kcal: 500, p: 16, c: 78, f: 12, note: '당면은 1/2', shop: ['잡채재료', '현미'] },
      { name: '순두부찌개 + 현미밥 1/2공기 + 나물', kcal: 460, p: 24, c: 46, f: 18, note: '계란 1개 넣기', shop: ['순두부', '현미', '시금치', '계란'] }
    ],
    snack: [
      { name: '그릭요거트 100g + 아몬드 10g', kcal: 180, p: 12, c: 10, f: 10, note: '무가당', shop: ['그릭요거트', '아몬드'] },
      { name: '사과 1개 + 무가당 땅콩버터 1작은술', kcal: 200, p: 5, c: 28, f: 9, note: '껍질째', shop: ['사과', '땅콩버터'] },
      { name: '삶은 계란 2개', kcal: 150, p: 13, c: 1, f: 10, note: '소금 없이', shop: ['계란'] },
      { name: '단백질 쉐이크 1잔', kcal: 120, p: 20, c: 5, f: 2, note: '물로 타기', shop: ['단백질쉐이크'] },
      { name: '방울토마토 10개 + 치즈 1장', kcal: 130, p: 6, c: 8, f: 7, note: '간식 대용', shop: ['방울토마토', '치즈'] },
      { name: '고구마 1개(중) + 두유', kcal: 230, p: 7, c: 46, f: 3, note: '삶아서', shop: ['고구마', '두유'] }
    ]
  };

  var SHOP_DB = {
    '닭가슴살': { cat: '단백질', qty: '1kg' }, '계란': { cat: '단백질', qty: '30구 1판' },
    '두부': { cat: '단백질', qty: '4팩' }, '연어': { cat: '단백질', qty: '400g' },
    '소고기': { cat: '단백질', qty: '600g' }, '돼지고기': { cat: '단백질', qty: '600g' },
    '고등어': { cat: '단백질', qty: '2마리' }, '순두부': { cat: '단백질', qty: '3팩' },
    '그릭요거트': { cat: '유제품·간식', qty: '4개' }, '우유': { cat: '유제품·간식', qty: '1L' },
    '두유': { cat: '유제품·간식', qty: '6팩' }, '치즈': { cat: '유제품·간식', qty: '1팩' },
    '단백질쉐이크': { cat: '유제품·간식', qty: '7포' }, '아몬드': { cat: '유제품·간식', qty: '200g' },
    '땅콩버터': { cat: '유제품·간식', qty: '1병' },
    '현미': { cat: '곡물·주식', qty: '2kg' }, '오트밀': { cat: '곡물·주식', qty: '500g' },
    '통밀빵': { cat: '곡물·주식', qty: '1봉' }, '통밀파스타': { cat: '곡물·주식', qty: '1봉' },
    '고구마': { cat: '곡물·주식', qty: '7개' }, '김밥재료': { cat: '곡물·주식', qty: '2인분' },
    '잡채재료': { cat: '곡물·주식', qty: '1봉' },
    '사과': { cat: '과일·채소', qty: '7개' }, '바나나': { cat: '과일·채소', qty: '1송이' },
    '베리': { cat: '과일·채소', qty: '2팩' }, '방울토마토': { cat: '과일·채소', qty: '2팩' },
    '브로콜리': { cat: '과일·채소', qty: '3개' }, '샐러드채소': { cat: '과일·채소', qty: '3봉' },
    '시금치': { cat: '과일·채소', qty: '2단' }, '콩나물': { cat: '과일·채소', qty: '2봉' },
    '김치': { cat: '양념·기타', qty: '1통' }, '미역': { cat: '양념·기타', qty: '1봉' },
    '올리브오일': { cat: '양념·기타', qty: '1병' }
  };

  function readPlanInputs() {
    return {
      gender: $('#genderSeg .seg-btn[aria-checked="true"]').getAttribute('data-gender'),
      age: Math.max(14, Math.min(90, Number($('#pAge').value) || 42)),
      height: Math.max(120, Math.min(220, Number($('#pHeight').value) || 170)),
      weight: Math.max(30, Math.min(200, Number($('#pWeight').value) || 70)),
      goalWeight: Math.max(30, Math.min(200, Number($('#pGoalWeight').value) || 68)),
      body: $('#bodySeg .choose[aria-checked="true"]').getAttribute('data-body'),
      goal: $('#goalSeg .seg-btn[aria-checked="true"]').getAttribute('data-goal'),
      activity: $('#pActivity').value
    };
  }

  function calcPlan(s) {
    var male = s.gender === 'male';
    var bmr = 10 * s.weight + 6.25 * s.height - 5 * s.age + (male ? 5 : -161);
    var act = ACTIVITY[s.activity] || ACTIVITY.normal;
    var tdee = bmr * act.factor;
    var body = BODY[s.body] || BODY.standard;
    var adj = s.goal === 'cut' ? -400 : s.goal === 'bulk' ? 300 : 0;
    var target = Math.round((tdee + adj + body.adj) / 10) * 10;
    var floor = male ? 1500 : 1200;
    target = Math.max(target, floor);
    var perKg = s.goal === 'cut' ? 1.8 : s.goal === 'bulk' ? 1.9 : 1.4;
    perKg += body.protein;
    var protein = Math.round(s.goalWeight * perKg);
    var fat = Math.round(target * 0.26 / 9);
    var carb = Math.max(30, Math.round((target - protein * 4 - fat * 9) / 4));
    var kcalFromMacros = carb * 4 + protein * 4 + fat * 9;
    var diff = s.goalWeight - s.weight;
    var weekly = s.goal === 'cut' ? -0.45 : s.goal === 'bulk' ? 0.3 : 0;
    return {
      bmr: Math.round(bmr), tdee: Math.round(tdee), target: target,
      carb: carb, protein: protein, fat: fat,
      macroKcal: kcalFromMacros,
      pPct: Math.round(protein * 4 / kcalFromMacros * 100),
      cPct: Math.round(carb * 4 / kcalFromMacros * 100),
      fPct: Math.round(fat * 9 / kcalFromMacros * 100),
      diff: diff, weekly: weekly, gender: s.gender, body: s.body, goal: s.goal,
      activity: s.activity, weight: s.weight, goalWeight: s.goalWeight
    };
  }

  function pickMeal(pool, target, offset) {
    var sorted = pool.map(function (m, i) { return { m: m, d: Math.abs(m.kcal - target), i: i }; })
      .sort(function (a, b) { return a.d - b.d; });
    var top = sorted.slice(0, 3);
    return top[(offset) % top.length].m;
  }

  function buildWeek(target) {
    var days = [];
    for (var d = 0; d < 7; d++) {
      var meals = SLOTS.map(function (slot, i) {
        var m = pickMeal(MEAL_BANK[slot.key], target * SHARES[slot.key], d + i);
        return { slot: slot.label, emoji: slot.emoji, name: m.name, kcal: m.kcal, protein: m.p, carb: m.c, fat: m.f, note: m.note, shop: m.shop };
      });
      var total = meals.reduce(function (a, m) { return a + m.kcal; }, 0);
      days.push({ day: d + 1, meals: meals, total: total });
    }
    var shopMap = {};
    days.forEach(function (day) {
      day.meals.forEach(function (m) {
        (m.shop || []).forEach(function (name) { shopMap[name] = true; });
      });
    });
    var shopping = Object.keys(shopMap).map(function (name) {
      var db = SHOP_DB[name] || { cat: '기타', qty: '1개' };
      return { name: name, cat: db.cat, qty: db.qty };
    });
    var avg = Math.round(days.reduce(function (a, d) { return a + d.total; }, 0) / days.length);
    return { days: days, shopping: shopping, target: target, avg: avg };
  }

  function renderPlanSummary(plan) {
    var goalTxt = GOAL[plan.goal];
    var bodyTxt = BODY[plan.body].name;
    var diffTxt = plan.diff === 0 ? '유지' : (plan.diff > 0 ? '+' : '') + plan.diff.toFixed(1) + 'kg';
    $('#planSummary').innerHTML =
      '<div class="sum-hero">' +
        '<span>하루 권장 칼로리</span>' +
        '<b>' + won(plan.target) + '<small>kcal</small></b>' +
        '<em>' + goalTxt + ' · ' + bodyTxt + '</em>' +
      '</div>' +
      '<div class="sum-rows">' +
        '<div><span>기초대사량 (BMR)</span><b>' + won(plan.bmr) + ' kcal</b></div>' +
        '<div><span>활동 대사량 (TDEE)</span><b>' + won(plan.tdee) + ' kcal</b></div>' +
        '<div><span>목표 체중</span><b>' + plan.goalWeight + 'kg <i>(' + diffTxt + ')</i></b></div>' +
        '<div><span>예상 변화</span><b>주 ' + (plan.weekly > 0 ? '+' : '') + plan.weekly + 'kg</b></div>' +
      '</div>' +
      '<div class="macro-head"><b>영양 비율</b><span>탄단지</span></div>' +
      '<div class="macro-stack">' +
        '<i class="m-carb" style="width:' + plan.cPct + '%"></i>' +
        '<i class="m-pro" style="width:' + plan.pPct + '%"></i>' +
        '<i class="m-fat" style="width:' + plan.fPct + '%"></i>' +
      '</div>' +
      '<ul class="macro-list">' +
        '<li><span class="dot m-carb"></span>탄수화물<b>' + plan.carb + 'g</b><em>' + plan.cPct + '%</em></li>' +
        '<li><span class="dot m-pro"></span>단백질<b>' + plan.protein + 'g</b><em>' + plan.pPct + '%</em></li>' +
        '<li><span class="dot m-fat"></span>지방<b>' + plan.fat + 'g</b><em>' + plan.fPct + '%</em></li>' +
      '</ul>' +
      '<p class="fine">' + ACTIVITY[plan.activity].name + ' 활동 기준 · 단백질 ' + (plan.protein / plan.goalWeight).toFixed(1) + 'g/kg</p>';
    $('#dataPlan').textContent = plan.target + 'kcal';
  }

  function renderDay() {
    if (!state.week) return;
    var day = state.week.days[(state.planDay || 1) - 1];
    if (!day) return;
    $('#planDaySub').textContent = '목표 ' + won(state.week.target) + 'kcal · 이 날 ' + won(day.total) + 'kcal';
    $('#planDay').innerHTML = day.meals.map(function (m) {
      return '<div class="meal">' +
        '<span class="meal-em">' + m.emoji + '</span>' +
        '<div class="meal-mid"><b>' + m.slot + '</b><p>' + esc(m.name) + '</p>' +
        '<ul class="meal-tags"><li>' + m.kcal + 'kcal</li><li>단백질 ' + m.protein + 'g</li><li>탄수 ' + m.carb + 'g</li></ul>' +
        (m.note ? '<small>' + esc(m.note) + '</small>' : '') + '</div></div>';
    }).join('');
  }

  function renderWeek() {
    var wrap = $('#weekWrap');
    if (!wrap) return;
    if (!state.week) {
      $('#weekTable').innerHTML = '<div class="summary-empty">식단을 계산하면 7일 표가 만들어져요.</div>';
      $('#shoppingList').innerHTML = '';
      return;
    }
    var w = state.week;
    $('#weekTable').innerHTML = w.days.map(function (d) {
      var protein = d.meals.reduce(function (a, m) { return a + (Number(m.protein) || 0); }, 0);
      return '<div class="week-row"><b>Day ' + d.day + '</b>' +
        '<div class="week-meals">' + d.meals.map(function (m) {
          return '<span title="' + esc(m.name) + '"><i>' + m.slot + '</i>' + esc(m.name) + '</span>';
        }).join('') + '</div>' +
        '<em class="week-kcal">' + won(d.total) + '<small>kcal</small><small>단백질 ' + protein + 'g</small></em></div>';
    }).join('');
    $('#weekNote').textContent = '목표 ' + won(w.target) + 'kcal · 7일 평균 ' + won(w.avg) + 'kcal. 밥 양으로 ±100kcal 조절하세요.';
    var saved = get(KEYS.shopping, {}) || {};
    var cats = ['단백질', '곡물·주식', '과일·채소', '유제품·간식', '양념·기타', '기타'];
    var html = '';
    cats.forEach(function (cat) {
      var items = w.shopping.filter(function (s) { return s.cat === cat; });
      if (!items.length) return;
      html += '<div class="shop-cat"><b>' + cat + '</b><div class="shop-items">' + items.map(function (s) {
        return '<label class="shop-item"><input type="checkbox" data-shop="' + esc(s.name) + '"' + (saved[s.name] ? ' checked' : '') + '>' +
          '<span class="s-name">' + esc(s.name) + '</span><span class="s-qty">' + esc(s.qty) + '</span>' +
          (coupangEnabled() ? '<a class="buy-mini" href="' + partnerUrl(s.name) + '" target="_blank" rel="noopener sponsored">쿠팡</a>' : '') +
          '</label>';
      }).join('') + '</div></div>';
    });
    $('#shoppingList').innerHTML = html;
    $$('[data-shop]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var cur = get(KEYS.shopping, {}) || {};
        cur[cb.getAttribute('data-shop')] = cb.checked;
        set(KEYS.shopping, cur);
      });
    });
    $('#shopDisclosure').classList.toggle('hidden', !coupangEnabled());
  }

  function shortMeal(name) {
    var n = name.split(' + ')[0];
    return n.length > 12 ? n.slice(0, 12) + '…' : n;
  }

  function savePlanInputs() {
    var pick = {};
    pick.gender = $('#genderSeg .seg-btn[aria-checked="true"]').getAttribute('data-gender');
    pick.body = $('#bodySeg .choose[aria-checked="true"]').getAttribute('data-body');
    pick.goal = $('#goalSeg .seg-btn[aria-checked="true"]').getAttribute('data-goal');
    pick.age = $('#pAge').value; pick.height = $('#pHeight').value;
    pick.weight = $('#pWeight').value; pick.goalWeight = $('#pGoalWeight').value;
    pick.activity = $('#pActivity').value;
    set(KEYS.planSettings, pick);
  }

  function restorePlanInputs() {
    var p = get(KEYS.planSettings, null);
    if (!p) return;
    if (p.age) $('#pAge').value = p.age;
    if (p.height) $('#pHeight').value = p.height;
    if (p.weight) $('#pWeight').value = p.weight;
    if (p.goalWeight) $('#pGoalWeight').value = p.goalWeight;
    if (p.activity) $('#pActivity').value = p.activity;
    $$('#genderSeg .seg-btn').forEach(function (b) { b.setAttribute('aria-checked', String(b.getAttribute('data-gender') === p.gender)); });
    $$('#bodySeg .choose').forEach(function (b) { b.setAttribute('aria-checked', String(b.getAttribute('data-body') === p.body)); });
    $$('#goalSeg .seg-btn').forEach(function (b) { b.setAttribute('aria-checked', String(b.getAttribute('data-goal') === p.goal)); });
  }

  function runPlan(showToast) {
    var s = readPlanInputs();
    var plan = calcPlan(s);
    state.plan = plan;
    state.week = buildWeek(plan.target);
    savePlanInputs();
    renderPlanSummary(plan);
    renderDay();
    renderWeek();
    updateLocks();
    if (showToast) toast('하루 ' + won(plan.target) + 'kcal · 식단을 만들었어요');
  }

  async function aiMealPlan() {
    if (!state.apiKey) {
      ask({
        title: 'Gemini 키가 필요해요',
        body: 'AI가 7일 식단을 새로 짜려면 API 키가 있어야 해요. 지금도 기본 식단표는 바로 사용할 수 있어요.',
        actions: [
          { label: '키 등록하러 가기', cls: 'btn', onClick: function () { closeAsk(); setView('scan'); var i = $('#apiKeyInput'); if (i) { i.scrollIntoView({ behavior: 'smooth', block: 'center' }); i.focus(); } } },
          { label: '닫기', cls: 'btn soft' }
        ]
      });
      return;
    }
    if (!state.plan) runPlan(false);
    var btn = $('#aiPlanBtn');
    var old = btn.textContent;
    btn.disabled = true; btn.textContent = 'AI가 짜는 중…';
    try {
      var plan = state.plan;
      var s = readPlanInputs();
      var prompt = [
        '너는 한국인을 위한 영양 식단 설계자다. 아래 사용자 정보와 하루 목표에 맞춰 7일 식단을 JSON으로 만들어라.',
        '- 하루 4끼(아침/점심/저녁/간식), 한국에서 실제로 먹는 집밥·편의식 위주.',
        '- 각 끼니에 음식명(name), kcal, 단백질 g(protein)을 적는다.',
        '- 하루 총 kcal는 목표의 ±5% 안. 7일간 같은 메뉴가 반복되지 않게.',
        '- shopping은 7일 식단에 필요한 재료를 카테고리(채소·과일/단백질/곡물·주식/유제품·간식/양념·기타)별로 나누고 수량을 적는다.',
        '- note는 한 줄 조언.',
        '', '사용자: ' + (s.gender === 'male' ? '남성' : '여성') + ', ' + s.age + '세, ' + s.height + 'cm, ' + s.weight + 'kg, 목표 ' + s.goalWeight + 'kg',
        '체형: ' + BODY[s.body].name + ', 목표: ' + GOAL[s.goal] + ', 활동량: ' + ACTIVITY[s.activity].name,
        'BMR ' + plan.bmr + 'kcal, TDEE ' + plan.tdee + 'kcal, 하루 목표 ' + plan.target + 'kcal, 단백질 목표 ' + plan.protein + 'g'
      ].join('\n');
      var schema = {
        type: 'object',
        properties: {
          days: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                day: { type: 'integer' },
                meals: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      slot: { type: 'string', enum: ['아침', '점심', '저녁', '간식'] },
                      name: { type: 'string' }, kcal: { type: 'integer' }, protein: { type: 'integer' }
                    }, required: ['slot', 'name', 'kcal', 'protein']
                  }
                },
                total_kcal: { type: 'integer' }
              }, required: ['day', 'meals']
            }
          },
          shopping: {
            type: 'array',
            items: {
              type: 'object',
              properties: { category: { type: 'string' }, name: { type: 'string' }, qty: { type: 'string' } },
              required: ['name', 'qty']
            }
          },
          note: { type: 'string' }
        },
        required: ['days']
      };
      var call = await callGemini(state.apiKey, { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.6, responseMimeType: 'application/json', responseSchema: schema } }, function (i, total) {
        btn.textContent = 'AI가 짜는 중 (' + (i + 1) + '/' + total + ')…';
      });
      var text = call.text;
      var json = JSON.parse(text);
      var out = (json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts || []).map(function (p) { return p.text || ''; }).join('');
      var data = JSON.parse(out);
      if (!data.days || data.days.length < 1) throw new Error('AI가 식단을 만들지 못했어요');
      var days = data.days.slice(0, 7).map(function (d, i) {
        var meals = (d.meals || []).map(function (m) {
          var slot = SLOTS.filter(function (s2) { return s2.label === m.slot; })[0] || SLOTS[0];
          return { slot: slot.label, emoji: slot.emoji, name: m.name, kcal: Math.round(m.kcal || 0), protein: Math.round(m.protein || 0), carb: 0, fat: 0, note: '' };
        });
        return { day: i + 1, meals: meals, total: meals.reduce(function (a, m) { return a + m.kcal; }, 0) };
      });
      state.week = {
        days: days,
        shopping: (data.shopping || []).map(function (s2) { return { name: s2.name, cat: s2.category || '기타', qty: s2.qty }; }),
        target: state.plan.target,
        avg: Math.round(days.reduce(function (a, d) { return a + d.total; }, 0) / days.length),
        ai: true, note: data.note || ''
      };
      renderDay(); renderWeek(); updateLocks();
      toast('AI가 7일 식단을 새로 짰어요');
    } catch (e) {
      toast(e.message || 'AI 식단 생성에 실패했어요', true);
    } finally {
      btn.disabled = false; btn.textContent = old;
    }
  }

  /* ── 화면 이동 ── */
  var VIEWS = ['scan', 'category', 'planner', 'history', 'result', 'settings'];
  function setView(name) {
    if (VIEWS.indexOf(name) === -1) name = 'scan';
    state.view = name;
    VIEWS.forEach(function (v) {
      var el = $('#view-' + v);
      if (el) el.hidden = v !== name;
    });
    $$('.tab').forEach(function (t) {
      t.classList.toggle('active', t.getAttribute('data-view') === name);
    });
    if (name === 'history') renderHistory();
    if (name === 'settings') { renderPassBox(); renderSettingsData(); renderProfiles(); }
    if (name === 'planner' && !state.week) runPlan(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* ── 이벤트 연결 ── */
  function bind() {
    $$('.tab').forEach(function (t) {
      t.addEventListener('click', function () { setView(t.getAttribute('data-view')); });
    });
    $('#topSettings').addEventListener('click', function () { setView('settings'); });
    $('#passPill').addEventListener('click', function () { openPaywall(isPremium() ? 'detail' : 'detail'); });
    $('#promoBuy').addEventListener('click', function () { openPaywall('detail'); });
    $('#gotoCategory').addEventListener('click', function () { setView('category'); });
    $('#gotoHistory').addEventListener('click', function () { setView('history'); });
    $('#emptyScan').addEventListener('click', function () { setView('scan'); });
    $('#backToScan').addEventListener('click', function () { setView('scan'); });
    $('#gotoKey').addEventListener('click', function () { setView('scan'); var i = $('#apiKeyInput'); if (i) { i.scrollIntoView({ behavior: 'smooth', block: 'center' }); i.focus(); } });

    $$('.rtab').forEach(function (b) {
      b.addEventListener('click', function () { setReportTab(b.getAttribute('data-rtab')); });
    });
    $$('.js-unlock').forEach(function (b) {
      b.addEventListener('click', function () { openPaywall(state.view === 'planner' ? 'week' : state.view === 'history' ? 'history' : 'detail'); });
    });
    $('#unlockBtn') && $('#unlockBtn').addEventListener('click', function () { openPaywall('detail'); });
    $('#historyUnlock') && $('#historyUnlock').addEventListener('click', function () { openPaywall('history'); });
    $('#settingsUnlock').addEventListener('click', function () { openPaywall('detail'); });

    $('#pickGallery').addEventListener('click', function (e) { e.stopPropagation(); $('#fileGallery').click(); });
    $('#pickCamera').addEventListener('click', function (e) { e.stopPropagation(); $('#fileCamera').click(); });
    $('#dropZone').addEventListener('click', function () { $('#fileGallery').click(); });
    $('#dropZone').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#fileGallery').click(); } });
    ['dragenter', 'dragover'].forEach(function (ev) {
      $('#dropZone').addEventListener(ev, function (e) { e.preventDefault(); $('#dropZone').classList.add('drag'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      $('#dropZone').addEventListener(ev, function (e) { e.preventDefault(); $('#dropZone').classList.remove('drag'); });
    });
    $('#dropZone').addEventListener('drop', function (e) {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]);
    });
    $('#fileGallery').addEventListener('change', function (e) { setFile(e.target.files[0]); });
    $('#fileCamera').addEventListener('change', function (e) { setFile(e.target.files[0]); });
    $('#clearPhoto').addEventListener('click', clearFile);
    $('#analyzeBtn').addEventListener('click', analyzeUpload);

    /* 키 설정 */
    $('#eyeKey').addEventListener('click', function () {
      var i = $('#apiKeyInput');
      i.type = i.type === 'password' ? 'text' : 'password';
    });
    $('#saveKey').addEventListener('click', function () {
      var v = $('#apiKeyInput').value.trim();
      var st = $('#keyState');
      st.classList.remove('ok', 'err');
      if (!v) { st.textContent = '키를 입력해 주세요.'; st.classList.add('err'); return; }
      if (!/^AIza[0-9A-Za-z_\-]{20,}$/.test(v)) { st.textContent = 'Gemini API 키 형식이 아니에요. (AIza로 시작)'; st.classList.add('err'); return; }
      state.apiKey = v; set(KEYS.key, v);
      st.textContent = '저장됐어요. 이제 사진을 실제로 분석할 수 있어요.';
      st.classList.add('ok');
      $('#delKey').classList.remove('hidden');
      renderSettingsData();
      toast('API 키를 저장했어요');
    });
    $('#delKey').addEventListener('click', function () {
      state.apiKey = ''; del(KEYS.key);
      $('#apiKeyInput').value = '';
      $('#keyState').textContent = '키를 삭제했어요. 샘플 모드로 동작합니다.';
      $('#keyState').classList.remove('ok');
      $('#delKey').classList.add('hidden');
      renderSettingsData();
      toast('API 키를 삭제했어요');
    });
    $('#clearKey').addEventListener('click', function () {
      state.apiKey = ''; del(KEYS.key);
      $('#apiKeyInput').value = '';
      $('#delKey').classList.add('hidden');
      $('#keyState').textContent = '아직 키가 없어요. 샘플 모드로 동작합니다.';
      renderSettingsData(); toast('API 키를 삭제했어요');
    });
    $('#testKey').addEventListener('click', async function () {
      var v = $('#apiKeyInput').value.trim() || state.apiKey;
      var st = $('#keyState');
      st.classList.remove('ok', 'err');
      if (!v) { st.textContent = '먼저 키를 입력해 주세요.'; st.classList.add('err'); return; }
      st.textContent = '연결을 확인하는 중…';
      try {
        await discoverModels(v, true);
        var models = await modelCandidates(v);
        var model = models[0];
        var res = await fetchTimeout(GEMINI_BASE + '/models/' + encodeURIComponent(model) + '?key=' + encodeURIComponent(v), { method: 'GET' }, TIMEOUTS.request);
        if (res.ok) { st.textContent = '연결 성공! ' + model + ' 사용 가능 (사진 분석 준비 완료)'; st.classList.add('ok'); }
        else { var tx = await res.text(); st.textContent = apiError(res, tx); st.classList.add('err'); }
      } catch (e) {
        st.textContent = '네트워크에 연결할 수 없어요.'; st.classList.add('err');
      }
    });

    /* 결제 */
    $$('#payModal [data-close]').forEach(function (el) { el.addEventListener('click', closePaywall); });
    $$('#askModal [data-close]').forEach(function (el) { el.addEventListener('click', closeAsk); });
    $('#redeemBtn').addEventListener('click', redeem);
    $('#voucherInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') redeem(); });
    $('#copyAcct').addEventListener('click', function () {
      var text = BANK.bank + ' ' + BANK.account + ' ' + BANK.holder;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(BANK.account).then(function () { toast('계좌번호를 복사했어요'); }, function () { toast(BANK.account); });
      } else { toast(BANK.account); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!$('#payModal').hidden) closePaywall();
        if (!$('#askModal').hidden) closeAsk();
      }
    });

    /* 식단 */
    $$('#genderSeg .seg-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        $$('#genderSeg .seg-btn').forEach(function (x) { x.setAttribute('aria-checked', 'false'); });
        b.setAttribute('aria-checked', 'true');
      });
    });
    $$('#bodySeg .choose').forEach(function (b) {
      b.addEventListener('click', function () {
        $$('#bodySeg .choose').forEach(function (x) { x.setAttribute('aria-checked', 'false'); });
        b.setAttribute('aria-checked', 'true');
      });
    });
    $$('#goalSeg .seg-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        $$('#goalSeg .seg-btn').forEach(function (x) { x.setAttribute('aria-checked', 'false'); });
        b.setAttribute('aria-checked', 'true');
      });
    });
    $('#calcPlan').addEventListener('click', function () { runPlan(true); });
    $('#aiPlanBtn').addEventListener('click', aiMealPlan);

    /* 보관함/데이터 */
    $('#clearHistory').addEventListener('click', askClearHistory);
    $('#clearHistory2').addEventListener('click', askClearHistory);
    $('#clearPlan').addEventListener('click', function () {
      del(KEYS.planSettings); del(KEYS.week);
      state.week = null; state.plan = null;
      $('#planSummary').innerHTML = '<div class="summary-empty">몸 정보를 입력하고 <b>계산하기</b>를 누르면 목표 칼로리와 영양 비율이 나와요.</div>';
      $('#planDay').innerHTML = ''; $('#weekTable').innerHTML = '<div class="summary-empty">식단을 계산하면 7일 표가 만들어져요.</div>';
      toast('식단 입력을 초기화했어요');
      renderSettingsData();
    });

    /* 쿠팡 토글 */
    var toggle = $('#coupangToggle');
    toggle.checked = state.coupang;
    toggle.addEventListener('change', function () {
      state.coupang = toggle.checked;
      set(KEYS.coupang, state.coupang);
      updateLocks();
      if (state.result) { renderAlternatives(state.result); }
      renderWeek();
      toast(state.coupang ? '쿠팡 최저가 버튼을 켰어요' : '쿠팡 버튼을 껐어요');
    });
  }

  function askClearHistory() {
    if (!state.history.length) { toast('삭제할 기록이 없어요'); return; }
    ask({
      title: '스캔 기록을 모두 삭제할까요?',
      body: state.history.length + '건의 기록이 이 기기에서 지워져요. 되돌릴 수 없어요.',
      actions: [
        { label: '모두 삭제', cls: 'btn', onClick: function () {
          state.history = []; del(KEYS.history); renderHistory(); closeAsk(); toast('스캔 기록을 삭제했어요');
        } },
        { label: '취소', cls: 'btn soft', onClick: closeAsk }
      ]
    });
  }

  /* ── 초기화 ── */
  function init() {
    state.pass = loadPass();
    state.history = get(KEYS.history, []) || [];
    state.apiKey = get(KEYS.key, '') || '';
    state.coupang = get(KEYS.coupang, true) !== false;
    if (state.apiKey) { $('#apiKeyInput').value = state.apiKey; $('#delKey').classList.remove('hidden'); }
    quotaState();
    renderProfiles();
    renderSamples();
    renderCategory();
    renderHistory();
    renderPassBox();
    renderSettingsData();
    restorePlanInputs();
    runPlan(false);
    updateLocks();
    bind();
    syncPassUI();

    $('#engineNote').textContent = state.apiKey
      ? 'Gemini ' + activeModel() + ' 연결됨 · 사진을 실제로 분석해요.'
      : 'Gemini API 키가 없어도 아래 샘플 4종으로 바로 체험할 수 있어요.';

    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
    var hash = (location.hash || '').replace('#', '');
    setView(hash === 'planner' ? 'planner' : 'scan');
  }

  /* 테스트/디버그용 */
  window.__fs = {
    state: state, engine: ENG, setView: setView, startSample: startSample,
    openPaywall: openPaywall, parseVoucher: parseVoucher, activatePass: activatePass,
    runPlan: runPlan, getWeek: function () { return state.week; },
    modelCandidates: modelCandidates, activeModel: activeModel,
    shrinkImage: shrinkImage, shrink: { max: SHRINK_MAX, quality: SHRINK_QUALITY },
    timeouts: TIMEOUTS, maxTry: MODEL_MAX_TRY,
    config: { ENABLE_COUPANG_PARTNERS: ENABLE_COUPANG_PARTNERS, PARTNER_LINKS: PARTNER_LINKS },
    version: APP.version
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
