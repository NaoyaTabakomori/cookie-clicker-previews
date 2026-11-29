import {
  createGameState, click, buyGenerator, cookiesPerSecond, tick,
  reset, serialize, deserialize, generatorCost, GENERATORS, synergyStatus,
  applyOfflineProgress, formatReturnReport, purchaseOptions, setTarget,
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

  const options = purchaseOptions(state);
  generatorsEl.innerHTML = '';
  for (const opt of options) {
    const row = document.createElement('div');
    row.className = 'generator-row';

    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${opt.label} (所持: ${opt.owned}, 価格: ${opt.cost})`;
    button.disabled = state.cookies < opt.cost;
    button.addEventListener('click', () => {
      state = buyGenerator(state, opt.generatorId);
      saveState(state);
      render();
    });
    row.appendChild(button);

    const info = document.createElement('span');
    info.className = 'generator-info';
    const etaText = opt.secondsUntilAffordable === null ? '計算不可' :
      opt.secondsUntilAffordable === 0 ? '購入可能' : `約${Math.ceil(opt.secondsUntilAffordable)}秒後に購入可能`;
    info.textContent = `購入直後の増分: 毎秒+${opt.deltaCps.toFixed(2)}枚, ${etaText}`;
    const funds = Math.min(100, Math.floor(state.cookies / opt.cost * 100));
    info.textContent += `。購入資金: ${Math.floor(state.cookies)} / ${opt.cost}枚 (${funds}%)`;
    const related = synergyStatus(state).filter(s => s.source === opt.generatorId || s.target === opt.generatorId);
    const relations = document.createElement('p');
    relations.className = 'generator-relations';
    relations.textContent = related.map(s => `${GENERATORS[s.source].label}: ${state.generators[s.source] ?? 0} / ${s.nextThresholdAt}台で${GENERATORS[s.target].label}を強化`).join('。');
    row.appendChild(info);
    row.appendChild(relations);

    const targetButton = document.createElement('button');
    targetButton.type = 'button';
    targetButton.className = 'target-button';
    targetButton.textContent = opt.isTarget ? '目標解除' : '目標に設定';
    targetButton.addEventListener('click', () => {
      state = setTarget(state, opt.isTarget ? null : opt.generatorId);
      saveState(state);
      render();
    });
    row.appendChild(targetButton);

    if (opt.isTarget) {
      row.classList.add('is-target');
    }

    generatorsEl.appendChild(row);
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
    suggestionEl.textContent = '上の一覧で各設備の価格・増分・待ち時間を比較し、自由に目標を選べます。';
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
