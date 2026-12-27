/* Supply Route engine. Classic script, CommonJS, and Node ESM interop. */
(function () {
  'use strict';

  const GOODS = Object.freeze({
    produce: 'Fresh Produce', hardware: 'Hardware',
    textiles: 'Textiles', electronics: 'Electronics'
  });
  const TOWNS = Object.freeze({
    millbrook: { name: 'Millbrook', x: 100, y: 110, prices: [8, 24, 16, 21] },
    harborport: { name: 'Harborport', x: 350, y: 65, prices: [24, 17, 8, 19] },
    oakfield: { name: 'Oakfield', x: 110, y: 325, prices: [15, 8, 19, 25] },
    ironridge: { name: 'Ironridge', x: 350, y: 340, prices: [19, 16, 24, 8] },
    marketown: { name: 'Marketown', x: 225, y: 210, prices: [15, 15, 15, 15] }
  });
  const ROUTES = Object.freeze([
    { a: 'millbrook', b: 'marketown', days: 1, fuel: 18 },
    { a: 'harborport', b: 'marketown', days: 1, fuel: 20 },
    { a: 'oakfield', b: 'marketown', days: 1, fuel: 16 },
    { a: 'ironridge', b: 'marketown', days: 1, fuel: 22 },
    { a: 'millbrook', b: 'harborport', days: 2, fuel: 30 },
    { a: 'oakfield', b: 'ironridge', days: 2, fuel: 32 },
    { a: 'harborport', b: 'ironridge', days: 2, fuel: 36 }
  ]);
  const UPGRADES = Object.freeze({
    cargoRack: { name: 'Cargo Rack', costs: [250, 600, 1200], effects: ['+15 crates', '+20 crates', '+25 crates'] },
    fuelSaver: { name: 'Fuel Saver', costs: [200, 500, 1000], effects: ['0.85× fuel', '0.70× fuel', '0.55× fuel'] },
    turboVan: { name: 'Turbo Van', costs: [800], effects: ['−1 day on 2-day routes'] }
  });
  const basis = Symbol('cargo cost basis');
  const finance = Symbol('finance record');
  const CREDIT_LIMIT = 2000;
  const DAILY_RATE = 0.005;
  const ids = Object.keys(GOODS);
  const towns = Object.keys(TOWNS);
  const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const fail = error => ({ ok: false, error });
  const validQty = qty => Number.isSafeInteger(qty) && qty > 0;
  const routeId = r => [r.a, r.b].sort().join(':');
  const cargoUsed = state => ids.reduce((n, id) => n + state.cargo[id], 0);
  function attachRecords(state, costs, accounts) {
    Object.defineProperty(state, basis, { value: costs });
    Object.defineProperty(state, finance, { value: accounts });
    return state;
  }
  function record(state, category, label, amount) {
    const f = state[finance];
    if (!f) return;
    if (amount > 0) f.cashIn = round(f.cashIn + amount);
    if (amount < 0) f.cashOut = round(f.cashOut - amount);
    f.ledger.unshift({ day: state.day, category, label, amount, balance: state.cash });
    f.ledger.length = Math.min(f.ledger.length, 100);
  }
  function createInitialState() {
    const state = {
      day: 1, maxDays: 50, cash: 500, currentTown: 'millbrook', cargoCapacity: 20,
      cargo: { produce: 0, hardware: 0, textiles: 0, electronics: 0 },
      upgrades: { cargoRack: 0, fuelSaver: 0, turboVan: 0 },
      activeEvent: { type: 'festival', town: 'harborport', note: 'Local Festival boosts sell prices in Harborport.' },
      stats: { trips: 0, totalRevenue: 0, totalProfit: 0, bestTrade: 0 }, phase: 'playing'
    };
    return attachRecords(state, Object.fromEntries(ids.map(id => [id, 0])), {
      debt: 0, interestPaidOrAccrued: 0, cashIn: 0, cashOut: 0,
      ledger: [{ day: 1, category: 'opening', label: 'Starting capital', amount: 500, balance: 500 }]
    });
  }
  function resetGame() { return createInitialState(); }
  function getTownPrices(state, townId) {
    if (!own(TOWNS, townId)) return null;
    const event = state.activeEvent || {};
    return Object.fromEntries(ids.map((id, i) => {
      // Small deterministic daily changes keep prices reproducible.
      const variation = 1 + (((state.day * 3 + towns.indexOf(townId) * 3 + i * 5) % 7) - 3) / 100;
      const base = TOWNS[townId].prices[i] * variation;
      const buy = Math.max(1, Math.round(base * 1.05 * (event.type === 'surplus' && event.town === townId ? 0.75 : 1)));
      const sell = Math.max(1, Math.round(base * 0.72 * (event.type === 'festival' && event.town === townId ? 1.4 : 1)));
      return [id, { buy, sell }];
    }));
  }
  function getAvailableRoutes(state, townId) {
    if (!own(TOWNS, townId)) return [];
    const fuelFactor = [1, 0.85, 0.70, 0.55][state.upgrades.fuelSaver] || 1;
    const event = state.activeEvent || {};
    return ROUTES.filter(r => r.a === townId || r.b === townId).map(r => {
      const id = routeId(r);
      const days = Math.max(1, r.days - (state.upgrades.turboVan && r.days === 2 ? 1 : 0))
        + (event.type === 'roadworks' && event.route === id ? 1 : 0);
      const fuel = round(r.fuel * fuelFactor * (event.type === 'cheap_diesel' ? 0.7 : 1));
      return { id, from: townId, to: r.a === townId ? r.b : r.a, days, fuel };
    });
  }
  function buyCargo(state, goodId, qty) {
    if (state.phase !== 'playing') return fail('The run has ended.');
    if (!own(GOODS, goodId) || !validQty(qty)) return fail('Choose a valid good and quantity.');
    const price = getTownPrices(state, state.currentTown)[goodId].buy;
    const cost = round(price * qty);
    if (qty > state.cargoCapacity - cargoUsed(state)) return fail('Not enough cargo space.');
    if (cost > state.cash) return fail('Not enough cash.');
    if (!state[basis]) return fail('State has no cargo cost record. Start a new run.');
    state.cash = round(state.cash - cost);
    state.cargo[goodId] += qty;
    state[basis][goodId] = round(state[basis][goodId] + cost);
    record(state, 'purchase', 'Bought ' + qty + ' ' + GOODS[goodId], -cost);
    return { ok: true, cost };
  }
  function sellCargo(state, goodId, qty) {
    if (state.phase !== 'playing') return fail('The run has ended.');
    if (!own(GOODS, goodId) || !validQty(qty)) return fail('Choose a valid good and quantity.');
    if (qty > state.cargo[goodId]) return fail('Not enough cargo to sell.');
    if (!state[basis]) return fail('State has no cargo cost record. Start a new run.');
    const revenue = round(getTownPrices(state, state.currentTown)[goodId].sell * qty);
    const cost = qty === state.cargo[goodId] ? state[basis][goodId] : round(state[basis][goodId] * qty / state.cargo[goodId]);
    const profit = round(revenue - cost);
    state.cash = round(state.cash + revenue);
    state.cargo[goodId] -= qty;
    state[basis][goodId] = round(state[basis][goodId] - cost);
    state.stats.totalRevenue = round(state.stats.totalRevenue + revenue);
    state.stats.totalProfit = round(state.stats.totalProfit + profit);
    state.stats.bestTrade = Math.max(state.stats.bestTrade, profit);
    record(state, 'sale', 'Sold ' + qty + ' ' + GOODS[goodId], revenue);
    return { ok: true, revenue, profit };
  }
  function buyUpgrade(state, key) {
    if (state.phase !== 'playing') return fail('The run has ended.');
    if (state.currentTown !== 'marketown') return fail('Visit Marketown to buy upgrades.');
    if (!own(UPGRADES, key)) return fail('Unknown upgrade.');
    const tier = state.upgrades[key];
    const cost = UPGRADES[key].costs[tier];
    if (cost === undefined) return fail('Upgrade is already at its maximum tier.');
    if (state.cash < cost) return fail('Not enough cash.');
    state.cash = round(state.cash - cost);
    state.upgrades[key]++;
    if (key === 'cargoRack') state.cargoCapacity += [15, 20, 25][tier];
    record(state, 'upgrade', UPGRADES[key].name + ' upgrade', -cost);
    return { ok: true, cost };
  }
  function eventForDay(day) {
    const block = Math.floor((day - 1) / 3);
    const town = towns[(block * 3 + 1) % towns.length];
    switch (block % 4) {
      case 0: return { type: 'festival', town, note: 'Local Festival boosts sell prices in ' + TOWNS[town].name + '.' };
      case 1: {
        const route = ROUTES[block % ROUTES.length];
        return { type: 'roadworks', route: routeId(route), note: 'Roadworks add one day between ' + TOWNS[route.a].name + ' and ' + TOWNS[route.b].name + '.' };
      }
      case 2: return { type: 'cheap_diesel', note: 'Cheap Diesel cuts fuel costs by 30%.' };
      default: return { type: 'surplus', town, note: 'Surplus cuts buy prices by 25% in ' + TOWNS[town].name + '.' };
    }
  }
  function travelTo(state, targetTownId) {
    if (state.phase !== 'playing') return fail('The run has ended.');
    const route = getAvailableRoutes(state, state.currentTown).find(r => r.to === targetTownId);
    if (!route) return fail('Choose a connected town.');
    const paid = Math.min(state.cash, route.fuel);
    state.cash = round(state.cash - paid);
    record(state, 'fuel', 'Fuel to ' + TOWNS[targetTownId].name, -paid);
    const previousDay = state.day;
    state.day = Math.min(state.maxDays, state.day + route.days);
    state.currentTown = targetTownId;
    state.stats.trips++;
    state.activeEvent = eventForDay(state.day);
    const f = state[finance];
    if (f && f.debt > 0) {
      let interest = 0;
      for (let day = previousDay; day < state.day; day++) {
        const daily = round(f.debt * DAILY_RATE);
        f.debt = round(f.debt + daily);
        interest = round(interest + daily);
      }
      f.interestPaidOrAccrued = round(f.interestPaidOrAccrued + interest);
      if (interest) record(state, 'interest', 'Loan interest added to debt', 0);
    }
    if (state.day >= state.maxDays) state.phase = 'run_complete';
    return { ok: true, fuel: paid, days: route.days };
  }
  function getFinance(state) {
    const f = state[finance];
    if (!f) return null;
    const inventoryValue = round(ids.reduce((sum, id) => sum + state[basis][id], 0));
    return { ...f, ledger: f.ledger.map(entry => ({ ...entry })), creditLimit: CREDIT_LIMIT,
      dailyRate: DAILY_RATE, inventoryValue, netWorth: round(state.cash + inventoryValue - f.debt) };
  }
  function borrowCash(state, amount) {
    if (state.phase !== 'playing' || !state[finance]) return fail('The run is not active.');
    if (!validQty(amount) || amount > CREDIT_LIMIT - state[finance].debt) return fail('Amount exceeds available credit.');
    state[finance].debt = round(state[finance].debt + amount);
    state.cash = round(state.cash + amount);
    record(state, 'loan', 'Loan advance', amount);
    return { ok: true, amount };
  }
  function repayLoan(state, amount) {
    if (state.phase !== 'playing' || !state[finance]) return fail('The run is not active.');
    if (!Number.isFinite(amount) || amount <= 0 || amount > state.cash || amount > state[finance].debt)
      return fail('Repayment must fit your cash and outstanding debt.');
    amount = round(amount);
    if (!amount) return fail('Repayment is too small.');
    state[finance].debt = round(state[finance].debt - amount);
    state.cash = round(state.cash - amount);
    record(state, 'repayment', 'Loan repayment', -amount);
    return { ok: true, amount };
  }
  function serializeState(state) {
    if (!state[basis] || !state[finance]) throw new Error('Missing run records.');
    return JSON.stringify({ version: 1, state, costs: state[basis], accounts: state[finance] });
  }
  function restoreState(json) {
    const data = JSON.parse(json);
    const s = data && data.state, f = data && data.accounts;
    const nonnegative = n => Number.isFinite(n) && n >= 0;
    if (!data || data.version !== 1 || !s || !f || !data.costs ||
        !Number.isInteger(s.day) || s.day < 1 || s.day > 50 || s.maxDays !== 50 ||
        !own(TOWNS, s.currentTown) || !nonnegative(s.cash) ||
        !Number.isInteger(s.cargoCapacity) || !s.cargo || !s.upgrades || !s.stats ||
        !['playing', 'run_complete'].includes(s.phase) || !s.activeEvent ||
        typeof s.activeEvent.note !== 'string' || !Array.isArray(f.ledger) ||
        !nonnegative(f.debt) || !nonnegative(f.cashIn) || !nonnegative(f.cashOut) ||
        !nonnegative(f.interestPaidOrAccrued) ||
        ids.some(id => !Number.isInteger(s.cargo[id]) || s.cargo[id] < 0 || !nonnegative(data.costs[id])) ||
        Object.keys(UPGRADES).some(id => !Number.isInteger(s.upgrades[id]) || s.upgrades[id] < 0 || s.upgrades[id] > UPGRADES[id].costs.length) ||
        ['trips', 'totalRevenue', 'totalProfit', 'bestTrade'].some(id => !Number.isFinite(s.stats[id])) ||
        cargoUsed(s) > s.cargoCapacity) throw new Error('This saved run is invalid.');
    return attachRecords(s, data.costs, f);
  }
  const api = { GOODS, TOWNS, ROUTES, UPGRADES, createInitialState, resetGame, getTownPrices,
    getAvailableRoutes, cargoUsed, buyCargo, sellCargo, buyUpgrade, travelTo, getFinance,
    borrowCash, repayLoan, serializeState, restoreState };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
    // Explicit properties also enable Node's CommonJS named-export detection for ESM imports.
    module.exports.createInitialState = createInitialState;
    module.exports.resetGame = resetGame;
    module.exports.getTownPrices = getTownPrices;
    module.exports.getAvailableRoutes = getAvailableRoutes;
    module.exports.buyCargo = buyCargo;
    module.exports.sellCargo = sellCargo;
    module.exports.buyUpgrade = buyUpgrade;
    module.exports.travelTo = travelTo;
    module.exports.cargoUsed = cargoUsed;
    module.exports.getFinance = getFinance;
    module.exports.borrowCash = borrowCash;
    module.exports.repayLoan = repayLoan;
    module.exports.serializeState = serializeState;
    module.exports.restoreState = restoreState;
  }
  if (typeof window !== 'undefined') window.SupplyRouteEngine = api;
})();
