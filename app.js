/* WaxP · 왁싱 플래너 (데이터는 이 브라우저 localStorage에만 저장) */
(() => {
'use strict';

const KEY = 'waxp-v1';
const DEFAULT_URL = ''; // 공개 저장소라 왁싱샵 링크는 앱에서 직접 입력
const WD = ['일','월','화','수','목','금','토'];

const P1 = '1번 미백 세럼 (더마팩토리 나이아신 트라넥삼산 13%)';
const P3 = '3번 장벽 크림 (더마팩토리 피부 장벽 크림)';
const MASK = '바자즐링 화이트 브라질리언 마스크';
const AREA1 = '겨드랑이, 사타구니 접힌 선, 비키니 라인 바깥, 치골 윗부분';
const AREA_SCRUB = '치골, 사타구니 접힌 선, 비키니 라인, 엉덩이 바깥, 배';

/* ---------- 날짜 도우미 ---------- */
const pad = n => String(n).padStart(2, '0');
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return keyOf(d); };
const diff = (a, b) => { const A = parse(a), B = parse(b);
  return Math.round((Date.UTC(B.getFullYear(), B.getMonth(), B.getDate()) - Date.UTC(A.getFullYear(), A.getMonth(), A.getDate())) / 864e5); };
const wd = k => parse(k).getDay();
const fmt = k => { const d = parse(k); return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`; };
const fmtLong = k => { const d = parse(k); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`; };
const todayKey = () => keyOf(new Date());
const dLabel = n => n === 0 ? 'D0' : (n > 0 ? `D+${n}` : `D${n}`);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- 상태 ---------- */
const fresh = () => ({
  v: 1,
  waxes: {},            // { 'YYYY-MM-DD': { time: 'HH:MM' } }
  drinks: {},           // { 'YYYY-MM-DD': true }
  maskUsed: {},         // { 'YYYY-MM-DD': true }
  done: {},             // { 'YYYY-MM-DD': ['m0','e1', ...] }
  slots: {},            // { 'YYYY-MM-DD': { s: {'10:00':'free'|'full'}, checkedAt: iso, note: '', pick: 'HH:MM' } }
  cands: [],            // 직접 추가한 후보 날짜
  skin: {},             // { 'YYYY-MM-DD': ['red','bump', ...] }
  settings: { interval: 28, product2: 'scrub', scrubDays: [1, 4], maskLeft: 2,
              naverUrl: DEFAULT_URL, slotMin: 60,
              hours: defaultHours(), closedDates: [],
              theme: 'auto', notify: { on: true, morning: '08:00', evening: '22:00' } }
});
function defaultHours(open = '10:00', close = '23:00') { return Array.from({ length: 7 }, () => ({ off: false, open, close })); }
let S;
function load() {
  try { S = Object.assign(fresh(), JSON.parse(localStorage.getItem(KEY) || 'null') || {}); }
  catch { S = fresh(); }
  const raw = S.settings || {};
  S.settings = Object.assign(fresh().settings, raw);
  if (!Array.isArray(raw.hours) || raw.hours.length !== 7) S.settings.hours = defaultHours(raw.open || '10:00', raw.close || '23:00');
  S.settings.notify = Object.assign({ on: true, morning: '08:00', evening: '22:00' }, S.settings.notify || {});
  if (!Array.isArray(S.settings.closedDates)) S.settings.closedDates = [];
  if (!S.skin || typeof S.skin !== 'object') S.skin = {};
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { alert('저장에 실패했어요: ' + e.message); }
  queueNotify();
}

/* ---------- 되돌리기 ---------- */
let undoSnap = null, toastTimer = null;
function remember(label) {
  undoSnap = JSON.stringify(S);
  const t = document.getElementById('toast');
  document.getElementById('toastMsg').textContent = label;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; undoSnap = null; }, 6000);
}
function undo() {
  if (!undoSnap) return;
  S = JSON.parse(undoSnap); undoSnap = null;
  document.getElementById('toast').hidden = true;
  save(); renderAll();
}

/* ---------- 계산 ---------- */
const waxList = () => Object.keys(S.waxes).sort();
const isDrink = k => !!S.drinks[k];
const isClosed = k => { const h = S.settings.hours[wd(k)]; return (h && h.off) || S.settings.closedDates.includes(k); };

// 추천 왁싱일: 마지막 왁싱 + 간격. 술자리 전날·당일·이후 2일이 겹치면 가장 가까운 날로 이동 (21~35일 범위)
function recommend(prev) {
  const iv = Number(S.settings.interval) || 28;
  const base = addDays(prev, iv);
  const lo = Math.min(21, iv), hi = Math.max(35, iv);
  const gaps = [];
  for (let g = lo; g <= hi; g++) gaps.push(g);
  gaps.sort((a, b) => Math.abs(a - iv) - Math.abs(b - iv) || a - b);
  const clash = r => [-1, 0, 1, 2].filter(o => isDrink(addDays(r, o)));
  for (const g of gaps) {
    const r = addDays(prev, g);
    if (clash(r).length === 0 && !isClosed(r)) {
      const moved = r !== base;
      let reason = `마지막 왁싱 후 ${g}일`;
      if (moved) {
        const why = [];
        if (isClosed(base)) why.push('휴무일');
        const dr = clash(base).map(o => addDays(base, o));
        if (dr.length) why.push(`술자리(${dr.map(fmt).join(', ')})`);
        reason += ` · 원래 ${fmt(base)}인데 ${why.join('·')}을 피해 옮김`;
      }
      return { date: r, gap: g, moved, reason };
    }
  }
  return { date: base, gap: iv, moved: false, reason: `마지막 왁싱 후 ${iv}일 (술자리·휴무를 피할 날이 없어 기본값)`, warn: true };
}

// 어떤 날짜가 속한 왁싱 주기
// 기록된 다음 왁싱이 없으면 추천일에 왁싱한다고 가정하고 앞으로 이어서 계산
function cycle(k) {
  const list = waxList();
  let prev = null, next = null;
  for (const w of list) { if (w <= k) prev = w; else { next = w; break; } }
  let rec = null, virtualPrev = false;
  if (!next && prev) {
    rec = recommend(prev);
    for (let i = 0; i < 24 && rec.date <= k; i++) {
      if (rec.date === k) break;
      prev = rec.date; virtualPrev = true; rec = recommend(prev);
    }
    next = rec.date;
  }
  return { prev, next, isRec: !!rec, rec, virtualPrev };
}

// 주기 안의 2번 사용일 (요일 기준, 술자리 당일·전날이면 다음 날로 미룸)
const scrubCache = new Map();
function scrubSet(prev, next) {
  const id = `${prev}|${next}|${S.settings.scrubDays.join(',')}|${Object.keys(S.drinks).sort().join(',')}`;
  if (scrubCache.has(id)) return scrubCache.get(id);
  const set = new Set();
  if (!prev || !next) { scrubCache.set(id, set); return set; }
  const start = addDays(prev, 4), end = addDays(next, -4);
  const blocked = k => isDrink(k) || isDrink(addDays(k, 1));
  for (let k = start; k <= end; k = addDays(k, 1)) {
    if (!S.settings.scrubDays.includes(wd(k))) continue;
    let t = k;
    while (t <= end && (blocked(t) || set.has(t))) t = addDays(t, 1);
    if (t <= end) set.add(t);
  }
  scrubCache.set(id, set);
  return set;
}

