/* Supply Route browser interface. Requires gameEngine.js. */
(function () {
  'use strict';
  const E = window.SupplyRouteEngine;
  let state = E.createInitialState();
  let selected = null;
  const el = id => document.getElementById(id);
  const money = n => '£' + n.toLocaleString('en-GB', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
  const townName = id => E.TOWNS[id].name;
  const finished = () => state.phase !== 'playing';
  const disabled = condition => condition ? ' disabled' : '';
  const routesHere = () => E.getAvailableRoutes(state, state.currentTown);

  function renderStatus() {
    const metrics = [
      ['Day', state.day + ' <em>/ ' + state.maxDays + '</em>'],
      ['Cash', money(state.cash)],
      ['Current town', townName(state.currentTown)],
      ['Cargo', E.cargoUsed(state) + ' <em>/ ' + state.cargoCapacity + '</em>']
    ];
    el('status').innerHTML = metrics.map(([label, value]) =>
      '<div class="metric"><small>' + label + '</small><strong>' + value + '</strong></div>').join('');
    el('progress-fill').style.width = ((state.day - 1) / (state.maxDays - 1) * 100) + '%';
    el('event-note').textContent = state.activeEvent.note;
  }
  function renderMap() {
    const available = routesHere();
    const roads = E.ROUTES.map(r => {
      const a = E.TOWNS[r.a], b = E.TOWNS[r.b];
      const dest = r.a === state.currentTown ? r.b : r.b === state.currentTown ? r.a : null;
      const active = Boolean(dest) && !finished();
      const line = 'x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"';
      return '<g' + (active ? ' data-town="' + dest + '"' : '') + '><line ' + line +
        ' class="map-route' + (active ? ' available' : '') + '"/>' +
        (active ? '<line ' + line + ' class="route-hit"/>' : '') + '</g>';
    }).join('');
    const nodes = Object.entries(E.TOWNS).map(([id, t]) => {
      const current = id === state.currentTown;
      const reachable = !finished() && available.some(r => r.to === id);
      return '<g class="map-town' + (current ? ' current' : '') + (reachable ? ' reachable' : '') + '"' +
        (reachable ? ' data-town="' + id + '" role="button" tabindex="0" aria-label="Select route to ' + t.name + '"' : '') +
        '><circle cx="' + t.x + '" cy="' + t.y + '" r="' + (current ? 12 : 9) + '"/>' +
        '<text x="' + t.x + '" y="' + (t.y + 27) + '" text-anchor="middle">' + t.name + '</text></g>';
    }).join('');
    el('route-map').innerHTML =
      '<defs><pattern id="map-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#d5e2d7" stroke-width="1"/></pattern></defs>' +
      '<rect width="450" height="405" fill="url(#map-grid)"/>' +
      '<g fill="none" stroke="#c6d9ca" stroke-width="1.5" opacity=".8">' +
      '<path d="M-10 51 Q60 4 119 34 T235 22 T340 8 T465 30"/><path d="M-10 66 Q60 19 119 49 T235 37 T340 23 T465 45"/>' +
      '<path d="M-20 360 Q35 310 69 365 T172 392 T268 370 T375 394 T470 352"/>' +
      '<path d="M-20 375 Q35 325 69 380 T172 407 T268 385 T375 409 T470 367"/></g>' +
      '<path d="M273 -10 Q245 44 271 96 T269 184 T287 257 T266 324 T287 420" fill="none" stroke="#c5dfe0" stroke-width="17" opacity=".85"/>' +
      roads + nodes;
    el('routes').innerHTML = '<h3>Connected towns</h3>' + (finished() ? '<p class="sub">This run is complete.</p>' :
      available.map(r => '<button class="route-btn' + (selected === r.to ? ' selected' : '') +
        '" data-town="' + r.to + '" aria-pressed="' + (selected === r.to) + '"><b>' + townName(r.to) +
        '</b><small>' + r.days + (r.days === 1 ? ' day' : ' days') + ' · ' + money(r.fuel) + ' fuel</small></button>').join('') +
      renderTravelDetail(available));
  }
  function renderTravelDetail(routes) {
    const r = routes.find(route => route.to === selected);
    if (!r) return '';
    const extra = state.cash < r.fuel ? ' Fuel payment limited to your cash.' : '';
    return '<div class="travel-detail"><span>Arrive in ' + townName(r.to) + ' on day ' +
      Math.min(state.maxDays, state.day + r.days) + '.' + extra + '</span>' +
      '<button class="primary" data-action="travel">Travel →</button></div>';
  }
  function quickButtons(id, side, max) {
    return '<div class="quick">' + [1, 5, 'max'].map(q => {
      const amount = q === 'max' ? max : q;
      return '<button data-action="' + side + '" data-good="' + id + '" data-qty="' + amount +
        '" aria-label="' + side + ' ' + amount + ' ' + E.GOODS[id] + '"' +
        disabled(finished() || amount < 1 || amount > max) + '>' + (q === 'max' ? 'Max' : '+' + q) + '</button>';
    }).join('') + '</div>';
  }
  function renderMarket() {
    const prices = E.getTownPrices(state, state.currentTown);
    const free = state.cargoCapacity - E.cargoUsed(state);
    el('market-title').textContent = townName(state.currentTown) + ' market';
    el('market-body').innerHTML = Object.entries(E.GOODS).map(([id, name]) => {
      const max = Math.min(free, Math.floor(state.cash / prices[id].buy));
      return '<tr><td>' + name + '<span class="owned">On board: ' + state.cargo[id] +
        '</span></td><td><span class="price">' + money(prices[id].buy) + '</span>' + quickButtons(id, 'buy', max) +
        '</td><td><span class="price">' + money(prices[id].sell) + '</span>' + quickButtons(id, 'sell', state.cargo[id]) + '</td></tr>';
    }).join('');
  }
  function renderUpgrades() {
    const atShop = state.currentTown === 'marketown';
    el('upgrade-note').textContent = atShop ? 'Marketown workshop is open.' : 'Visit Marketown to purchase upgrades.';
    el('upgrade-list').innerHTML = Object.entries(E.UPGRADES).map(([id, u]) => {
      const tier = state.upgrades[id], cost = u.costs[tier], max = cost === undefined;
      const effect = max ? u.effects[u.effects.length - 1] : u.effects[tier];
      const current = id === 'cargoRack' ? state.cargoCapacity + ' crates'
        : id === 'fuelSaver' ? [1, 0.85, 0.70, 0.55][tier] + '× fuel'
        : tier ? 'Active' : 'Inactive';
      return '<div class="upgrade"><div><b>' + u.name + '</b><small>Tier ' + tier + '/' + u.costs.length +
        ' · ' + current + (max ? ' · Max tier' : ' · Next: ' + effect) + '</small></div><button class="upgrade-btn" data-action="upgrade" data-key="' + id +
        '"' + disabled(finished() || !atShop || max || state.cash < cost) + '>' + (max ? 'Maxed' : 'Buy ' + money(cost)) + '</button></div>';
    }).join('');
  }
  function renderSummary() {
    const summary = el('summary');
    summary.hidden = !finished();
    if (!finished()) { summary.innerHTML = ''; return; }
    const entries = [
      ['Final cash', money(state.cash)], ['Total profit', money(state.stats.totalProfit)],
      ['Trips completed', state.stats.trips], ['Best single trade', money(state.stats.bestTrade)],
      ['Upgrades unlocked', Object.values(state.upgrades).reduce((a, b) => a + b, 0)]
    ];
    summary.innerHTML = '<div class="eyebrow">Day 50 · Run complete</div><h2>Run summary</h2>' +
      '<div class="summary-grid">' + entries.map(([label, value]) =>
        '<div><small>' + label + '</small><strong>' + value + '</strong></div>').join('') +
      '</div><button class="primary" data-action="reset">Play Again</button>';
  }
  function render() {
    renderStatus(); renderMap(); renderMarket(); renderUpgrades(); renderSummary();
  }
  function message(text, error) {
    el('notice').textContent = text;
    el('notice').classList.toggle('error', Boolean(error));
  }
  function selectTown(id) {
    if (finished() || !routesHere().some(r => r.to === id)) return;
    selected = id;
    renderMap();
    message('Route selected: ' + townName(id) + '. Review the trip before travelling.');
  }
  document.addEventListener('click', event => {
    const target = event.target.closest('[data-action], [data-town]');
    if (!target || target.hasAttribute('disabled')) return;
    if (target.dataset.town) { selectTown(target.dataset.town); return; }
    const action = target.dataset.action;
    let result, text;
    if (action === 'buy' || action === 'sell') {
      const id = target.dataset.good, qty = Number(target.dataset.qty);
      result = action === 'buy' ? E.buyCargo(state, id, qty) : E.sellCargo(state, id, qty);
      text = action === 'buy' ? 'Bought ' + qty + ' ' + E.GOODS[id] + ' for ' + money(result.cost || 0) + '.'
        : 'Sold ' + qty + ' ' + E.GOODS[id] + ' for ' + money(result.revenue || 0) + '.';
    } else if (action === 'upgrade') {
      result = E.buyUpgrade(state, target.dataset.key);
      text = 'Upgrade installed for ' + money(result.cost || 0) + '.';
    } else if (action === 'travel') {
      result = E.travelTo(state, selected);
      text = 'Arrived in ' + townName(state.currentTown) + '. Fuel paid ' + money(result.fuel || 0) + '.';
      if (result.ok) selected = null;
    } else if (action === 'reset') {
      state = E.resetGame(); selected = null; render();
      message('New run started in Millbrook.');
      return;
    } else return;
    render();
    message(result.ok ? text : result.error, !result.ok);
    if (finished()) el('summary').scrollIntoView({ block: 'nearest' });
  });
  document.addEventListener('keydown', event => {
    const target = event.target.closest('g[data-town]');
    if (target && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault(); selectTown(target.dataset.town);
    }
  });
  render();
})();
