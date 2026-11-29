export const CLICK_YIELD = 1;

export const GENERATORS = {
  cursor: { label: '自動クリッカー', baseCost: 10, costGrowth: 1.15, cps: 0.1 },
  farm: { label: 'クッキー農場', baseCost: 100, costGrowth: 1.15, cps: 1 },
};

// Threshold-based synergistic bonuses between generators. New: SYNERGIES and synergyStatus
export const SYNERGIES = [
  // When cursor owned reaches threshold, farm gains a bonus per tier on its cps
  { source: 'cursor', target: 'farm', threshold: 10, bonusPerTier: 0.2 }
];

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
  // Compute multipliers from SYNERGIES for each target
  let total = 0;
  for (const [id, owned] of Object.entries(state.generators)) {
    // base cps for this generator
    const base = GENERATORS[id].cps * owned;
    // compute multiplier for this target due to all synergies
    let multiplier = 1;
    for (const s of SYNERGIES) {
      if (s.target === id) {
        const sourceOwned = state.generators[s.source] ?? 0;
        const tier = Math.floor(sourceOwned / s.threshold);
        multiplier += tier * s.bonusPerTier;
      }
    }
    total += base * multiplier;
  }
  return total;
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

// New helper: provide synergy status for UI (and tests)
export function synergyStatus(state) {
  const results = SYNERGIES.map((s) => {
    const owned = state.generators[s.source] ?? 0;
    const tier = Math.floor(owned / s.threshold);
    const unlocked = tier >= 1;
    const nextThresholdAt = (tier + 1) * s.threshold;
    const multiplier = 1 + tier * s.bonusPerTier;
    return {
      source: s.source,
      target: s.target,
      owned,
      threshold: s.threshold,
      bonusPerTier: s.bonusPerTier,
      tier,
      unlocked,
      nextThresholdAt,
      multiplier,
    };
  });
  return results;
}
