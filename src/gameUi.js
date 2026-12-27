/* Supply Route browser interface. Requires gameEngine.js. */
(function () {
  'use strict';
  const E = window.SupplyRouteEngine;
  let state = E.createInitialState();
  let selected = null;
  let lastJourney = null;
  let section = 'dispatch';
  let session = null;
  let locked = false;
  let saveQueue = Promise.resolve();
  const el = id => document.getElementById(id);
  const money = n => '£' + n.toLocaleString('en-GB', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
  const townName = id => E.TOWNS[id].name;
  const finished = () => state.phase !== 'playing';
  const disabled = condition => condition ? ' disabled' : '';
  const routesHere = () => E.getAvailableRoutes(state, state.currentTown);
  const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  function setLocked(value) {
    locked = value;
    document.body.classList.toggle('busy', value);
  }
  function showSection(id) {
    if (!['dispatch', 'vehicle', 'finance', 'player'].includes(id)) return;
    section = id;
    for (const name of ['dispatch', 'vehicle', 'finance', 'player']) el(name).hidden = name !== id;
    document.querySelectorAll('[data-section]').forEach(button => {
      if (button.dataset.section === id) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
  }
  function queueSave() {
    if (!session) return;
    const current = session, snapshot = E.serializeState(state);
    el('save-status').textContent = 'Saving locally…';
    saveQueue = saveQueue.then(() => window.SupplyRouteAccounts.save(current, snapshot))
      .then(() => { if (session === current) el('save-status').textContent = 'Progress saved on this device.'; })
      .catch(() => { if (session === current) el('save-status').textContent = 'Save failed. Check browser storage permissions.'; });
  }
  function renderAccount() {
    el('account-form').hidden = Boolean(session);
    el('signed-in').hidden = !session;
    el('player-tab').textContent = session ? 'Player · ' + session.name : 'Player login';
    if (session) el('signed-name').textContent = 'Signed in locally as ' + session.name + '.';
  }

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
  function setTrackerProgress(value) {
    const percent = Math.max(0, Math.min(100, value));
    el('tracker-van').style.left = percent + '%';
    el('road-fill').style.width = percent + '%';
    el('tracker-progress-fill').style.width = percent + '%';
    el('tracker-progress').setAttribute('aria-valuenow', String(Math.round(percent)));
  }
  function renderTracker(moving = false) {
    const route = routesHere().find(r => r.to === selected);
    const journey = route || (!selected && lastJourney && lastJourney.to === state.currentTown ? lastJourney : null);
    const arrived = !route && Boolean(journey);
    el('tracker-state').textContent = moving ? 'In transit' : route ? 'Route planned' : arrived ? 'Arrived' : 'Parked';
    el('tracker-from').textContent = journey ? townName(journey.from) : townName(state.currentTown);
    el('tracker-to').textContent = journey ? townName(journey.to) : 'Choose a destination';
    el('road-end').hidden = !journey;
    el('tracker-detail').textContent = journey
      ? journey.days + (journey.days === 1 ? ' day' : ' days') + ' · ' + money(journey.fuel) + ' fuel'
      : 'Select a connected town on the map to preview the journey.';
    setTrackerProgress(arrived ? 100 : 0);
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
      roads + nodes + truckMarker(E.TOWNS[state.currentTown].x, E.TOWNS[state.currentTown].y - 25);
    el('routes').innerHTML = '<h3>Connected towns</h3>' + (finished() ? '<p class="sub">This run is complete.</p>' :
      available.map(r => '<button class="route-btn' + (selected === r.to ? ' selected' : '') +
        '" data-town="' + r.to + '" aria-pressed="' + (selected === r.to) + '"><b>' + townName(r.to) +
        '</b><small>' + r.days + (r.days === 1 ? ' day' : ' days') + ' · ' + money(r.fuel) + ' fuel</small></button>').join('') +
      renderTravelDetail(available));
  }
  function truckMarker(x, y) {
    return '<g id="map-truck" class="truck-marker" transform="translate(' + x + ' ' + y + ')">' +
      '<rect x="-15" y="-8" width="19" height="13" rx="2" fill="#12685d" stroke="#fffefa" stroke-width="1.5"/>' +
      '<path d="M4 -5 H10 L15 0 V5 H4Z" fill="#f5d889" stroke="#19313b" stroke-width="1.4"/>' +
      '<circle cx="-9" cy="6" r="3" fill="#19313b"/><circle cx="10" cy="6" r="3" fill="#19313b"/></g>';
  }
  function animateTrip(destination) {
    const from = E.TOWNS[state.currentTown], to = E.TOWNS[destination];
    const marker = el('map-truck');
    renderTracker(true);
    el('tracker-title').scrollIntoView({ block: 'center' });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setTrackerProgress(100);
      return Promise.resolve();
    }
    return new Promise(resolve => {
      let start;
      function frame(time) {
        if (start === undefined) start = time;
        const t = Math.min(1, (time - start) / 2400);
        const eased = t * t * (3 - 2 * t);
        setTrackerProgress(eased * 100);
        if (marker) marker.setAttribute('transform', 'translate(' + (from.x + (to.x - from.x) * eased) +
          ' ' + (from.y + (to.y - from.y) * eased - 25) + ')');
        if (t < 1) requestAnimationFrame(frame); else resolve();
      }
      requestAnimationFrame(frame);
    });
  }
  function renderCargoBay() {
    const crates = [];
    for (const id of Object.keys(E.GOODS)) {
      for (let i = 0; i < state.cargo[id]; i++) crates.push(id);
    }
    const used = crates.length;
    const empty = state.cargoCapacity - used;
    for (let i = 0; i < empty; i++) crates.push('empty');
    const art = '<svg viewBox="0 0 36 36" focusable="false">' +
      '<path class="top" d="M4 10 18 3 32 10 18 17Z"/>' +
      '<path class="front" d="M4 10 18 17 V33 L4 25Z"/>' +
      '<path class="side" d="M18 17 32 10 V25 L18 33Z"/>' +
      '<path d="M11 7 25 14 M9 17 13 19" fill="none" stroke-linecap="round"/></svg>';
    el('cargo-count').textContent = used + ' / ' + state.cargoCapacity + ' crates';
    el('cargo-grid').innerHTML = crates.map(id => '<div class="crate ' + id + '">' + art + '</div>').join('');
    el('cargo-legend').innerHTML = Object.entries(E.GOODS).map(([id, name]) =>
      '<span class="cargo-key ' + id + '">' + name + ' · ' + state.cargo[id] + '</span>').join('') +
      '<span class="cargo-key empty">Free space · ' + empty + '</span>';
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
    el('vehicle-location').textContent = 'Parked in ' + townName(state.currentTown) + '.';
    el('vehicle-stats').textContent = state.cargoCapacity + ' crates capacity · ' +
      [100, 85, 70, 55][state.upgrades.fuelSaver] + '% base fuel cost · Turbo ' + (state.upgrades.turboVan ? 'on' : 'off');
    el('fleet-status').innerHTML = '<p>' + state.cargoCapacity + ' crate capacity · ' +
      [100, 85, 70, 55][state.upgrades.fuelSaver] + '% fuel cost</p><div class="actions"><button class="secondary" data-section="vehicle">Open vehicle workshop</button></div>';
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
  function renderFinance() {
    const f = E.getFinance(state);
    const metrics = [
      ['Net worth', money(f.netWorth)], ['Outstanding debt', money(f.debt)],
      ['Cash received', money(f.cashIn)], ['Cash spent', money(f.cashOut)],
      ['Cargo at cost', money(f.inventoryValue)], ['Interest accrued', money(f.interestPaidOrAccrued)]
    ];
    el('finance-metrics').innerHTML = metrics.map(([label, value]) =>
      '<div><small>' + label + '</small><strong>' + value + '</strong></div>').join('');
    const available = Math.max(0, f.creditLimit - f.debt);
    el('credit-status').textContent = money(available) + ' available · ' + money(f.debt) + ' owed';
    document.querySelectorAll('#credit-actions button').forEach(button => {
      const action = button.dataset.action, amount = Number(button.dataset.amount);
      button.disabled = finished() || (action === 'borrow' ? amount > available :
        action === 'repay' ? amount > state.cash || amount > f.debt : !Math.min(state.cash, f.debt));
    });
    el('ledger-body').innerHTML = f.ledger.map(entry => {
      const amount = entry.amount;
      return '<tr><td>' + Number(entry.day) + '</td><td>' + escapeHtml(entry.label) +
        '</td><td class="' + (amount > 0 ? 'positive' : amount < 0 ? 'negative' : '') + '">' +
        (amount > 0 ? '+' : amount < 0 ? '−' : '') + money(Math.abs(amount)) +
        '</td><td>' + money(entry.balance) + '</td></tr>';
    }).join('');
  }
  function renderSummary() {
    const summary = el('summary');
    summary.hidden = !finished();
    if (!finished()) { summary.innerHTML = ''; return; }
    const entries = [
      ['Final cash', money(state.cash)], ['Total profit', money(state.stats.totalProfit)],
      ['Trips completed', state.stats.trips], ['Best single trade', money(state.stats.bestTrade)],
      ['Upgrades unlocked', Object.values(state.upgrades).reduce((a, b) => a + b, 0)],
      ['Net worth', money(E.getFinance(state).netWorth)], ['Debt remaining', money(E.getFinance(state).debt)]
    ];
    summary.innerHTML = '<div class="eyebrow">Day 50 · Run complete</div><h2>Run summary</h2>' +
      '<div class="summary-grid">' + entries.map(([label, value]) =>
        '<div><small>' + label + '</small><strong>' + value + '</strong></div>').join('') +
      '</div><button class="primary" data-action="reset">Play Again</button>';
  }
  function render() {
    renderStatus(); renderMap(); renderTracker(); renderMarket(); renderUpgrades(); renderCargoBay();
    renderFinance(); renderSummary(); renderAccount();
  }
  function message(text, error) {
    el('notice').textContent = text;
    el('notice').classList.toggle('error', Boolean(error));
  }
  function selectTown(id) {
    if (finished() || !routesHere().some(r => r.to === id)) return;
    selected = id;
    renderMap(); renderTracker();
    message('Route selected: ' + townName(id) + '. Review the trip before travelling.');
  }
  document.addEventListener('click', async event => {
    if (locked) return;
    const tab = event.target.closest('[data-section]');
    if (tab) { showSection(tab.dataset.section); return; }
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
      const journey = routesHere().find(r => r.to === selected);
      if (!journey) return;
      setLocked(true);
      message('Van en route to ' + townName(selected) + '…');
      try { await animateTrip(selected); } finally { setLocked(false); }
      result = E.travelTo(state, selected);
      text = 'Arrived in ' + townName(state.currentTown) + '. Fuel paid ' + money(result.fuel || 0) + '.';
      if (result.ok) { lastJourney = journey; selected = null; }
    } else if (action === 'reset') {
      state = E.resetGame(); selected = null; lastJourney = null; render();
      showSection('dispatch'); queueSave();
      message('New run started in Millbrook.');
      return;
    } else if (action === 'borrow') {
      result = E.borrowCash(state, Number(target.dataset.amount));
      text = 'Loan advanced: ' + money(result.amount || 0) + '.';
    } else if (action === 'repay' || action === 'repay-all') {
      const amount = action === 'repay' ? Number(target.dataset.amount) : Math.min(state.cash, E.getFinance(state).debt);
      result = E.repayLoan(state, amount);
      text = 'Loan repayment: ' + money(result.amount || 0) + '.';
    } else if (action === 'signout') {
      setLocked(true);
      try {
        await saveQueue;
        await window.SupplyRouteAccounts.save(session, E.serializeState(state));
        session = null; state = E.createInitialState(); selected = null; lastJourney = null;
        el('save-status').textContent = 'Signed out · Guest mode.';
        render(); showSection('dispatch'); message('Signed out. Your local profile is saved.');
      } catch { message('Could not save. You are still signed in.', true); }
      finally { setLocked(false); }
      return;
    } else return;
    render();
    if (result.ok) queueSave();
    message(result.ok ? text : result.error, !result.ok);
    if (finished()) el('summary').scrollIntoView({ block: 'nearest' });
  });
  document.addEventListener('keydown', event => {
    if (locked) return;
    const target = event.target.closest('g[data-town]');
    if (target && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault(); selectTown(target.dataset.town);
    }
  });
  el('account-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (locked || session) return;
    const name = el('account-name').value, password = el('account-password').value;
    const mode = event.submitter && event.submitter.value;
    setLocked(true);
    try {
      if (mode === 'create') {
        session = await window.SupplyRouteAccounts.create(name, password, E.serializeState(state));
      } else {
        const result = await window.SupplyRouteAccounts.signIn(name, password);
        const restored = E.restoreState(result.snapshot);
        session = result.session; state = restored; selected = null; lastJourney = null;
      }
      el('account-form').reset();
      el('save-status').textContent = 'Progress saved on this device.';
      render(); showSection('dispatch'); message('Signed in locally as ' + session.name + '.');
    } catch (error) {
      el('save-status').textContent = error.message || 'Unable to access local profiles.';
    } finally { setLocked(false); }
  });
  render();
})();
