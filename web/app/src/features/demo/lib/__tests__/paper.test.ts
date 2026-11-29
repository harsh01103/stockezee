import { describe, expect, it } from 'vitest';
import { applyOrder, contractKey, emptyAccount, equity, marginUsed, netPnl, orderCharges, STARTING_CASH, type Order } from '../paper';

const order = (o: Partial<Order>): Order => ({ strike: 24000, kind: 'CE', side: 'BUY', qty: 65, price: 100, at: 0, label: '10:22', ...o });
const SPOT = 24000;
const K = contractKey(24000, 'CE');

describe('orderCharges', () => {
  it('is zero for no turnover and positive otherwise', () => {
    expect(orderCharges('BUY', 0)).toBe(0);
    expect(orderCharges('BUY', 6500)).toBeGreaterThan(20);
  });
  it('charges STT only on the sell side', () => {
    expect(orderCharges('SELL', 100000)).toBeGreaterThan(orderCharges('BUY', 100000));
  });
});

describe('applyOrder', () => {
  it('opens a long position and debits premium plus charges', () => {
    const { account, error } = applyOrder(emptyAccount(), order({}), SPOT);
    expect(error).toBeUndefined();
    const pos = account.positions[contractKey(24000, 'CE')];
    expect(pos.qty).toBe(65);
    expect(pos.avgPrice).toBe(100);
    expect(account.cash).toBeCloseTo(STARTING_CASH - 6500 - orderCharges('BUY', 6500), 2);
    expect(account.trades).toHaveLength(1);
  });

  it('averages the entry price when adding to a position', () => {
    let acc = applyOrder(emptyAccount(), order({ price: 100 }), SPOT).account;
    acc = applyOrder(acc, order({ price: 120 }), SPOT).account;
    expect(acc.positions[K].qty).toBe(130);
    expect(acc.positions[K].avgPrice).toBe(110);
  });

  it('books realised P&L on a round trip and removes the flat position', () => {
    let acc = applyOrder(emptyAccount(), order({ price: 100 }), SPOT).account;
    acc = applyOrder(acc, order({ side: 'SELL', price: 130, at: 5 }), SPOT).account;
    expect(acc.positions[K]).toBeUndefined();
    expect(acc.realized).toBe(30 * 65);
    expect(acc.trades[0].realized).toBe(1950);
    // net = gross − charges
    expect(netPnl(acc, {})).toBeCloseTo(1950 - acc.charges, 2);
    expect(equity(acc, {})).toBeCloseTo(STARTING_CASH + 1950 - acc.charges, 2);
  });

  it('supports short selling and profits when the premium falls', () => {
    let acc = applyOrder(emptyAccount(), order({ side: 'SELL', price: 100 }), SPOT).account;
    expect(acc.positions[K].qty).toBe(-65);
    acc = applyOrder(acc, order({ side: 'BUY', price: 70 }), SPOT).account;
    expect(acc.realized).toBe(30 * 65);
    expect(acc.positions[K]).toBeUndefined();
  });

  it('splits an order that crosses through zero into close + open', () => {
    let acc = applyOrder(emptyAccount(), order({ qty: 65, price: 100 }), SPOT).account;
    acc = applyOrder(acc, order({ side: 'SELL', qty: 130, price: 110 }), SPOT).account;
    expect(acc.realized).toBe(10 * 65);
    expect(acc.positions[K].qty).toBe(-65);
    expect(acc.positions[K].avgPrice).toBe(110);
  });

  it('rejects an order that costs more than the available cash', () => {
    const { account, error } = applyOrder(emptyAccount(1000), order({ price: 100 }), SPOT);
    expect(error).toMatch(/cash/i);
    expect(account.trades).toHaveLength(0);
  });

  it('rejects a short that exceeds margin and accepts one that fits', () => {
    const poor = applyOrder(emptyAccount(10_000), order({ side: 'SELL' }), SPOT);
    expect(poor.error).toMatch(/margin/i);
    const ok = applyOrder(emptyAccount(), order({ side: 'SELL' }), SPOT);
    expect(ok.error).toBeUndefined();
    expect(marginUsed(ok.account.positions, SPOT)).toBeCloseTo(65 * SPOT * 0.12, 2);
  });

  it('rejects invalid quantity or price', () => {
    expect(applyOrder(emptyAccount(), order({ qty: 0 }), SPOT).error).toBeDefined();
    expect(applyOrder(emptyAccount(), order({ price: 0 }), SPOT).error).toBeDefined();
  });

  it('marks open positions to market', () => {
    const acc = applyOrder(emptyAccount(), order({ price: 100 }), SPOT).account;
    expect(equity(acc, { [K]: 140 })).toBeCloseTo(STARTING_CASH - acc.charges + 40 * 65, 2);
  });
});
