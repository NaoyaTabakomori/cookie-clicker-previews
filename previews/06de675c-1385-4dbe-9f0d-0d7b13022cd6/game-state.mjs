export const CLICK_YIELD = 1;

export const GENERATORS = {
  cursor: { label: '自動クリッカー', baseCost: 10, costGrowth: 1.15, cps: 0.1 },
  farm: { label: 'クッキー農場', baseCost: 100, costGrowth: 1.15, cps: 1 },
};

export const SYNERGIES = [
  { source: 'cursor', target: 'farm', threshold: 10, bonusPerTier: 0.2 }
];

export const MAX_OFFLINE_MS = 24 * 60 * 60 * 1000;

const SAVE_VERSION = 1;

export function createGameState() {
  return {
    version: SAVE_VERSION,
    cookies: 0,
    totalClicks: 0,
    generators: Object.fromEntries(Object.keys(GENERATORS).map((id) => [id, 0])),
    consentToLog: false,
    log: [],
    lastSavedAt: null,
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
  let total = 0;
  for (const [id, owned] of Object.entries(state.generators)) {
    const base = GENERATORS[id].cps * owned;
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
  if (!('lastSavedAt' in parsed)) {
    parsed.lastSavedAt = null;
  } else if (parsed.lastSavedAt !== null && !Number.isFinite(parsed.lastSavedAt)) {
    throw new Error('Invalid save: lastSavedAt must be null or a finite number');
  }
  return parsed;
}

export function synergyStatus(state) {
  return SYNERGIES.map((s) => {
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
}

export function applyOfflineProgress(state, nowMs) {
  const cps = cookiesPerSecond(state);
  const lastSavedAt = state.lastSavedAt;

  if (lastSavedAt === null || lastSavedAt === undefined) {
    const report = { awayMs: 0, creditedMs: 0, earnedCookies: 0, cps };
    return { state: { ...state, lastSavedAt: nowMs }, report };
  }

  if (nowMs < lastSavedAt) {
    const report = { awayMs: 0, creditedMs: 0, earnedCookies: 0, cps };
    return { state: { ...state }, report };
  }

  const awayMs = nowMs - lastSavedAt;
  const creditedMs = Math.min(awayMs, MAX_OFFLINE_MS);
  const earnedCookies = cps * (creditedMs / 1000);

  const report = { awayMs, creditedMs, earnedCookies, cps };
  return {
    state: { ...state, cookies: state.cookies + earnedCookies, lastSavedAt: nowMs },
    report,
  };
}

function formatHoursMinutes(ms) {
  const totalMinutes = Math.floor(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) return `${hours}時間${minutes}分`;
  return `${minutes}分`;
}

export function formatReturnReport(report) {
  const away = formatHoursMinutes(report.awayMs);
  const credited = formatHoursMinutes(report.creditedMs);
  const earned = Math.floor(report.earnedCookies);
  const cps = Number.isFinite(report.cps) ? report.cps.toFixed(1) : '0.0';
  return `お帰りなさい。不在時間は約${away}でした。そのうち${credited}分の生産を精算し、${earned}枚のクッキーを獲得しました。現在の生産速度は毎秒${cps}枚です。`;
}

export function nextPurchaseSuggestion(state) {
  const cps = cookiesPerSecond(state);
  let best = null;
  for (const id of Object.keys(GENERATORS)) {
    const owned = state.generators[id] ?? 0;
    const cost = generatorCost(id, owned);
    const shortfall = Math.max(0, cost - state.cookies);
    let secondsUntilAffordable;
    if (shortfall === 0) {
      secondsUntilAffordable = 0;
    } else if (cps > 0) {
      secondsUntilAffordable = shortfall / cps;
    } else {
      secondsUntilAffordable = null;
    }
    const candidate = { generatorId: id, label: GENERATORS[id].label, cost, owned, secondsUntilAffordable };
    if (best === null) {
      best = candidate;
      continue;
    }
    const bestVal = best.secondsUntilAffordable;
    const candVal = candidate.secondsUntilAffordable;
    if (candVal === null && bestVal === null) continue;
    if (candVal === null) continue;
    if (bestVal === null || candVal < bestVal) {
      best = candidate;
    }
  }
  return best;
}

export function formatPurchaseSuggestion(suggestion) {
  if (!suggestion) {
    return '現在購入できる設備はありません。';
  }
  if (suggestion.secondsUntilAffordable === 0) {
    return `${suggestion.label}は今すぐ購入できます(価格: ${suggestion.cost}枚)。`;
  }
  if (suggestion.secondsUntilAffordable === null) {
    return `${suggestion.label}の購入まで(価格: ${suggestion.cost}枚)の見込みは生産速度が0のため計算できません。`;
  }
  const seconds = Math.ceil(suggestion.secondsUntilAffordable);
  return `${suggestion.label}まであと約${seconds}秒で購入できる見込みです(価格: ${suggestion.cost}枚)。`;
}