// 하루의 단계
function stageOf(k) {
  const c = cycle(k);
  const isWax = !!S.waxes[k];
  const isRecDay = c.isRec && k === c.next;
  const d = c.prev ? diff(c.prev, k) : null;
  const toNext = c.next ? diff(k, c.next) : null;
  let stage = 'none';
  if (isWax) stage = 'wax';
  else if (isRecDay) stage = 'rec';
  else if (toNext !== null && toNext >= 1 && toNext <= 3) stage = 'pre';
  else if (d === 1 || d === 2) stage = 'calm';
  else if (d === 3) stage = 'resume';
  else if (d !== null && d >= 4) stage = scrubSet(c.prev, c.next).has(k) ? 'scrub' : 'normal';
  // 마스크
  let mask = false;
  if (stage === 'calm' && S.settings.maskLeft > 0) {
    const usedInCycle = Object.keys(S.maskUsed).some(m => m > c.prev && m <= k && m !== k);
    mask = !usedInCycle || !!S.maskUsed[k];
  }
  return { k, c, d, toNext, stage, isWax, isRecDay, drink: isDrink(k), mask };
}

function drinkRisk(st) {
  if (!st.drink) return null;
  if (st.stage === 'wax' || st.stage === 'rec') return { lv: 'danger', msg: '왁싱 당일 술자리예요. 왁싱 직후 음주는 붉은기·부기·모낭염 위험이 커요. 왁싱이나 술자리를 옮기는 걸 권해요.' };
  if (st.stage === 'calm') return { lv: 'danger', msg: `왁싱 후 ${dLabel(st.d)} — 아직 예민한 시기라 술을 마시면 붉은기·가려움·모낭염 위험이 커요. 가능하면 D+3 이후로 미뤄 주세요.` };
  if (st.toNext === 1) return { lv: 'danger', msg: `내일(${fmt(st.c.next)}) 왁싱${st.c.isRec ? ' 추천일' : ''}이에요. 왁싱 전날 음주는 통증과 자극을 키워요. ${st.c.isRec ? '추천일은 자동으로 옮겨져요.' : '왁싱 날짜를 옮기는 걸 권해요.'}` };
  return { lv: 'ok', msg: `왁싱 후 ${st.d !== null ? dLabel(st.d) : ''} — 술자리 괜찮은 시기예요. 아래 요령만 지켜 주세요.` };
}

/* ---------- 피부 트러블 ---------- */
const SKIN = [
  { id: 'red', label: '붉은기·화끈거림', lv: 'warn' },
  { id: 'sting', label: '따가움·가려움', lv: 'warn' },
  { id: 'bump', label: '오돌토돌(좁쌀)', lv: 'warn' },
  { id: 'ingrown', label: '인그로운', lv: 'warn' },
  { id: 'dry', label: '건조·당김', lv: 'info' },
  { id: 'pus', label: '고름·노란 머리', lv: 'danger' },
  { id: 'pain', label: '열감·심한 통증', lv: 'danger' },
  { id: 'blister', label: '물집·진물', lv: 'danger' },
  { id: 'dark', label: '색이 갑자기 짙어짐', lv: 'danger' },
];
const skinOf = k => S.skin[k] || [];
const skinLv = k => { const ids = skinOf(k); if (!ids.length) return null;
  return ids.some(i => (SKIN.find(x => x.id === i) || {}).lv === 'danger') ? 'danger' : 'warn'; };
function streak(k, id) { let n = 0; for (let t = k; skinOf(t).includes(id); t = addDays(t, -1)) n++; return n; }

/* ---------- 달력 태그 ---------- */
function tags(st) {
  const t = [];
  switch (st.stage) {
    case 'wax': t.push(['왁싱', 'wax']); break;
    case 'rec': t.push(['추천', 'rec']); break;
    case 'pre': t.push(['중단', 'pre']); break;
    case 'calm': t.push(['3번만', 'calm']); if (st.mask) t.push(['마스크', 'mask']); break;
    case 'resume': t.push(['재개', 'go']); break;
    case 'normal': t.push(['1+3', 'go']); break;
    case 'scrub': t.push(['2+3', 'scrub']); break;
  }
  if (st.drink) { const r = drinkRisk(st); t.push(['술', r && r.lv === 'danger' ? 'bad' : 'drink']); }
  if (st.toNext === 1 && st.stage === 'pre' && !st.drink) t.push(['술✕', 'pre']);
  const sl = skinLv(st.k); if (sl) t.unshift(['트러블', sl === 'danger' ? 'bad' : 'skin']);
  return t;
}

