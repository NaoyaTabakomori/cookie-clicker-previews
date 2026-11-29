import {
  createGameState, click, buyGenerator, cookiesPerSecond, tick,
  reset, serialize, deserialize, generatorCost, GENERATORS, synergyStatus, SYNERGIES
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

const cookiesEl = document.getElementById('cookies');
const cpsEl = document.getElementById('cps');
const generatorsEl = document.getElementById('generators');
const consentCheckbox = document.getElementById('consent-checkbox');
const synergiesEl = document.getElementById('synergies');

function render() {
  cookiesEl.textContent = Math.floor(state.cookies);
  cpsEl.textContent = cookiesPerSecond(state).toFixed(1);
  consentCheckbox.checked = state.consentToLog;
  // Render generators controls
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
  // Render synergy status to UI
  const statuses = synergyStatus(state);
  synergiesEl.innerHTML = '';
  statuses.forEach((s) => {
    const div = document.createElement('div');
    div.className = 'synergy-item';
    div.textContent = `Source ${s.source} -> Target ${s.target}: tier ${s.tier} (unlocked: ${s.unlocked ? 'yes' : 'no'}), next at ${s.nextThresholdAt}, multiplier ${s.multiplier.toFixed(3)}`;
    synergiesEl.appendChild(div);
  });
}

document.getElementById('click-button').addEventListener('click', () => {
  state = click(state);
  saveState(state);
  render();
});

document.getElementById('reset-button').addEventListener('click', () => {
  state = reset();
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
  saveState(state);
  render();
}, 200);

render();
