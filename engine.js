/* ============================================================
   푸드스캔 AI — 분석 엔진
   - 가족 프로필별 기준치·가중치
   - 실전 샘플 3종(컵라면·주스·도시락) 데이터
   - 점수·등급·위험 성분·대체 식품 계산
   - Gemini Vision 응답을 같은 형태로 정규화
   ============================================================ */
(function (global) {
  'use strict';

  /* ───────── 가족 프로필 ─────────
     limits: 하루 기준 (당류 g / 나트륨 mg / 포화지방 g / 첨가물 허용 개수) */
  var PROFILES = {
    adult: {
      id: 'adult', name: '일반 성인', emoji: '🧑', short: '성인',
      desc: '균형 잡힌 성인 기준',
      limits: { sugar: 50, sodium: 2000, satFat: 15, additives: 2 },
      sugarNote: 'WHO 하루 유리당 50g', sodiumNote: '한국 1일 목표 2,000mg'
    },
    child: {
      id: 'child', name: '아이·어린이', emoji: '🧒', short: '어린이',
      desc: '당·나트륨·첨가물에 민감',
      limits: { sugar: 35, sodium: 1500, satFat: 12, additives: 1 },
      sugarNote: '어린이 권장 35g', sodiumNote: '어린이 목표 1,500mg'
    },
    sugar: {
      id: 'sugar', name: '혈당 관리', emoji: '🩸', short: '혈당',
      desc: '당류·액상과당·정제 탄수화물 집중',
      limits: { sugar: 25, sodium: 2000, satFat: 15, additives: 2 },
      sugarNote: '혈당 관리 기준 25g', sodiumNote: '한국 1일 목표 2,000mg'
    },
    sodium: {
      id: 'sodium', name: '혈압 관리', emoji: '🫀', short: '혈압',
      desc: '나트륨·소금·가공육 집중',
      limits: { sugar: 50, sodium: 1300, satFat: 15, additives: 2 },
      sugarNote: 'WHO 하루 유리당 50g', sodiumNote: '혈압 관리 기준 1,300mg'
    }
  };
  var PROFILE_ORDER = ['adult', 'child', 'sugar', 'sodium'];

  /* ───────── 제품 카테고리 ───────── */
  var CATEGORIES = [
    { id: 'noodle', name: '면·간편식', emoji: '🍜', tone: 'coral', guide: '나트륨과 포화지방이 겹치기 쉬운 카테고리예요. 국물·소스의 양을 먼저 보세요.' },
    { id: 'drink', name: '음료·유제품', emoji: '🧃', tone: 'sky', guide: '마시는 당은 포만감 없이 흡수돼요. 1병 용량과 당류를 함께 보세요.' },
    { id: 'snack', name: '간식·과자', emoji: '🍫', tone: 'amber', guide: '당류·포화지방·첨가물이 함께 늘어요. 한 봉지 기준으로 확인하세요.' },
    { id: 'meal', name: '도시락·외식', emoji: '🍱', tone: 'emerald', guide: '한 끼 구성이라 나트륨과 열량이 큽니다. 소스·국물부터 줄이세요.' }
  ];

  /* ───────── 실전 샘플 4종 ───────── */
  var SAMPLES = [
    {
      id: 'ramen',
      name: '매운맛 컵라면',
      category: '면·간편식',
      catId: 'noodle',
      emoji: '🍜',
      tone: 'coral',
      serving: '1개 (120g)',
      nutrition: { kcal: 505, sodium: 1790, sugar: 8, carb: 79, protein: 10, fat: 17, satFat: 8, transFat: 0 },
      additiveCount: 7,
      processedLevel: 3,
      ingredients: '밀가루(미국산), 팜유(말레이시아산), 전분, 정제소금, 마늘시즈닝, 합성향료, L-글루타민산나트륨, 이산화규소, 건조야채(표고버섯), 비타민B2',
      actions: {
        adult: '국물은 절반만 남기고, 같은 날 다른 짠 음식은 피하세요.',
        child: '아이에겐 국물을 거의 빼고 반 개만 덜어 주세요.',
        sugar: '면은 절반으로 줄이고 채소·달걀을 곁들여 흡수를 늦춰 주세요.',
        sodium: '국물은 남기고 건더기 위주로, 다음 끼니는 저염으로 드세요.'
      },
      alerts: [
        {
          name: '나트륨 1,790mg', level: '높음', metric: 'sodium', affects: ['adult', 'child', 'sodium'],
          why: '하루 목표의 90%에 달해요. 국물까지 마시면 한 끼로 하루치에 가까워집니다.'
        },
        {
          name: '포화지방 8g (팜유)', level: '주의', metric: 'satFat', affects: ['adult', 'child', 'sugar'],
          why: '팜유로 튀긴 유탕면이라 포화지방이 하루 권장의 절반 이상이에요. LDL 콜레스테롤을 올릴 수 있습니다.'
        },
        {
          name: '향미증진제·합성향료', level: '주의', metric: 'additive', affects: ['child'],
          why: 'L-글루타민산나트륨과 합성향료는 어린이 미각이 짠맛·감칠맛에 길들기 쉬워요.'
        },
        {
          name: '정제 밀가루·전분 중심', level: '주의', metric: 'carb', affects: ['sugar'],
          why: '정제 탄수화물 위주라 혈당이 빠르게 오르고 식이섬유는 1g 미만이에요.'
        },
        {
          name: '유탕면의 트랜스지방 위험', level: '낮음', metric: 'transFat', affects: ['adult', 'child', 'sugar', 'sodium'],
          why: '표시량은 0g이지만 유탕 공정상 미량이 생길 수 있어요. 매일 먹는 습관은 피하세요.'
        }
      ],
      positives: ['열량 505kcal로 한 끼 식사량은 충족', '단백질 10g 포함', '비타민B2 강화'],
      alternatives: [
        { emoji: '🍚', name: '햇반 현미귀리곤약밥 + 채소 반찬', why: '현미·귀리·곤약밥으로 흰쌀밥을 대체하면 식이섬유와 포만감을 챙기면서 나트륨은 낮출 수 있어요.' },
        { emoji: '🍗', name: '하림 맛닭가슴살 + 미역국', why: '100g 소포장 닭가슴살로 단백질을 채우세요. 국물은 절반만 드세요.' },
        { emoji: '🍲', name: '삼호 곤약면 저염 라면', why: '밀가루 면 대신 곤약면으로 칼로리와 탄수화물 부담을 줄인 선택이에요.' }
      ]
    },
    {
      id: 'juice',
      name: '시판 오렌지 주스',
      category: '음료·유제품',
      catId: 'drink',
      emoji: '🧃',
      tone: 'sky',
      serving: '1병 (500mL)',
      nutrition: { kcal: 215, sodium: 15, sugar: 46, carb: 52, protein: 1, fat: 0, satFat: 0, transFat: 0 },
      additiveCount: 4,
      processedLevel: 2,
      ingredients: '정제수, 설탕, 오렌지농축액(이스라엘산 25%), 구연산, 합성착향료, 비타민C, 황색4호',
      actions: {
        adult: '한 번에 한 잔(200mL)만, 물을 곁들여 드세요.',
        child: '500mL 한 병은 아이에게 너무 많아요. 반 잔 이하로 나눠 주세요.',
        sugar: '공복에는 피하고 식후 소량만. 단백질과 함께 마시면 완만해요.',
        sodium: '당은 나트륨과 별개지만, 짠 안주와 함께 마시면 총섭취량이 늘어요.'
      },
      alerts: [
        {
          name: '당류 46g (각설탕 11.5개)', level: '매우 높음', metric: 'sugar', affects: ['adult', 'child', 'sugar', 'sodium'],
          why: '하루 권장 50g의 92%. 마시는 당은 포만감이 없어 과잉 섭취로 이어지기 쉬워요.'
        },
        {
          name: '액상형 당 · 혈당 급상승', level: '높음', metric: 'sugar', affects: ['sugar', 'child'],
          why: '식이섬유 없이 흡수돼 공복에 마시면 혈당이 빠르게 오릅니다.'
        },
        {
          name: '합성착향료 · 색소(황색4호)', level: '주의', metric: 'additive', affects: ['child'],
          why: '어린이에게 주의가 권장되는 색소예요. 두드러기·과잉행동과의 연관성이 논의됩니다.'
        },
        {
          name: '구연산 · 산도 조절제', level: '주의', metric: 'additive', affects: ['child', 'adult'],
          why: '산성 음료는 치아 법랑질을 무르게 해요. 빨대로 마시고 물로 입가심하세요.'
        },
        {
          name: '100% 착즙이어도 식이섬유 없음', level: '낮음', metric: 'carb', affects: ['sugar', 'adult'],
          why: '과일의 섬유질은 착즙 과정에서 빠져요. 생과일과 같은 효과를 기대하긴 어렵습니다.'
        }
      ],
      positives: ['비타민C 1병으로 하루 권장량 충족', '지방 0g', '카페인 없음'],
      alternatives: [
        { emoji: '🍋', name: '생오렌지 + 유기농 레몬주스 물', why: '레몬즙을 물에 타 마시면 당류 0g으로 단맛 없이 상큼하게 대체할 수 있어요.' },
        { emoji: '🥛', name: '아몬드브리즈 언스위트', why: '무가당 두유 음료라 당류 부담 없이 마실 수 있어요.' },
        { emoji: '🍵', name: '보리차 · 루이보스 (무가당)', why: '당류 0g. 물이 심심할 때 향으로 대신하세요.' }
      ]
    },
    {
      id: 'dosirak',
      name: '편의점 도시락',
      category: '도시락·외식',
      catId: 'meal',
      emoji: '🍱',
      tone: 'emerald',
      serving: '1개 (420g)',
      nutrition: { kcal: 720, sodium: 1420, sugar: 12, carb: 96, protein: 22, fat: 24, satFat: 8, transFat: 0.3 },
      additiveCount: 6,
      processedLevel: 3,
      ingredients: '쌀, 김치, 소시지(돼지고기, 아질산나트륨), 계란말이, 액상과당, 간장, L-글루타민산나트륨, 산화방지제(BHA), 합성착향료',
      actions: {
        adult: '소시지는 남기고 김치는 소량만. 다음 끼니는 채소 위주로 드세요.',
        child: '소시지·소스는 빼고 밥과 계란 위주로 덜어 주세요.',
        sugar: '액상과당 소스는 덜어내고 천천히, 채소 반찬과 함께 드세요.',
        sodium: '국물·소스는 빼고, 다음 끼니에 칼륨(채소·바나나)을 채우세요.'
      },
      alerts: [
        {
          name: '나트륨 1,420mg', level: '높음', metric: 'sodium', affects: ['adult', 'child', 'sodium'],
          why: '하루 목표의 71%. 소시지·간장·김치가 겹쳐 짠맛이 쌓였어요.'
        },
        {
          name: '아질산나트륨 (가공육)', level: '높음', metric: 'additive', affects: ['child', 'sodium'],
          why: '가공육은 WHO가 1군 발암물질로 분류한 식품군이에요. 어린이와 혈압 관리 중엔 특히 줄이세요.'
        },
        {
          name: '액상과당 (소스·조림)', level: '주의', metric: 'sugar', affects: ['sugar', 'child'],
          why: '액상과당은 간에서 지방 합성으로 가는 비율이 높아요. 단맛은 강한데 포만감은 적습니다.'
        },
        {
          name: '산화방지제 BHA · 합성향료', level: '주의', metric: 'additive', affects: ['child'],
          why: 'BHA는 어린이 민감 첨가물로 표시 확인이 권장돼요.'
        },
        {
          name: '포화지방 8g · 튀김 반찬', level: '주의', metric: 'satFat', affects: ['adult', 'child', 'sugar'],
          why: '튀김·소시지에서 온 지방이 하루 권장의 절반을 차지해요.'
        }
      ],
      positives: ['단백질 22g', '밥·반찬 구성으로 한 끼 균형은 갖춤', '열량 720kcal로 활동량 많은 날에 적합'],
      alternatives: [
        { emoji: '🍗', name: '하림 맛닭가슴살 도시락', why: '고단백 소포장 닭가슴살로 소시지·튀김을 대체하면 나트륨과 포화지방을 줄일 수 있어요.' },
        { emoji: '🥗', name: '샐러드 + 비비드키친 저당 드레싱', why: '저당 드레싱으로 소스의 당·나트륨을 줄인 샐러드 한 끼.' },
        { emoji: '🍙', name: '햇반 현미귀리곤약밥 + 두유', why: '곤약밥과 무가당 두유로 탄수화물과 단백질을 맞춘 가벼운 한 끼.' }
      ]
    },
    {
      id: 'chocobar',
      name: '초코 시리얼바',
      category: '간식·과자',
      catId: 'snack',
      emoji: '🍫',
      tone: 'amber',
      serving: '1개 (40g)',
      nutrition: { kcal: 210, sodium: 95, sugar: 22, carb: 26, protein: 3, fat: 11, satFat: 6, transFat: 0.4 },
      additiveCount: 6,
      processedLevel: 3,
      ingredients: '설탕, 물엿, 밀가루, 팜유, 코코아분말, 분유, 합성착향료, 유화제(대두레시틴), 산화방지제(토코페롤), 정제소금',
      actions: {
        adult: '한 봉지가 아니라 한 개만. 커피·차와 함께 천천히 드세요.',
        child: '아이 간식은 하루 한 개까지. 단 음료와 같이 주지 마세요.',
        sugar: '식후 디저트로 소량만. 공복 간식으로는 피하세요.',
        sodium: '나트륨은 낮지만 당·지방이 높아요. 견과류로 바꿔 보세요.'
      },
      alerts: [
        {
          name: '당류 22g (각설탕 5.5개)', level: '높음', metric: 'sugar', affects: ['adult', 'child', 'sugar', 'sodium'],
          why: '40g 한 개에 하루 권장의 44%. 간식 한 번으로 당 섭취가 크게 늘어요.'
        },
        {
          name: '물엿·액상당 (설탕 다음 원료)', level: '높음', metric: 'sugar', affects: ['child', 'sugar'],
          why: '원재료 2번째가 물엿이에요. 단맛이 강하고 혈당을 빠르게 올립니다.'
        },
        {
          name: '포화지방 6g (팜유)', level: '주의', metric: 'satFat', affects: ['adult', 'child', 'sugar'],
          why: '팜유·분유에서 온 포화지방이 하루 권장의 40%예요.'
        },
        {
          name: '합성착향료·유화제', level: '주의', metric: 'additive', affects: ['child'],
          why: '초콜릿 향을 내는 합성향료와 유화제가 들어 있어요. 어린이 간식은 원재료가 짧은 쪽이 좋아요.'
        },
        {
          name: '정제 밀가루·설탕 중심', level: '주의', metric: 'carb', affects: ['sugar'],
          why: '단백질 3g·식이섬유 1g 미만으로, 혈당을 오래 붙잡아 줄 성분이 거의 없어요.'
        }
      ],
      positives: ['한 개 210kcal로 소량 포장', '코코아분말 함유', '트랜스지방 0.4g 이하'],
      alternatives: [
        { emoji: '🥣', name: '롤드 오트 오트밀 죽', why: '오트밀로 식이섬유를 채우고 단맛은 알룰로스로 줄여 보세요.' },
        { emoji: '🍫', name: '카카오 70% 다크초콜릿 2조각', why: '당류를 줄인 다크초콜릿으로 소량만 드세요.' },
        { emoji: '🍎', name: '사과 1/2개 + 무가당 땅콩버터', why: '식이섬유 2.5g·당류 8g. 포만감이 오래가요.' }
      ]
    }
  ];

  /* ───────── 등급 ───────── */
  var GRADES = [
    { min: 85, grade: 'A', label: '아주 좋아요', tone: 'great' },
    { min: 70, grade: 'B', label: '괜찮아요', tone: 'good' },
    { min: 55, grade: 'C', label: '조금 주의', tone: 'soso' },
    { min: 40, grade: 'D', label: '자주 먹진 마세요', tone: 'warn' },
    { min: 25, grade: 'E', label: '많이 부담돼요', tone: 'bad' },
    { min: 0, grade: 'F', label: '피하는 게 좋아요', tone: 'worst' }
  ];
  function gradeOf(score) {
    for (var i = 0; i < GRADES.length; i++) if (score >= GRADES[i].min) return GRADES[i];
    return GRADES[GRADES.length - 1];
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function num(v, d) {
    var n = Number(v);
    return isFinite(n) ? n : (d || 0);
  }

  /* ───────── 점수 계산 ─────────
     100점에서 감점. 프로필 기준치에 비례해 계산하므로 같은 제품도
     아이·혈당·혈압 프로필에서는 점수가 더 낮게 나옵니다. */
  function scoreOf(n, profileId) {
    var p = PROFILES[profileId] || PROFILES.adult;
    var L = p.limits;
    var sodiumRatio = num(n.sodium) / L.sodium;
    var sugarRatio = num(n.sugar) / L.sugar;
    var satRatio = num(n.satFat) / L.satFat;
    var kcal = Math.max(num(n.kcal, 1), 1);
    var sugarShare = (num(n.sugar) * 4) / kcal;
    var additives = num(n.additiveCount);

    var penalty = 0;
    penalty += Math.max(0, sodiumRatio - 0.33) * 45;
    penalty += Math.max(0, sugarRatio - 0.33) * 55;
    penalty += Math.max(0, satRatio - 0.35) * 25;
    penalty += Math.max(0, sugarShare - 0.25) * 18;
    penalty += Math.min(20, Math.max(0, additives - L.additives) * 3);
    penalty += (clamp(num(n.processedLevel, 1), 1, 3) - 1) * 5;
    if (num(n.transFat) > 0.2) penalty += 4;

    return Math.round(clamp(100 - penalty, 5, 98));
  }

  /* ───────── 위험 성분 (프로필 필터) ───────── */
  function alertsFor(alerts, profileId) {
    return (alerts || []).filter(function (a) {
      return !a.affects || a.affects.indexOf(profileId) !== -1 || a.affects.indexOf('all') !== -1;
    });
  }
  var LEVEL_ORDER = { '매우 높음': 0, '높음': 1, '주의': 2, '낮음': 3 };
  function sortAlerts(list) {
    return list.slice().sort(function (a, b) {
      return (LEVEL_ORDER[a.level] == null ? 9 : LEVEL_ORDER[a.level]) - (LEVEL_ORDER[b.level] == null ? 9 : LEVEL_ORDER[b.level]);
    });
  }

  /* 기준치 대비 % (막대·배지용) */
  function ratiosOf(n, profileId) {
    var L = (PROFILES[profileId] || PROFILES.adult).limits;
    return {
      kcal: Math.round(num(n.kcal) / 2000 * 100),
      sodium: Math.round(num(n.sodium) / L.sodium * 100),
      sugar: Math.round(num(n.sugar) / L.sugar * 100),
      satFat: Math.round(num(n.satFat) / L.satFat * 100)
    };
  }

  /* ───────── 결과 조립 ───────── */
  function buildResult(raw, profileId, source) {
    var profile = PROFILES[profileId] || PROFILES.adult;
    var nutrition = {
      kcal: Math.round(num(raw.kcal)),
      sodium: Math.round(num(raw.sodium)),
      sugar: Math.round(num(raw.sugar) * 10) / 10,
      carb: Math.round(num(raw.carb) * 10) / 10,
      protein: Math.round(num(raw.protein) * 10) / 10,
      fat: Math.round(num(raw.fat) * 10) / 10,
      satFat: Math.round(num(raw.satFat) * 10) / 10,
      transFat: Math.round(num(raw.transFat) * 10) / 10
    };
    var meta = {
      additiveCount: Math.round(num(raw.additiveCount)),
      processedLevel: clamp(Math.round(num(raw.processedLevel, 2)), 1, 3)
    };
    var score = scoreOf({ kcal: nutrition.kcal, sodium: nutrition.sodium, sugar: nutrition.sugar, satFat: nutrition.satFat, transFat: nutrition.transFat, additiveCount: meta.additiveCount, processedLevel: meta.processedLevel }, profileId);
    var grade = gradeOf(score);
    var sorted = sortAlerts(alertsFor(raw.alerts, profileId));
    var top = sorted[0];
    var summary = raw.summary || (top
      ? ('한 끼 기준 가장 눈에 띄는 건 ' + top.name + '예요. ' + ((raw.actions && raw.actions[profileId]) || '양을 줄이고 다음 끼니를 가볍게 드세요.'))
      : '큰 부담 없이 무난한 구성이에요. 그래도 양과 횟수를 지켜 주세요.');

    return {
      id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      createdAt: new Date().toISOString(),
      profileId: profileId,
      profileName: profile.name,
      source: source || 'demo',
      simulated: !!raw.simulated,
      product: {
        name: raw.name || '이름 없는 식품',
        category: raw.category || '식품',
        emoji: raw.emoji || '🥗',
        tone: raw.tone || 'teal',
        serving: raw.serving || '1회 제공량',
        ingredients: raw.ingredients || '',
        confidence: raw.confidence || null
      },
      nutrition: nutrition,
      additiveCount: meta.additiveCount,
      processedLevel: meta.processedLevel,
      score: score,
      grade: grade,
      summary: summary,
      topRisks: sorted.slice(0, 3),
      alerts: sorted,
      positives: raw.positives || [],
      alternatives: raw.alternatives || []
    };
  }

  function analyzeSample(sampleId, profileId) {
    var s = null;
    for (var i = 0; i < SAMPLES.length; i++) if (SAMPLES[i].id === sampleId) s = SAMPLES[i];
    if (!s) throw new Error('샘플을 찾을 수 없습니다: ' + sampleId);
    var raw = {
      name: s.name, category: s.category, emoji: s.emoji, tone: s.tone, serving: s.serving,
      ingredients: s.ingredients,
      alerts: s.alerts, positives: s.positives, alternatives: s.alternatives,
      actions: s.actions, confidence: 'sample'
    };
    var n = s.nutrition;
    raw.kcal = n.kcal; raw.sodium = n.sodium; raw.sugar = n.sugar; raw.carb = n.carb;
    raw.protein = n.protein; raw.fat = n.fat; raw.satFat = n.satFat; raw.transFat = n.transFat;
    raw.additiveCount = s.additiveCount; raw.processedLevel = s.processedLevel;
    return buildResult(raw, profileId, 'sample');
  }

  /* 데모 시뮬레이션: 사진을 실제로 읽지 않았음을 simulated 로 표시 */
  function analyzeSimulation(sampleId, profileId) {
    var r = analyzeSample(sampleId, profileId);
    r.source = 'demo';
    r.simulated = true;
    return r;
  }

  /* Gemini 응답 정규화 — 값이 "1,790mg" 같은 문자열이어도 숫자만 뽑는다 */
  function pickNumber(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v == null) return 0;
    var m = String(v).replace(/,/g, '').match(/-?\d+(\.\d+)?/);
    return m ? Number(m[0]) : 0;
  }
  function normalizeGemini(data, profileId) {
    var n = data.nutrition || {};
    var alerts = (data.risk_items || data.alerts || []).map(function (a) {
      var affects = Array.isArray(a.affects) && a.affects.length ? a.affects : PROFILE_ORDER.slice();
      return {
        name: String(a.name || '주의 성분'),
        level: ['매우 높음', '높음', '주의', '낮음'].indexOf(a.level) >= 0 ? a.level : '주의',
        why: String(a.why || a.note || ''),
        affects: affects
      };
    });
    var alternatives = (data.alternatives || []).slice(0, 3).map(function (a) {
      return { emoji: a.emoji || '🥗', name: String(a.name || '대체 식품'), why: String(a.why || '') };
    });
    var raw = {
      name: data.product_name || data.name || '스캔한 식품',
      category: data.category || '식품',
      emoji: '📷',
      tone: 'emerald',
      serving: data.serving || '1회 제공량',
      ingredients: data.ingredients || '',
      kcal: pickNumber(n.kcal), sodium: pickNumber(n.sodium), sugar: pickNumber(n.sugar),
      carb: pickNumber(n.carb), protein: pickNumber(n.protein), fat: pickNumber(n.fat),
      satFat: pickNumber(n.sat_fat), transFat: pickNumber(n.trans_fat),
      additiveCount: pickNumber(data.additive_count),
      processedLevel: pickNumber(data.processed_level) || 2,
      alerts: alerts,
      positives: (data.positives || []).map(String).slice(0, 4),
      alternatives: alternatives,
      summary: data.summary ? String(data.summary) : '',
      confidence: data.confidence || 'ai'
    };
    var r = buildResult(raw, profileId, 'gemini');
    r.note = data.note ? String(data.note) : '';
    return r;
  }

  global.FSEngine = {
    PROFILES: PROFILES, PROFILE_ORDER: PROFILE_ORDER, SAMPLES: SAMPLES, GRADES: GRADES,
    CATEGORIES: CATEGORIES,
    gradeOf: gradeOf, scoreOf: scoreOf, ratiosOf: ratiosOf,
    alertsFor: alertsFor, analyzeSample: analyzeSample, analyzeSimulation: analyzeSimulation,
    normalizeGemini: normalizeGemini
  };
})(typeof window !== 'undefined' ? window : globalThis);