/* ---------- 하루 케어 상세 ---------- */
function careOf(k) {
  const st = stageOf(k);
  const p2 = S.settings.product2;
  const M = [], E = [], avoid = [], notes = [], alerts = [];
  let title = '';
  const drinkTips = ['물을 중간중간 같이 마시기', '가려워도 긁지 않기 (긁은 자리가 착색돼요)', '술 마신 뒤 사우나·찜질방·뜨거운 탕 피하기', '꽉 끼는 바지 피하기'];

  switch (st.stage) {
    case 'none':
      title = '기록 없음';
      notes.push('플래너 탭에서 마지막으로 왁싱한 날짜를 먼저 입력해 주세요.');
      break;
    case 'wax':
    case 'rec': {
      title = st.stage === 'rec' ? '추천 왁싱일' : '왁싱하는 날';
      if (st.stage === 'rec') alerts.push({ lv: 'info', msg: `${st.c.rec.reason}. 예약 탭에서 빈 시간을 확인해 보세요. 왁싱하면 플래너에서 이 날을 '왁싱'으로 표시하세요.` });
      const tm = S.waxes[k] && S.waxes[k].time ? ` (${S.waxes[k].time})` : '';
      M.push(['왁싱 부위에 아무것도 바르지 않기', '크림·오일이 남아 있으면 왁스가 덜 붙어 같은 자리를 여러 번 뜯게 돼요']);
      E.push(['샤워는 왁싱 전에 미리, 미지근한 물로 → 완전히 말리고 가기', '']);
      E.push(['무봉제 드로즈 + 헐렁한 바지 입고 가기', '']);
      E.push([`왁싱${tm}`, '']);
      E.push(['왁싱 후 샤워하지 않기', '샵에서 발라준 진정 제품이 씻겨 나가지 않게']);
      E.push([`${P3} 두껍게`, '샵에서 진정·마무리까지 했고 아직 촉촉하면 생략. 당기면 얇게']);
      E.push(['잘 때 헐렁한 옷, 이불로 땀 차지 않게', '']);
      avoid.push('1번 미백', '2번 각질', '술', '뜨거운 물·사우나·운동', '가려워도 긁기');
      break;
    }
    case 'pre': {
      title = `왁싱 ${st.toNext}일 전`;
      M.push([`${P3} 얇게`, '완전히 흡수된 뒤 옷 입기']);
      E.push(['세정 → 완전히 말리기', '']);
      E.push([`${P3}만`, '']);
      avoid.push('1번 미백 · 2번 각질 (각질이 얇은 상태로 왁싱하면 피부가 같이 뜯겨 착색돼요)');
      if (st.toNext === 1) avoid.push('술 (왁싱 전날 음주는 통증과 자극을 키워요)');
      notes.push(`다음 왁싱${st.c.isRec ? ' 추천일' : ''}: ${fmt(st.c.next)}`);
      if (st.d !== null && st.d <= 2) notes.push('왁싱 직후 예민한 시기와 겹쳐요. 3번만 바르세요.');
      break;
    }
    case 'calm': {
      title = '진정 기간';
      M.push([`${P3} 얇게 — 꼭`, '완전히 흡수된 뒤 옷 입기. 데오드란트는 쉬기']);
      E.push(['미지근한 물로 짧게 샤워 → 완전히 말리기', '']);
      if (st.mask) {
        E.push(['마스크 전 테스트: 봉지 속 에센스를 왁싱 부위 한 곳에 조금 바르고 5분', '따끔·화끈하면 오늘은 마스크 쉬기']);
        E.push([`${MASK} 10~15분`, 'Y존만(치골·사타구니 선·비키니 라인). 음낭·항문 주변 X. 마르기 시작하면 바로 떼기']);
        E.push(['떼고 남은 에센스 두드려 흡수', '']);
        E.push([`${P3} 얇게`, '마스크만 하고 끝내면 수분이 날아가 오히려 건조해져요']);
        notes.push(st.d === 1 ? '마스크는 오늘이나 내일(D+2) 중 피부가 편한 날 한 장.' : '어제 마스크를 못 썼다면 오늘 쓰세요.');
        notes.push('빨간 점·피 맺힘·오돌토돌·열감이 있으면 그 부위는 피하거나 마스크를 미루세요 (에센셜오일 포함).');
      } else {
        E.push([`${P3}`, '']);
      }
      avoid.push('1번 미백', '2번 각질', '땀나는 운동', '겨드랑이 데오드란트', '술', '긁기');
      notes.push('속옷은 무봉제 드로즈나 헐렁한 면·모달 소재로.');
      break;
    }
    case 'resume': {
      title = '1번 다시 시작';
      M.push([`${P3} 얇게 — 꼭`, '완전히 흡수된 뒤 옷 입기']);
      E.push(['세정 → 완전히 말리기', '']);
      E.push([P1, AREA1]);
      E.push([P3, '1번 위에 덮기']);
      avoid.push('2번 각질 (D+4부터)');
      notes.push('오늘부터 술자리 괜찮아요.');
      break;
    }
    case 'normal':
    case 'scrub': {
      title = st.stage === 'scrub' ? '2번 각질 케어' : '평소 루틴';
      M.push([`${P3} 얇게 (권장)`, '많이 걷거나 오래 앉는 날·건조한 날은 꼭. 바쁘면 사타구니 선·겨드랑이만']);
      if (st.stage === 'scrub') {
        if (p2 === 'sa') {
          E.push(['샤워 후 완전히 말리기', '']);
          E.push(['2번 세라비 SA 스무딩 크림', '겨드랑이 포함 가능, 씻어내지 않음. 처음 2주는 주 1회만']);
          E.push([`${P3}는 생략하거나 얇게`, '']);
        } else {
          E.push(['샤워 중 2번 슈가스크럽', `젖은 피부에 손바닥으로 굴리듯 30초~1분: ${AREA_SCRUB}`]);
          E.push(['미온수로 헹굼 → 완전히 말리기', '']);
          E.push(['겨드랑이만 1번', '겨드랑이는 스크럽 대신 1번']);
          E.push([P3, '']);
        }
        avoid.push('1번 미백 (스크럽한 부위)', '세게 문지르기');
      } else {
        E.push(['세정 → 완전히 말리기', '']);
        E.push([P1, AREA1]);
        E.push([P3, '1번 위에 덮기']);
      }
      if (st.d !== null && st.d < 14) notes.push('왁싱 후 2주 안에는 인그로운이 생기기 쉬워요. 짜거나 파내지 마세요.');
      break;
    }
  }

  const risk = drinkRisk(st);
  if (risk) {
    alerts.unshift(risk);
    if (st.stage !== 'none') {
      E.unshift(['외출 전: 3번 얇게', '다 흡수된 뒤 옷 입기. 꽉 끼는 바지는 피하기']);
      if (E[1]) E[1] = ['귀가 후: ' + E[1][0], E[1][1]];
      if (st.stage === 'resume' || st.stage === 'normal') {
        notes.unshift('귀가 후 너무 취했으면 1번은 건너뛰고 3번만 바르고 자도 괜찮아요.');
      }
      notes.push(...drinkTips.map(t => '🍺 ' + t));
    }
  }
  if (st.c.virtualPrev && st.stage !== 'none') {
    notes.unshift(`${fmt(st.c.prev)} 추천일에 왁싱한다고 가정한 예상 일정이에요. 실제 왁싱한 날을 플래너에 표시하면 다시 계산돼요.`);
  }
  if (st.stage !== 'none' && st.toNext !== null && st.toNext > 3) {
    notes.push(`다음 왁싱${st.c.isRec ? ' 추천일' : ''}: ${fmt(st.c.next)} (${st.toNext}일 뒤)`);
  }
  // 피부 트러블 반영
  const sk = skinOf(k);
  let noMask = false;
  if (sk.length && st.stage !== 'none') {
    const has = id => sk.includes(id);
    const active = s => /1번|2번|마스크|에센스|슈가스크럽|세라비/.test(s[0]);
    const ensure3 = () => {
      if (!E.some(e => /3번/.test(e[0]))) E.push([P3, '']);
      E.forEach((e, i) => { if (/1번/.test(e[1]) && !E.some(x => /1번/.test(x[0]))) E[i] = [e[0], '']; });
    };
    if (has('pus') || has('pain') || has('blister')) {
      alerts.unshift({ lv: 'danger', msg: '고름·열감·물집은 감염이나 화상일 수 있어요. 1번·2번·마스크를 모두 멈추고, 그 부위는 짜거나 뜯지 말고 피부과 진료를 받으세요.' });
      M.length = 0; E.length = 0;
      M.push(['문제 부위는 건드리지 않기, 헐렁한 옷 입기', '']);
      E.push(['미지근한 물로 가볍게 씻고 톡톡 두드려 말리기', '']);
      E.push(['문제 부위에는 아무것도 바르지 않기', '괜찮은 부위만 3번']);
      E.push(['피부과 진료 예약하기', '']);
      avoid.push('1번·2번·마스크', '짜거나 뜯기', '술·운동·사우나');
      noMask = true;
    } else {
      if (has('red') || has('sting')) {
        alerts.unshift({ lv: 'warn', msg: '붉은기·따가움이 있는 날은 1번·2번·마스크를 쉬고 3번만 바르세요. 시원하게 두고 꽉 끼는 옷은 피하세요.' });
        for (let i = E.length - 1; i >= 0; i--) if (active(E[i])) E.splice(i, 1);
        ensure3(); avoid.push('1번·2번·마스크 (붉은기·따가움)'); noMask = true;
      }
      if (has('bump') || has('ingrown')) {
        alerts.push({ lv: 'warn', msg: '오돌토돌·인그로운은 짜거나 파내지 마세요. 그 부위는 문지르지 말고 3번으로 진정시키세요. 붓거나 고름이 생기면 피부과로.' });
        avoid.push('트러블 부위 짜기·문지르기·스크럽');
      }
      if (has('dry')) {
        alerts.push({ lv: 'info', msg: '건조·당김: 3번을 아침·저녁 넉넉히 바르고, 오늘은 2번을 쉬세요.' });
        for (let i = E.length - 1; i >= 0; i--) if (/2번|슈가스크럽|세라비/.test(E[i][0])) E.splice(i, 1);
        ensure3();
      }
    }
    if (has('dark')) alerts.unshift({ lv: 'danger', msg: '색이 갑자기 짙어지거나 모양이 불규칙해지고 커지면 단순 착색이 아닐 수 있어요. 그 부위엔 1·2번을 바르지 말고 피부과 진료를 받으세요.' });
    const long = ['red', 'sting', 'bump', 'ingrown'].filter(id => has(id) && streak(k, id) >= 3);
    if (long.length) alerts.unshift({ lv: 'danger', msg: `${long.map(id => SKIN.find(x => x.id === id).label).join(', ')} 증상이 3일 넘게 이어지고 있어요. 피부과 진료를 받아 보세요.` });
  }
  return { st, title, M, E, avoid, notes, alerts, noMask };
}

