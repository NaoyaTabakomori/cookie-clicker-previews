export const CLICK_YIELD = 1;

export const GENERATORS = {
  cursor: { label: '自動クリッカー', baseCost: 10, costGrowth: 1.15, cps: 0.1 },
  farm: { label: 'クッキー農場', baseCost: 100, costGrowth: 1.15, cps: 1 },
};

const SAVE_VERSION = 1;

export function createGameState() {
  return {
    version: SAVE_VERSION,
    cookies: 0,
    totalClicks: 0,
    generators: Object.fromEntries(Object.keys(GENERATORS).map((id) => [id, 0])),
    consentToLog: false,
    log: [],
  };
}

function withLog(nextState, previousState, event) {
  if (!previousState.consentToLog) return nextState;
  return { ...nextState, log: [...previousState.log, { ...event, at: Date.now() }] };
}

export function click(state) {
  return withLog(
    { ...state, cookies: state.cookies + CLICK_YIELD, totalClicks: state.totalClicks + 1 },
    state,
    { type: 'click' },
  );
}

export function generatorCost(generatorId, owned) {
  const def = GENERATORS[generatorId];
  if (!def) throw new Error(`Unknown generator: ${generatorId}`);
  return Math.ceil(def.baseCost * def.costGrowth ** owned);
}

export function buyGenerator(state, generatorId) {
  const def = GENERATORS[generatorId];
  if (!def) throw new Error(`Unknown generator: ${generatorId}`);
  const owned = state.generators[generatorId];
  const cost = generatorCost(generatorId, owned);
  if (state.cookies < cost) throw new Error('Not enough cookies to buy this generator');
  return withLog(
    {
      ...state,
      cookies: state.cookies - cost,
      generators: { ...state.generators, [generatorId]: owned + 1 },
    },
    state,
    { type: 'buy', generatorId, cost },
  );
}

export function cookiesPerSecond(state) {
  return Object.entries(state.generators).reduce(
    (total, [id, owned]) => total + owned * GENERATORS[id].cps,
    0,
  );
}

export function tick(state, deltaMs) {
  if (!Number.isFinite(deltaMs) || deltaMs < 0) {
    throw new Error('deltaMs must be a non-negative finite number');
  }
  const produced = cookiesPerSecond(state) * (deltaMs / 1000);
  return { ...state, cookies: state.cookies + produced };
}

export function reset() {
  return createGameState();
}

export function serialize(state) {
  return JSON.stringify(state);
}

export function deserialize(json) {
  const parsed = JSON.parse(json);
  if (parsed.version !== SAVE_VERSION) {
    throw new Error(`Unsupported save version: ${parsed.version}`);
  }
  if (!Number.isFinite(parsed.cookies) || parsed.cookies < 0) {
    throw new Error('Invalid save: cookies must be a non-negative finite number');
  }
  if (!Number.isFinite(parsed.totalClicks) || parsed.totalClicks < 0) {
    throw new Error('Invalid save: totalClicks must be a non-negative finite number');
  }
  for (const id of Object.keys(GENERATORS)) {
    const owned = parsed.generators?.[id];
    if (!Number.isInteger(owned) || owned < 0) {
      throw new Error(`Invalid save: generators.${id} must be a non-negative integer`);
    }
  }
  return parsed;
}
