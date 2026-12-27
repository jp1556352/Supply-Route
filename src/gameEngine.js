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
  const ids = Object.keys(GOODS);
  const towns = Object.keys(TOWNS);
  const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const fail = error => ({ ok: false, error });
  const validQty = qty => Number.isSafeInteger(qty) && qty > 0;
  const routeId = r => [r.a, r.b].sort().join(':');
  const cargoUsed = state => ids.reduce((n, id) => n + state.cargo[id], 0);
  function createInitialState() {
    const state = {
      day: 1, maxDays: 50, cash: 500, currentTown: 'millbrook', cargoCapacity: 20,
      cargo: { produce: 0, hardware: 0, textiles: 0, electronics: 0 },
      upgrades: { cargoRack: 0, fuelSaver: 0, turboVan: 0 },
      activeEvent: { type: 'festival', town: 'harborport', note: 'Local Festival boosts sell prices in Harborport.' },
      stats: { trips: 0, totalRevenue: 0, totalProfit: 0, bestTrade: 0 }, phase: 'playing'
    };
    Object.defineProperty(state, basis, { value: Object.fromEntries(ids.map(id => [id, 0])) });
    return state;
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
    state.day = Math.min(state.maxDays, state.day + route.days);
    state.currentTown = targetTownId;
    state.stats.trips++;
    state.activeEvent = eventForDay(state.day);
    if (state.day >= state.maxDays) state.phase = 'run_complete';
    return { ok: true, fuel: paid, days: route.days };
  }
  const api = { GOODS, TOWNS, ROUTES, UPGRADES, createInitialState, resetGame, getTownPrices,
    getAvailableRoutes, cargoUsed, buyCargo, sellCargo, buyUpgrade, travelTo };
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
  }
  if (typeof window !== 'undefined') window.SupplyRouteEngine = api;
})();