/* ---------- 렌더: 플래너 ---------- */
let viewMonth = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();
let dayView = todayKey();

function renderSummary() {
  const el = document.getElementById('summary');
  const list = waxList();
  const t = todayKey();
  const past = list.filter(w => w <= t);
  if (!past.length && !list.length) {
    el.innerHTML = `<div class="empty"><h2>마지막으로 왁싱한 날짜를 입력하세요</h2>
      <div class="inline"><input type="date" id="firstWax" value="${t}"><input type="time" id="firstWaxTime" step="1800" style="flex:0 0 110px"></div>
      <button class="btn" id="firstWaxBtn">저장</button>
      <p class="hint">이 날짜를 기준으로 케어 일정과 다음 추천 왁싱일을 계산해요.</p></div>`;
    document.getElementById('firstWaxBtn').onclick = () => {
      const v = document.getElementById('firstWax').value; if (!v) return;
      S.waxes[v] = { time: document.getElementById('firstWaxTime').value || '' };
      save(); renderAll();
    };
    return;
  }
  const st = stageOf(t);
  const last = past[past.length - 1];
  const c = cycle(t);
  const nextLine = c.next
    ? `<div class="line"><span class="k">다음 왁싱</span><span class="v">${fmt(c.next)} ${c.isRec ? '<i class="tag rec">추천</i>' : '<i class="tag wax">예정</i>'}
        <small>${c.isRec ? esc(c.rec.reason) : (S.waxes[c.next].time ? S.waxes[c.next].time + ' 예약' : '예정일')} · ${diff(t, c.next)}일 뒤</small></span></div>` : '';
  const cr = careOf(t);
  const nextDrink = Object.keys(S.drinks).filter(k => k >= t).sort()[0];
  el.innerHTML = `
    <div class="line"><span class="k">마지막 왁싱</span><span class="v">${last ? fmt(last) + (S.waxes[last].time ? ' ' + S.waxes[last].time : '') : '-'}<small>${st.d !== null ? '오늘 ' + dLabel(st.d) : ''}</small></span></div>
    ${nextLine}
    <div class="line"><span class="k">오늘 할 일</span><span class="v">${esc(cr.title)}<small>${tags(st).map(x => `<i class="tag ${x[1]}">${x[0]}</i>`).join(' ')}</small></span></div>
    <div class="line"><span class="k">다음 술자리</span><span class="v">${nextDrink ? fmt(nextDrink) : '없음'}${nextDrink ? `<small>${(() => { const r = drinkRisk(stageOf(nextDrink)); return r ? esc(r.lv === 'danger' ? '⚠ 일정 확인 필요' : '괜찮은 시기') : ''; })()}</small>` : ''}</span></div>
    <div class="actions">
      <button class="btn ghost" id="goToday">오늘 케어 보기</button>
      ${c.isRec ? `<button class="btn gray" id="goBook">추천일 예약 확인</button>` : ''}
    </div>`;
  document.getElementById('goToday').onclick = () => { dayView = t; switchTab('today'); };
  const gb = document.getElementById('goBook'); if (gb) gb.onclick = () => switchTab('booking');
}

function renderCalendar() {
  document.getElementById('monthLabel').textContent = `${viewMonth.getFullYear()}년 ${viewMonth.getMonth() + 1}월`;
  const grid = document.getElementById('calGrid');
  const first = new Date(viewMonth);
  const start = new Date(first); start.setDate(1 - first.getDay());
  const t = todayKey();
  let html = '';
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const k = keyOf(d);
    if (i >= 35 && d.getMonth() !== viewMonth.getMonth()) break;
    const st = stageOf(k);
    const cls = ['cell', d.getMonth() !== viewMonth.getMonth() ? 'out' : '', k === t ? 'today' : '', k < t ? 'past' : '', d.getDay() === 0 ? 'sun' : '', d.getDay() === 6 ? 'sat' : ''].join(' ');
    const tg = tags(st).slice(0, 3).map(x => `<i class="tag ${x[1]}">${x[0]}</i>`).join('');
    const dd = st.d !== null && st.d >= 0 && st.d <= 40 && st.stage !== 'none' ? `<span class="d">${dLabel(st.d)}</span>` : '<span class="d">&nbsp;</span>';
    html += `<div class="${cls}" data-k="${k}"><span class="n">${d.getDate()}</span>${dd}${tg}</div>`;
  }
  grid.innerHTML = html;
  grid.querySelectorAll('.cell').forEach(c => c.onclick = () => openSheet(c.dataset.k));
}

