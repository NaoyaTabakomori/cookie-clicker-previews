import {
  createGameState, click, buyGenerator, cookiesPerSecond, tick,
  reset, serialize, deserialize, generatorCost, GENERATORS, synergyStatus,
  applyOfflineProgress, formatReturnReport, nextPurchaseSuggestion, formatPurchaseSuggestion,
} from './game-state.mjs';

const SAVE_KEY = 'cookie-clicker-sandbox:save';

function loadState() {
  const saved = localStorage.getItem(SAVE_KEY);
  if (!saved) return createGameState();
  try {
    return deserialize(saved);
  } catch {
    return createGameState();
  }
}

function saveState(state) {
  localStorage.setItem(SAVE_KEY, serialize(state));
}

let state = loadState();
let returnReportText = '';
{
  const { state: nextState, report } = applyOfflineProgress(state, Date.now());
  state = nextState;
  if (report.creditedMs > 0) {
    returnReportText = formatReturnReport(report);
  }
  saveState(state);
}

const cookiesEl = document.getElementById('cookies');
const cpsEl = document.getElementById('cps');
const generatorsEl = document.getElementById('generators');
const consentCheckbox = document.getElementById('consent-checkbox');
const synergiesEl = document.getElementById('synergies');
const returnReportEl = document.getElementById('return-report');
const suggestionEl = document.getElementById('purchase-suggestion');

function render() {
  cookiesEl.textContent = Math.floor(state.cookies);
  cpsEl.textContent = cookiesPerSecond(state).toFixed(1);
  consentCheckbox.checked = state.consentToLog;

  generatorsEl.innerHTML = '';
  for (const id of Object.keys(GENERATORS)) {
    const def = GENERATORS[id];
    const owned = state.generators[id];
    const cost = generatorCost(id, owned);
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${def.label} (所持: ${owned}, 価格: ${cost})`;
    button.disabled = state.cookies < cost;
    button.addEventListener('click', () => {
      state = buyGenerator(state, id);
      saveState(state);
      render();
    });
    generatorsEl.appendChild(button);
  }

  const statuses = synergyStatus(state);
  synergiesEl.innerHTML = '';
  statuses.forEach((s) => {
    const sourceLabel = GENERATORS[s.source].label;
    const targetLabel = GENERATORS[s.target].label;
    const div = document.createElement('div');
    div.className = 'synergy-item';
    div.textContent = `${sourceLabel}が${s.nextThresholdAt}台で${targetLabel}の生産量がさらに上昇します(現在の倍率: ${s.multiplier.toFixed(2)}倍、解禁状況: ${s.unlocked ? '解禁済み' : '未解禁'})`;
    synergiesEl.appendChild(div);
  });

  if (returnReportEl) {
    returnReportEl.textContent = returnReportText;
  }
  if (suggestionEl) {
    const suggestion = nextPurchaseSuggestion(state);
    suggestionEl.textContent = formatPurchaseSuggestion(suggestion);
  }
}

document.getElementById('click-button').addEventListener('click', () => {
  state = click(state);
  saveState(state);
  render();
});

document.getElementById('reset-button').addEventListener('click', () => {
  state = reset();
  returnReportText = '';
  saveState(state);
  render();
});

consentCheckbox.addEventListener('change', () => {
  state = { ...state, consentToLog: consentCheckbox.checked };
  saveState(state);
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
