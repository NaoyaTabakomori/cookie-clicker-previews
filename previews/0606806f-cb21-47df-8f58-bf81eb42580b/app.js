import {
  createGameState, click, buyGenerator, cookiesPerSecond, tick,
  reset, serialize, deserialize, GENERATORS, synergyStatus,
  applyOfflineProgress, formatReturnReport, purchaseOptions, setTarget,
} from './game-state.mjs';

const SAVE_KEY = 'cookie-clicker-sandbox:save';
const LOG_LIMIT = 5000;
const enableLogging = value => ({ ...value, consentToLog: true, log: Array.isArray(value.log) ? value.log : [] });
function loadState() {
  try {
    const saved = localStorage.getItem(SAVE_KEY);
    return enableLogging(saved ? deserialize(saved) : createGameState());
  } catch { return enableLogging(createGameState()); }
}
function saveState(value) {
  if (value.log.length > LOG_LIMIT) value.log = value.log.slice(-LOG_LIMIT);
  localStorage.setItem(SAVE_KEY, serialize(value));
}
const setText = (element, value) => { if (element && element.textContent !== value) element.textContent = value; };
function number(value, digits = 0) {
  return new Intl.NumberFormat('ja-JP', {
    notation: Math.abs(value) >= 10000 ? 'compact' : 'standard',
    maximumFractionDigits: Math.abs(value) >= 10000 ? 2 : digits,
  }).format(value);
}
function numeric(element, value, digits = 0, suffix = '') {
  setText(element, number(value, digits) + suffix);
  if (element) element.title = String(value) + suffix;
}
let state = loadState();
const settled = applyOfflineProgress(state, Date.now());
state = settled.state;
let returnReportText = settled.report.creditedMs > 0 ? formatReturnReport(settled.report) : '';
saveState(state);

const cookiesEl = document.getElementById('cookies');
const cpsEl = document.getElementById('cps');
const generatorsEl = document.getElementById('generators');
const synergiesEl = document.getElementById('synergies');
const returnReportEl = document.getElementById('return-report');
const suggestionEl = document.getElementById('purchase-suggestion');
function node(tag, className, text = '') {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}
function metric(parent, label) {
  const wrapper = node('div', 'generator-metric');
  wrapper.appendChild(node('span', 'metric-label', label));
  const value = node('span', 'metric-value');
  wrapper.appendChild(value);
  if (parent) parent.appendChild(wrapper);
  return value;
}
// Build a relation row with a fixed structure: equipment names never wrap into
// the numeric progress area, and the progress area is a fixed-width, single
// line element so digit-count changes (e.g. 9->10, 99->100) never alter row
// height or push later cards up/down.
function relationRow(parent) {
  const row = node('p', 'generator-relation');
  const text = node('span', 'relation-text');
  const progress = node('span', 'relation-progress');
  row.appendChild(text);
  row.appendChild(progress);
  if (parent) parent.appendChild(row);
  return { row, text, progress };
}
// Keep cards, buttons and listeners for the entire page lifetime.
const cards = new Map();
for (const [id, def] of Object.entries(GENERATORS)) {
  if (!generatorsEl) continue;
  const row = node('article', 'generator-row');
  row.dataset.generator = id;
  row.appendChild(node('h2', 'generator-name', def.label));
  const metrics = node('div', 'generator-metrics');
  const owned = metric(metrics, '所持');
  const cost = metric(metrics, '価格');
  const gain = metric(metrics, '購入後の増分');
  const eta = metric(metrics, '購入まで');
  const funds = metric(metrics, '購入資金');
  row.appendChild(metrics);
  const relations = node('div', 'generator-relations');
  const related = synergyStatus(state).filter(s => s.source === id || s.target === id);
  const relationNodes = related.map(s => {
    const r = relationRow(relations);
    return { source: s.source, target: s.target, text: r.text, progress: r.progress };
  });
  row.appendChild(relations);
  const buy = node('button', 'generator-buy', '購入する');
  buy.type = 'button';
  buy.setAttribute('aria-label', `${def.label}を購入する`);
  buy.addEventListener('click', () => {
    if (buy.getAttribute('aria-disabled') === 'true') return;
    try {
      state = buyGenerator(state, id);
      saveState(state);
      render();
    } catch {
      // insufficient funds at click time: no purchase
    }
  });
  const target = node('button', 'target-button', '目標に設定');
  target.type = 'button';
  target.addEventListener('click', () => {
    const selected = state.targetGenerator === id ? null : id;
    state = setTarget(state, selected);
    state = { ...state, log: [...state.log, { type: 'target', generatorId: selected, at: Date.now() }] };
    saveState(state);
    render();
  });
  row.appendChild(buy);
  row.appendChild(target);
  generatorsEl.appendChild(row);
  cards.set(id, { row, owned, cost, gain, eta, funds, relationNodes, buy, target });
}
// Single-instance touch-tap guard: prevents the native double-tap-to-zoom
// default action on a quick (<=350ms) small-movement (<=10px) second
// single-finger touchend on the same purchase row, without blocking the
// resulting click/purchase, pinch gestures, scrolling, or keyboard input.
// Registered once at init on document with capture + non-passive so that
// retargeting to a parent row (e.g. due to disabled state) is still matched
// via closest('.generator-row').
const lastTapByRow = new Map();
document.addEventListener('touchstart', (e) => {
  if (e.touches && e.touches.length > 1) {
    // Entering multi-touch/pinch cancels any pending single-tap sequence.
    lastTapByRow.clear();
  }
}, { capture: true, passive: true });
document.addEventListener('touchend', (e) => {
  if (!e.changedTouches || e.changedTouches.length !== 1) return;
  if (e.touches && e.touches.length > 0) return; // other fingers still down: part of a multi-touch/pinch gesture
  const target = e.target;
  const row = target && target.closest ? target.closest('.generator-row') : null;
  if (!row) return;
  const buyBtn = row.querySelector('.generator-buy');
  if (!buyBtn) return;
  // The tap only counts as buy-related if it directly hit the buy button, or
  // (due to aria-disabled pointer-events retargeting) hit the row itself.
  // Taps on other row elements (e.g. the target button) are left untouched.
  const hitBuy = target === buyBtn || (target.closest && target.closest('.generator-buy') === buyBtn) || target === row;
  if (!hitBuy) return;
  const key = row.dataset.generator;
  if (!key) return;
  const touch = e.changedTouches[0];
  const now = Date.now();
  const prev = lastTapByRow.get(key);
  lastTapByRow.set(key, { time: now, x: touch.clientX, y: touch.clientY });
  if (prev) {
    const dt = now - prev.time;
    const dx = touch.clientX - prev.x;
    const dy = touch.clientY - prev.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dt <= 350 && dist <= 10) {
      e.preventDefault();
      if (buyBtn.getAttribute('aria-disabled') !== 'true') {
        buyBtn.click();
      }
    }
  }
}, { capture: true, passive: false });