/* ---------- 날짜 시트 ---------- */
function openSheet(k) {
  const sheet = document.getElementById('sheet'), back = document.getElementById('sheetBack');
  const draw = () => {
    const cr = careOf(k), st = cr.st;
    const isW = !!S.waxes[k], isD = !!S.drinks[k];
    const brief = [...cr.alerts.map(a => `⚠ ${a.msg}`).filter((_, i) => cr.alerts[i].lv === 'danger'),
      ...cr.E.slice(0, 4).map(e => e[0])];
    sheet.innerHTML = `
      <h3>${fmtLong(k)}</h3>
      <div class="sub">${st.d !== null && st.stage !== 'none' ? dLabel(st.d) + ' · ' : ''}${esc(cr.title)}</div>
      <div class="tags">${tags(st).map(x => `<i class="tag ${x[1]}">${x[0]}</i>`).join('')}</div>
      <div class="toggles">
        <button class="toggle wax ${isW ? 'on' : ''}" id="tgWax">${isW ? '✓ 왁싱한 날' : '왁싱한 날 / 예정'}</button>
        <button class="toggle drink ${isD ? 'on' : ''}" id="tgDrink">${isD ? '✓ 술자리' : '술자리'}</button>
      </div>
      ${isW ? `<label class="time-in">왁싱 시간 <input type="time" id="waxTime" step="1800" value="${esc(S.waxes[k].time || '')}"></label>` : ''}
      ${brief.length ? `<ul>${brief.map(b => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
      <div class="btn-row"><button class="btn" id="sheetDetail">이 날 케어 자세히</button><button class="btn gray" id="sheetClose">닫기</button></div>`;
    sheet.querySelector('#tgWax').onclick = () => {
      remember(S.waxes[k] ? `${fmt(k)} 왁싱 표시를 지웠어요` : `${fmt(k)}을 왁싱한 날로 표시했어요`);
      if (S.waxes[k]) delete S.waxes[k]; else S.waxes[k] = { time: '' }; save(); renderAll(); draw(); };
    sheet.querySelector('#tgDrink').onclick = () => {
      remember(S.drinks[k] ? `${fmt(k)} 술자리를 지웠어요` : `${fmt(k)}을 술자리로 표시했어요`);
      if (S.drinks[k]) delete S.drinks[k]; else S.drinks[k] = true; scrubCache.clear(); save(); renderAll(); draw(); };
    const ti = sheet.querySelector('#waxTime'); if (ti) ti.onchange = () => { S.waxes[k].time = ti.value; save(); renderAll(); };
    sheet.querySelector('#sheetDetail').onclick = () => { closeSheet(); dayView = k; switchTab('today'); };
    sheet.querySelector('#sheetClose').onclick = closeSheet;
  };
  draw();
  sheet.hidden = false; back.hidden = false;
  back.onclick = closeSheet;
}
function closeSheet() { document.getElementById('sheet').hidden = true; document.getElementById('sheetBack').hidden = true; }

/* ---------- 렌더: 오늘 ---------- */
function renderToday() {
  const k = dayView;
  const cr = careOf(k), st = cr.st;
  document.getElementById('dayLabel').textContent = fmtLong(k) + (k === todayKey() ? ' · 오늘' : '');
  const sEl = document.getElementById('dayStage');
  sEl.textContent = (st.d !== null && st.stage !== 'none' ? dLabel(st.d) + ' · ' : '') + cr.title;
  sEl.className = 'stage ' + (st.stage === 'rec' ? 'wax' : st.stage);
  document.getElementById('dayToday').style.visibility = k === todayKey() ? 'hidden' : 'visible';

  const done = new Set(S.done[k] || []);
  const stepList = (arr, pre) => `<ul class="steps">${arr.map((s, i) => {
    const id = pre + i, on = done.has(id);
    return `<li class="${on ? 'done' : ''}"><input type="checkbox" data-id="${id}" ${on ? 'checked' : ''}><span>${esc(s[0])}${s[1] ? `<small>${esc(s[1])}</small>` : ''}</span></li>`;
  }).join('')}</ul>`;

  let html = cr.alerts.map(a => `<div class="alert ${a.lv}">${esc(a.msg)}</div>`).join('');
  if (st.stage === 'none') {
    html += `<div class="card"><p>${esc(cr.notes[0])}</p><button class="btn" id="toPlanner">플래너로 가기</button></div>`;
  } else {
    if (cr.M.length) html += `<div class="card"><h2>☀️ 아침</h2>${stepList(cr.M, 'm')}</div>`;
    if (cr.E.length) html += `<div class="card"><h2>🌙 ${st.stage === 'wax' || st.stage === 'rec' ? '왁싱 전후 · 저녁' : '저녁'}</h2>${stepList(cr.E, 'e')}
      ${st.mask && !cr.noMask && (S.settings.maskLeft > 0 || S.maskUsed[k]) ? `<button class="btn ghost mask-btn" id="maskBtn">${S.maskUsed[k] ? '✓ 오늘 마스크 사용함 (취소)' : `마스크 사용함 (남은 ${S.settings.maskLeft}장)`}</button>` : ''}
</div>`;
    if (cr.avoid.length) html += `<div class="card"><h2>🚫 오늘 하지 말 것</h2><ul class="plain avoid">${cr.avoid.map(a => `<li>${esc(a)}</li>`).join('')}</ul></div>`;
    html += skinCard(k);
    if (cr.notes.length) html += `<div class="card"><h2>📝 참고</h2><ul class="plain">${cr.notes.map(a => `<li>${esc(a)}</li>`).join('')}</ul></div>`;
  }
  html += generalCautions();
  const body = document.getElementById('dayBody');
  body.innerHTML = html;
  body.querySelectorAll('.steps input').forEach(cb => cb.onchange = () => {
    const set = new Set(S.done[k] || []);
    cb.checked ? set.add(cb.dataset.id) : set.delete(cb.dataset.id);
    S.done[k] = [...set]; if (!S.done[k].length) delete S.done[k];
    save(); renderToday();
  });
  body.querySelectorAll('[data-skin]').forEach(b => b.onclick = () => {
    const id = b.dataset.skin, set = new Set(skinOf(k));
    const lab = SKIN.find(x => x.id === id).label;
    remember(set.has(id) ? `${lab} 기록을 지웠어요` : `${lab} 기록했어요`);
    set.has(id) ? set.delete(id) : set.add(id);
    if (set.size) S.skin[k] = [...set]; else delete S.skin[k];
    save(); renderAll();
  });
  const sc = document.getElementById('skinClear');
  if (sc) sc.onclick = () => { remember('피부 기록을 지웠어요'); delete S.skin[k]; save(); renderAll(); };
  const mb = document.getElementById('maskBtn');
  if (mb) mb.onclick = () => {
    remember(S.maskUsed[k] ? '마스크 사용을 취소했어요' : '마스크 사용을 기록했어요');
    if (S.maskUsed[k]) { delete S.maskUsed[k]; S.settings.maskLeft++; }
    else { S.maskUsed[k] = true; S.settings.maskLeft = Math.max(0, S.settings.maskLeft - 1); }
    save(); renderAll();
  };
  const tp = document.getElementById('toPlanner'); if (tp) tp.onclick = () => switchTab('planner');
}

function skinCard(k) {
  const on = new Set(skinOf(k));
  const prev = skinOf(addDays(k, -1));
  const ask = !on.size && prev.length ? `<p class="hint" style="margin:0 0 6px">어제 ${prev.map(i => SKIN.find(x => x.id === i).label).join(', ')} — 오늘은 어때요?</p>` : '';
  return `<div class="card skin-card"><h2>🩺 피부 상태 체크</h2>${ask}
    <div class="chips">${SKIN.map(x => `<button class="chip ${on.has(x.id) ? 'on' : ''} ${x.lv === 'info' ? 'info' : ''}" data-skin="${x.id}">${x.label}</button>`).join('')}</div>
    ${on.size ? '<button class="link-btn" id="skinClear" style="margin:10px 0 0">괜찮아졌어요 (모두 지우기)</button>' : '<p class="hint">해당하는 게 있으면 눌러 주세요. 오늘 케어가 그에 맞게 바뀌어요.</p>'}
  </div>`;
}

function generalCautions() {
  return `<div class="card"><details class="mini" open>
    <summary>항상 지킬 주의사항</summary>
    <dl class="kv" style="margin-top:10px">
      <dt>1·2번 바르는 곳</dt><dd>${AREA1}, 엉덩이 바깥, 배</dd>
      <dt>1·2번 금지</dt><dd>음낭, 항문 주변·점막, 유두·유륜 (3번은 가능)</dd>
      <dt>바르는 요령</dt><dd>완전히 말린 뒤 · 묽은 것 → 진한 것 · 1번과 2번 같은 날 X</dd>
      <dt>피할 성분</dt><dd>성분표 앞쪽의 변성알코올·에탄올. 향료·에센셜오일은 Y존 자극 주의</dd>
      <dt>피할 행동</dt><dd>때수건·세게 문지르기, 인그로운 짜기, 주 3회 이상 각질 제거</dd>
      <dt>속옷</dt><dd>면·모달, 한 치수 여유. 왁싱 후 2~3일은 무봉제</dd>
    </dl>
    <div class="alert danger" style="margin:12px 0 0">고름·열감·심한 통증·물집이 생기면 제품을 모두 멈추고 피부과로. 색이 갑자기 짙어지거나 모양이 불규칙해지고 커져도 진료를 받으세요.</div>
  </details></div>`;
}

/* ---------- 렌더: 예약 ---------- */
function slotTimes(k) {
  if (isClosed(k)) return [];
  const h = S.settings.hours[wd(k)];
  const [oh, om] = (h.open || '10:00').split(':').map(Number);
  const [ch, cm] = (h.close || '23:00').split(':').map(Number);
  const step = Number(S.settings.slotMin) || 60;
  const out = [];
  for (let m = oh * 60 + om; m < ch * 60 + cm; m += step) out.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
  return out;
}

function candidates() {
  const t = todayKey();
  const map = new Map();
  const add = (k, type) => { if (k < t) return; if (!map.has(k)) map.set(k, new Set()); map.get(k).add(type); };
  const c = cycle(t);
  if (c.next) add(c.next, c.isRec ? 'rec' : 'plan');
  waxList().filter(w => w > t).forEach(w => add(w, 'plan'));
  S.cands.forEach(k => add(k, 'mine'));
  return [...map.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1);
}

function renderBooking() {
  document.getElementById('naverUrl').value = S.settings.naverUrl || '';
  document.getElementById('slotMin').value = String(S.settings.slotMin);
  renderHours();
  const t = todayKey();
  document.getElementById('candDate').min = t;
  const list = document.getElementById('candList');
  const cands = candidates();
  if (!cands.length) {
    list.innerHTML = `<div class="card"><p class="hint" style="margin:0">후보 날짜가 없어요. 플래너에 마지막 왁싱 날짜를 입력하면 추천일이 자동으로 들어와요.</p></div>`;
    return;
  }
  list.innerHTML = cands.map(([k, types]) => {
    const times = slotTimes(k);
    const sl = S.slots[k] || { s: {} };
    const last = waxList().filter(w => w < k).pop();
    const gap = last ? diff(last, k) : null;
    const warns = [];
    if (isClosed(k)) warns.push('왁싱샵 휴무일이에요');
    if (gap !== null && gap < 21) warns.push(`마지막 왁싱 후 ${gap}일이라 털이 덜 자랐을 수 있어요`);
    if (isDrink(addDays(k, -1))) warns.push(`전날(${fmt(addDays(k, -1))}) 술자리가 있어요`);
    [0, 1, 2].forEach(o => { if (isDrink(addDays(k, o))) warns.push(`${o === 0 ? '당일' : 'D+' + o}(${fmt(addDays(k, o))}) 술자리와 겹쳐요`); });
    const badges = [...types].map(x => x === 'rec' ? '<span class="badge rec">추천</span>' : x === 'plan' ? '<span class="badge plan">예정</span>' : '<span class="badge mine">직접 추가</span>').join('');
    const free = times.filter(h => sl.s[h] === 'free');
    const checked = sl.checkedAt ? new Date(sl.checkedAt) : null;
    const stale = checked && (Date.now() - checked.getTime() > 864e5);
    return `<div class="card cand" data-k="${k}">
      <div class="cand-head">
        <div><h3>${fmtLong(k)}</h3><div class="badges">${badges}${gap !== null ? `<span class="badge">마지막 왁싱 후 ${gap}일</span>` : ''}</div></div>
        ${types.has('mine') && !types.has('plan') ? `<button class="x" data-del="${k}" aria-label="삭제">×</button>` : ''}
      </div>
      ${warns.map(w => `<div class="alert warn" style="margin:10px 0 0">${esc(w)}</div>`).join('')}
      <div class="cand-actions">
        <a class="btn ${S.settings.naverUrl ? '' : 'disabled'}" ${S.settings.naverUrl ? `href="${esc(S.settings.naverUrl)}" target="_blank" rel="noopener"` : 'aria-disabled="true"'} data-open="${k}">네이버 예약 열기</a>
      </div>
      <p class="hint">예약 페이지에서 <b>${fmt(k)}</b>을 고르고, 확인한 시간을 아래에 눌러 표시하세요. (한 번: 가능 · 두 번: 마감 · 세 번: 지움)</p>
      <div class="slots">${times.length ? '' : '<p class="hint" style="grid-column:1/-1;margin:0">휴무일이라 시간표가 없어요.</p>'}${times.map(h => `<button class="slot ${sl.s[h] || ''} ${sl.pick === h ? 'pick' : ''}" data-h="${h}">${h}</button>`).join('')}</div>
      <div class="slot-legend"><span>초록: 가능</span><span>회색 줄: 마감</span><span>흰색: 미확인</span></div>
      <div class="checked ${stale ? 'stale' : ''}">${checked ? `확인: ${checked.getMonth() + 1}/${checked.getDate()} ${pad(checked.getHours())}:${pad(checked.getMinutes())}${stale ? ' · 하루 넘게 지났어요. 다시 확인하세요' : ''}` : '아직 확인 기록 없음'}${free.length ? ` · 가능 ${free.length}개` : ''}</div>
      <input class="cand-note" placeholder="메모 (예: 담당 원장님, 가격)" value="${esc(sl.note || '')}" data-note="${k}">
      ${free.length ? `<div class="cand-actions">
        <select data-pickset="${k}">${free.map(h => `<option ${sl.pick === h ? 'selected' : ''}>${h}</option>`).join('')}</select>
        <button class="btn ghost" data-book="${k}">${S.waxes[k] ? '예정 시간 바꾸기' : '이 시간으로 예정 등록'}</button>
      </div>` : ''}
      ${S.waxes[k] ? `<p class="hint">플래너에 ${fmt(k)} ${S.waxes[k].time || ''} 왁싱 예정으로 등록됨</p>` : ''}
    </div>`;
  }).join('');

  list.querySelectorAll('.slot').forEach(b => b.onclick = () => {
    const k = b.closest('.cand').dataset.k, h = b.dataset.h;
    const sl = S.slots[k] || (S.slots[k] = { s: {} });
    const cur = sl.s[h];
    sl.s[h] = cur === undefined ? 'free' : cur === 'free' ? 'full' : undefined;
    if (sl.s[h] === undefined) delete sl.s[h];
    sl.checkedAt = new Date().toISOString();
    if (sl.pick === h && sl.s[h] !== 'free') sl.pick = '';
    save(); renderBooking();
  });
  list.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
    S.cands = S.cands.filter(x => x !== b.dataset.del); delete S.slots[b.dataset.del]; save(); renderBooking();
  });
  list.querySelectorAll('[data-note]').forEach(i => i.onchange = () => {
    const sl = S.slots[i.dataset.note] || (S.slots[i.dataset.note] = { s: {} }); sl.note = i.value; save();
  });
  list.querySelectorAll('[data-pickset]').forEach(sel => sel.onchange = () => {
    const sl = S.slots[sel.dataset.pickset]; sl.pick = sel.value; save();
  });
  list.querySelectorAll('[data-book]').forEach(b => b.onclick = () => {
    const k = b.dataset.book; const sel = list.querySelector(`[data-pickset="${k}"]`);
    const h = sel ? sel.value : '';
    if (!confirm(`${fmtLong(k)} ${h} 왁싱 예정으로 플래너에 등록할까요?\n(네이버 예약은 따로 완료해야 해요)`)) return;
    remember(`${fmt(k)} ${h} 왁싱 예정으로 등록했어요`);
    S.waxes[k] = { time: h }; (S.slots[k] || (S.slots[k] = { s: {} })).pick = h;
    save(); renderAll();
  });
}

function renderHours() {
  const box = document.getElementById('hoursBox');
  const H = S.settings.hours;
  const order = [1, 2, 3, 4, 5, 6, 0];
  box.innerHTML = order.map(i => `<span class="wd">${WD[i]}</span>
    <label class="off"><input type="checkbox" data-off="${i}" ${H[i].off ? 'checked' : ''}>휴무</label>
    <input type="time" step="1800" data-open="${i}" value="${H[i].open}" ${H[i].off ? 'disabled' : ''}>
    <input type="time" step="1800" data-close="${i}" value="${H[i].close}" ${H[i].off ? 'disabled' : ''}>`).join('');
  box.querySelectorAll('[data-off]').forEach(c => c.onchange = () => { H[c.dataset.off].off = c.checked; save(); renderAll(); });
  box.querySelectorAll('[data-open]').forEach(c => c.onchange = () => { H[c.dataset.open].open = c.value || '10:00'; save(); renderBooking(); });
  box.querySelectorAll('[data-close]').forEach(c => c.onchange = () => { H[c.dataset.close].close = c.value || '23:00'; save(); renderBooking(); });
  const cl = document.getElementById('closedList');
  const t = todayKey();
  S.settings.closedDates = S.settings.closedDates.filter(d => d >= addDays(t, -60)).sort();
  cl.innerHTML = S.settings.closedDates.filter(d => d >= t).map(d => `<button class="chip x" data-rmclosed="${d}">${fmt(d)} ✕</button>`).join('') || '<span class="hint" style="margin:0">없음</span>';
  cl.querySelectorAll('[data-rmclosed]').forEach(b => b.onclick = () => {
    S.settings.closedDates = S.settings.closedDates.filter(x => x !== b.dataset.rmclosed); save(); renderAll(); });
}

/* ---------- 테마 ---------- */
const darkMQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
function applyTheme() {
  const pref = S.settings.theme || 'auto';
  const dark = pref === 'dark' || (pref === 'auto' && darkMQ && darkMQ.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const tc = document.getElementById('themeColor'); if (tc) tc.content = dark ? '#0f1115' : '#f5f6f8';
  const C = window.Capacitor, SB = C && C.Plugins && C.Plugins.SystemBars;
  if (SB && SB.setStyle) SB.setStyle({ style: dark ? 'DARK' : 'LIGHT' }).catch(() => {});
}

/* ---------- 알림 (앱에서만) ---------- */
const nativeLN = () => {
  const C = window.Capacitor;
  return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.LocalNotifications ? C.Plugins.LocalNotifications : null;
};
let notifyTimer = null;
function queueNotify() { clearTimeout(notifyTimer); notifyTimer = setTimeout(scheduleNotify, 800); }
const short = s => s.replace(P1, '1번 세럼').replace(P3, '3번 크림').replace(MASK, '마스크');
function notifPlan(days = 21) {
  const out = [];
  const t = todayKey();
  const N = S.settings.notify;
  for (let i = 0; i < days; i++) {
    const k = addDays(t, i);
    const cr = careOf(k), st = cr.st;
    if (st.stage === 'none') continue;
    const D = st.d !== null ? dLabel(st.d) + ' · ' : '';
    const danger = cr.alerts.filter(a => a.lv === 'danger').map(a => a.msg)[0];
    // 아침
    let mt = `${D}${cr.title}`, mb = cr.M.map(m => short(m[0])).join(' / ');
    if (st.stage === 'wax') { mt = `오늘 왁싱${S.waxes[k] && S.waxes[k].time ? ' ' + S.waxes[k].time : ''}`; mb = '왁싱 부위에 아무것도 바르지 않기. 샤워는 미리, 무봉제 드로즈'; }
    if (st.stage === 'pre' && st.toNext === 3) mt = '오늘부터 1·2번 중단 (왁싱 3일 전)';
    if (st.c.isRec && st.c.next && diff(k, st.c.next) === 7) mb += ` · 추천 왁싱일 ${fmt(st.c.next)} 1주 전 — 예약 확인하세요`;
    if (st.drink) mb += ' · 오늘 술자리: 외출 전 3번 얇게';
    if (danger) mb = '⚠ ' + danger;
    out.push({ k, slot: 0, time: N.morning, title: mt, body: mb });
    // 저녁
    let et = `저녁 케어 · ${cr.title}`, eb = cr.E.map(e => short(e[0])).join(' → ');
    if (st.toNext === 1 && !st.drink) et = `내일 왁싱 — 오늘은 술 X · 3번만`;
    if (st.toNext === 1 && st.drink) et = '⚠ 내일 왁싱인데 오늘 술자리예요';
    if (st.drink && st.toNext !== 1) et = `귀가 후 케어 · ${cr.title}`;
    out.push({ k, slot: 1, time: N.evening, title: et, body: eb || '3번 크림' });
  }
  return out;
}
async function scheduleNotify() {
  const LN = nativeLN();
  if (!LN) return;
  try {
    const pend = await LN.getPending();
    if (pend.notifications && pend.notifications.length) await LN.cancel({ notifications: pend.notifications.map(n => ({ id: n.id })) });
    if (!S.settings.notify.on) return;
    let perm = await LN.checkPermissions();
    if (perm.display !== 'granted') perm = await LN.requestPermissions();
    if (perm.display !== 'granted') return;
    const now = Date.now();
    const list = notifPlan().map(n => {
      const [y, m, d] = n.k.split('-').map(Number);
      const [hh, mm] = (n.time || (n.slot ? '22:00' : '08:00')).split(':').map(Number);
      const at = new Date(y, m - 1, d, hh, mm, 0);
      return { id: (y * 10000 + m * 100 + d) * 10 + n.slot, title: n.title, body: n.body,
        largeBody: n.body, schedule: { at: at.toISOString(), allowWhileIdle: true }, at };
    }).filter(n => n.at.getTime() > now).map(({ at, ...n }) => n);
    if (list.length) await LN.schedule({ notifications: list });
  } catch (e) { console.warn('알림 예약 실패', e); }
}

/* ---------- 백업 코드 ---------- */
function showCode(text, editable) {
  const box = document.getElementById('codeBox');
  box.hidden = false; box.value = text; box.readOnly = !editable;
  document.getElementById('applyCodeBtn').hidden = !editable;
  if (!editable) { box.focus(); box.select(); }
}
function importData(d) {
  if (!d || typeof d !== 'object' || !d.waxes) throw new Error('WaxP 백업이 아니에요');
  if (!confirm('지금 데이터를 백업 내용으로 바꿀까요?')) return false;
  localStorage.setItem(KEY, JSON.stringify(d)); load(); scrubCache.clear(); save(); renderAll();
  return true;
}

/* ---------- 설정 ---------- */
function renderSettings() {
  document.getElementById('setInterval').value = S.settings.interval;
  document.getElementById('setProduct2').value = S.settings.product2;
  document.getElementById('setMask').value = S.settings.maskLeft;
  document.getElementById('setTheme').value = S.settings.theme || 'auto';
  document.getElementById('setNotify').checked = !!S.settings.notify.on;
  document.getElementById('setMorning').value = S.settings.notify.morning;
  document.getElementById('setEvening').value = S.settings.notify.evening;
  document.getElementById('notifyHint').textContent = nativeLN()
    ? '앞으로 3주치 알림을 예약해요. 앱을 열 때마다 새로 맞춰져요.'
    : '알림은 휴대폰에 설치한 WaxP 앱(APK)에서만 와요.';
  document.getElementById('nativeNotifyBtns').hidden = !nativeLN();
  const box = document.getElementById('setScrubDays');
  box.innerHTML = WD.map((n, i) => `<label class="${S.settings.scrubDays.includes(i) ? 'on' : ''}"><input type="checkbox" value="${i}" ${S.settings.scrubDays.includes(i) ? 'checked' : ''}>${n}</label>`).join('');
  box.querySelectorAll('input').forEach(cb => cb.onchange = () => {
    const v = Number(cb.value), set = new Set(S.settings.scrubDays);
    cb.checked ? set.add(v) : set.delete(v);
    if (set.size > 2) { alert('2번은 주 1~2회까지만 권장해요.'); cb.checked = false; return; }
    S.settings.scrubDays = [...set].sort(); scrubCache.clear(); save(); renderAll();
  });
}

function bindStatic() {
  document.querySelectorAll('.tabbar button').forEach(b => b.onclick = () => switchTab(b.dataset.tab));
  document.getElementById('prevMonth').onclick = () => { viewMonth.setMonth(viewMonth.getMonth() - 1); renderCalendar(); };
  document.getElementById('nextMonth').onclick = () => { viewMonth.setMonth(viewMonth.getMonth() + 1); renderCalendar(); };
  document.getElementById('dayPrev').onclick = () => { dayView = addDays(dayView, -1); renderToday(); };
  document.getElementById('dayNext').onclick = () => { dayView = addDays(dayView, 1); renderToday(); };
  document.getElementById('dayToday').onclick = () => { dayView = todayKey(); renderToday(); };

  document.getElementById('setInterval').onchange = e => {
    const v = Math.min(42, Math.max(21, Number(e.target.value) || 28)); S.settings.interval = v; e.target.value = v; save(); renderAll();
  };
  document.getElementById('setProduct2').onchange = e => { S.settings.product2 = e.target.value; save(); renderAll(); };
  document.getElementById('setMask').onchange = e => { S.settings.maskLeft = Math.max(0, Number(e.target.value) || 0); save(); renderAll(); };

  document.getElementById('saveUrl').onclick = () => {
    const v = document.getElementById('naverUrl').value.trim();
    if (v && !/^https:\/\//.test(v)) { alert('https:// 로 시작하는 링크를 넣어 주세요.'); return; }
    S.settings.naverUrl = v; save(); renderBooking();
  };
  document.getElementById('slotMin').onchange = e => { S.settings.slotMin = Number(e.target.value) || 60; save(); renderBooking(); };
  document.getElementById('addClosed').onclick = () => {
    const v = document.getElementById('closedDate').value; if (!v) return;
    if (!S.settings.closedDates.includes(v)) S.settings.closedDates.push(v); save(); renderAll(); };
  document.getElementById('setTheme').onchange = e => { S.settings.theme = e.target.value; save(); applyTheme(); };
  if (darkMQ && darkMQ.addEventListener) darkMQ.addEventListener('change', applyTheme);
  document.getElementById('setNotify').onchange = e => { S.settings.notify.on = e.target.checked; save(); };
  document.getElementById('setMorning').onchange = e => { S.settings.notify.morning = e.target.value || '08:00'; save(); };
  document.getElementById('setEvening').onchange = e => { S.settings.notify.evening = e.target.value || '22:00'; save(); };
  document.getElementById('toastUndo').onclick = undo;
  document.getElementById('testNotify').onclick = async () => {
    const LN = nativeLN(); if (!LN) return;
    let perm = await LN.checkPermissions();
    if (perm.display !== 'granted') perm = await LN.requestPermissions();
    if (perm.display !== 'granted') { alert('알림 권한이 꺼져 있어요. 휴대폰 설정 → 애플리케이션 → WaxP → 알림에서 켜 주세요.'); return; }
    const at = new Date(Date.now() + 5000);
    await LN.schedule({ notifications: [{ id: 1, title: 'WaxP 알림 테스트', body: '이렇게 아침·저녁 케어 알림이 와요.', schedule: { at: at.toISOString(), allowWhileIdle: true } }] });
    alert('5초 뒤에 테스트 알림이 와요.');
  };
  document.getElementById('exactNotify').onclick = async () => {
    const LN = nativeLN(); if (!LN) return;
    try {
      if (LN.changeExactNotificationSetting) await LN.changeExactNotificationSetting();
      else alert('휴대폰 설정 → 애플리케이션 → WaxP → 알람 및 리마인더를 허용해 주세요.');
    } catch { alert('휴대폰 설정 → 애플리케이션 → WaxP → 알람 및 리마인더를 허용해 주세요.'); }
    queueNotify();
  };
  document.getElementById('copyCodeBtn').onclick = async () => {
    const code = JSON.stringify(S);
    let ok = false;
    try { await navigator.clipboard.writeText(code); ok = true; } catch {}
    showCode(code, false);
    alert(ok ? '백업 코드를 복사했어요. 앱(또는 브라우저)에서 \'백업 코드 붙여넣기\'에 붙여넣으세요.' : '아래 코드를 길게 눌러 전체 선택 후 복사하세요.');
  };
  document.getElementById('pasteCodeBtn').onclick = async () => {
    let txt = '';
    try { txt = await navigator.clipboard.readText(); } catch {}
    showCode(txt || '', true);
    if (!txt) document.getElementById('codeBox').placeholder = '여기에 백업 코드를 붙여넣으세요';
  };
  document.getElementById('applyCodeBtn').onclick = () => {
    try { if (importData(JSON.parse(document.getElementById('codeBox').value))) { document.getElementById('codeBox').hidden = true; document.getElementById('applyCodeBtn').hidden = true; } }
    catch (err) { alert('불러오기 실패: ' + err.message); }
  };
  document.getElementById('addCand').onclick = () => {
    const v = document.getElementById('candDate').value; if (!v) return;
    if (v < todayKey()) { alert('오늘 이후 날짜를 골라 주세요.'); return; }
    if (!S.cands.includes(v)) S.cands.push(v); S.cands.sort(); save(); renderBooking();
  };

  document.getElementById('exportBtn').onclick = () => {
    if (nativeLN() || (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())) {
      document.getElementById('copyCodeBtn').click(); return;
    }
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `waxp-backup-${todayKey()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  document.getElementById('importFile').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    f.text().then(txt => {
      importData(JSON.parse(txt));
    }).catch(err => alert('불러오기 실패: ' + err.message)).finally(() => { e.target.value = ''; });
  };
  document.getElementById('resetBtn').onclick = () => {
    if (!confirm('모든 기록(왁싱·술자리·예약 체크)을 지울까요? 되돌릴 수 없어요.')) return;
    remember('모두 지웠어요'); S = fresh(); save(); scrubCache.clear(); renderAll();
  };
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { renderAll(); queueNotify(); } });
}

function switchTab(name) {
  document.querySelectorAll('.tab').forEach(s => s.classList.toggle('active', s.id === 'tab-' + name));
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  renderAll();
  window.scrollTo(0, 0);
}

function renderAll() {
  scrubCache.clear();
  const t = todayKey();
  document.getElementById('todayChip').textContent = fmtLong(t);
  renderSummary(); renderCalendar(); renderToday(); renderBooking(); renderSettings();
}

load(); applyTheme(); bindStatic(); renderAll(); queueNotify();
document.addEventListener('resume', () => { renderAll(); queueNotify(); });
// 테스트용 노출
window.__waxp = { careOf, stageOf, recommend, cycle, notifPlan, get S() { return S; }, renderAll };
})();
