const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/gameEngine.js');

test('cash ledger tracks trading, fuel, upgrades and credit', () => {
  const s = E.createInitialState();
  assert.equal(E.borrowCash(s, 500).ok, true);
  assert.equal(E.borrowCash(s, 1600).ok, false);
  assert.equal(E.buyCargo(s, 'produce', 5).ok, true);
  assert.equal(E.travelTo(s, 'marketown').ok, true);
  assert.ok(E.getFinance(s).debt > 500);
  assert.equal(E.buyUpgrade(s, 'cargoRack').ok, true);
  assert.equal(E.sellCargo(s, 'produce', 5).ok, true);
  assert.equal(E.repayLoan(s, 10000).ok, false);
  assert.equal(E.repayLoan(s, E.getFinance(s).debt).ok, true);
  const f = E.getFinance(s);
  assert.equal(f.debt, 0);
  assert.equal(f.netWorth, s.cash);
  assert.ok(f.interestPaidOrAccrued > 0);
  assert.ok(['loan', 'purchase', 'fuel', 'upgrade', 'sale', 'repayment', 'interest']
    .every(category => f.ledger.some(entry => entry.category === category)));
  assert.equal(500 + f.cashIn - f.cashOut, s.cash);
});

test('saved runs retain debt and weighted cargo cost', () => {
  const s = E.createInitialState();
  E.borrowCash(s, 100);
  E.buyCargo(s, 'produce', 10);
  E.travelTo(s, 'harborport');
  const restored = E.restoreState(E.serializeState(s));
  assert.deepEqual(E.getFinance(restored), E.getFinance(s));
  assert.deepEqual(E.sellCargo(restored, 'produce', 4), E.sellCargo(s, 'produce', 4));
  assert.deepEqual(E.sellCargo(restored, 'produce', 6), E.sellCargo(s, 'produce', 6));
  assert.throws(() => E.restoreState('{"version":1}'));
});

test('interest accrues on travel days and ended runs reject credit', () => {
  const s = E.createInitialState();
  E.borrowCash(s, 1000);
  E.travelTo(s, 'harborport');
  assert.equal(E.getFinance(s).debt, 1010.03);
  while (s.phase === 'playing') E.travelTo(s, E.getAvailableRoutes(s, s.currentTown)[0].to);
  assert.equal(s.day, 50);
  assert.equal(E.borrowCash(s, 100).ok, false);
  assert.equal(E.repayLoan(s, 1).ok, false);
  assert.equal(E.getFinance(E.resetGame()).debt, 0);
});