const synergyNodes = synergyStatus(state).map(status => {
  const r = relationRow(synergiesEl);
  r.row.classList.add('synergy-item');
  return { source: status.source, target: status.target, text: r.text, progress: r.progress };
});
let lastEquipment = '';
function render() {
  if (cookiesEl) numeric(cookiesEl, Math.floor(state.cookies));
  if (cpsEl) numeric(cpsEl, cookiesPerSecond(state), 1);
  if (!generatorsEl) return;
  for (const opt of purchaseOptions(state)) {
    const card = cards.get(opt.generatorId);
    if (card) {
      numeric(card.owned, opt.owned, 0, '台');
      numeric(card.cost, opt.cost, 0, '枚');
      numeric(card.gain, opt.deltaCps, 2, '枚/秒');
      const eta = opt.secondsUntilAffordable;
      const wait = eta === null ? 'まずクリック' : eta === 0 ? '購入可能' : `${number(Math.ceil(eta))}秒`;
      setText(card.eta, wait);
      setText(card.funds, `${Math.min(100, Math.floor(state.cookies / opt.cost * 100))}%`);
      const affordable = state.cookies >= opt.cost;
      card.buy.disabled = false;
      card.buy.setAttribute('aria-disabled', String(!affordable));
      card.buy.classList.toggle('is-disabled', !affordable);
      if (!affordable) {
        card.buy.style.backgroundColor = '#cccccc';
        card.buy.style.color = '#666666';
        card.buy.style.borderColor = '#999999';
        card.buy.style.cursor = 'not-allowed';
        card.buy.style.opacity = '1';
      } else {
        card.buy.style.backgroundColor = '#2a6df5';
        card.buy.style.color = '#ffffff';
        card.buy.style.borderColor = '#1a4fc0';
        card.buy.style.cursor = 'pointer';
        card.buy.style.opacity = '1';
      }
      card.row.classList.toggle('is-target', opt.isTarget);
      card.target.setAttribute('aria-pressed', String(opt.isTarget));
      card.target.setAttribute('aria-label', `${GENERATORS[opt.generatorId].label}の目標を${opt.isTarget ? '解除' : '設定'}`);
      setText(card.target, opt.isTarget ? '目標解除' : '目標に設定');
    }
  }
  const equipment = JSON.stringify(state.generators);
  if (equipment !== lastEquipment) {
    const statuses = synergyStatus(state);
    for (const card of cards.values()) {
      for (const relation of card.relationNodes) {
        const s = statuses.find(x => x.source === relation.source && x.target === relation.target);
        if (s) {
          setText(relation.text, `${GENERATORS[s.source].label}→${GENERATORS[s.target].label}強化:`);
          setText(relation.progress, `${number(state.generators[s.source] ?? 0)}/${number(s.nextThresholdAt)}台`);
        }
      }
    }
    for (const entry of synergyNodes) {
      const s = statuses.find(x => x.source === entry.source && x.target === entry.target);
      if (s) {
        setText(entry.text, `${GENERATORS[s.source].label}→${GENERATORS[s.target].label}(${number(s.multiplier, 2)}倍):`);
        setText(entry.progress, `${number(s.nextThresholdAt)}台で強化`);
      }
    }
    lastEquipment = equipment;
  }
  setText(returnReportEl, returnReportText);
  setText(suggestionEl, '設備の価格・増分・組み合わせを比べて、自由に目標を選べます。');
}
document.getElementById('click-button').addEventListener('click', () => {
  state = click(state);
  saveState(state);
  render();
});
document.getElementById('reset-button').addEventListener('click', () => {
  state = enableLogging(reset());
  returnReportText = '';
  saveState(state);
  render();
});
let lastTick = performance.now();
setInterval(() => {
  const now = performance.now();
  state = tick(state, now - lastTick);
  lastTick = now;
  state = { ...state, lastSavedAt: Math.max(state.lastSavedAt ?? 0, Date.now()) };
  saveState(state);
  render();
}, 200);
render();
