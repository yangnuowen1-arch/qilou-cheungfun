import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../src/config/gameConfig';
import type { EngineEvent, SaveData, ToppingType } from '../src/config/types';
import { GameEngine } from '../src/core/gameEngine';
import { evaluateServe } from '../src/core/plateAndOrder';
import { XhsMiniToolStorageAdapter } from '../src/platform/storage';

let passed = 0;
let failed = 0;
const pendingAsync: Array<{ name: string; fn: () => Promise<void> }> = [];

function test(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log('  PASS ' + name);
  } catch (err) {
    failed += 1;
    console.error('  FAIL ' + name);
    console.error(err);
  }
}

function testAsync(name: string, fn: () => Promise<void>): void {
  pendingAsync.push({ name, fn });
}

function advance(engine: GameEngine, totalSec: number, stepSec = 0.05): void {
  let remaining = totalSec;
  while (remaining > 1e-9) {
    const dt = Math.min(stepSec, remaining);
    engine.step(dt);
    remaining -= dt;
  }
}

function hasEvent(events: EngineEvent[], type: EngineEvent['type']): boolean {
  for (let i = 0; i < events.length; i += 1) {
    if (events[i].type === type) return true;
  }
  return false;
}

function makeReadyRoll(
  engine: GameEngine,
  drawerIdx: 0 | 1,
  toppings: ToppingType[],
  steamSec: number
): void {
  engine.setActiveDrawer(drawerIdx);
  if (engine.getSnapshot().drawers[drawerIdx].status === 'EMPTY') {
    engine.pressTool('batter');
    advance(engine, GAME_CONFIG.pourDurationSec + 0.05);
  }
  for (let i = 0; i < toppings.length; i += 1) {
    engine.pressTool(toppings[i]);
  }
  engine.toggleDrawerPushPull(drawerIdx);
  advance(engine, steamSec);
  engine.toggleDrawerPushPull(drawerIdx);
}

console.log('Running 《骑楼拉肠档》 headless core & platform tests...');

test('Batter pour takes 0.8s and transitions EMPTY -> POURING -> BATTER_READY', () => {
  const engine = new GameEngine(GAME_CONFIG, 42);
  engine.startGame();
  engine.consumeEvents();

  engine.pressTool('batter');
  let snap = engine.getSnapshot();
  assert.equal(snap.drawers[0].status, 'POURING');

  advance(engine, 0.5);
  snap = engine.getSnapshot();
  assert.equal(snap.drawers[0].status, 'POURING');

  advance(engine, 0.35);
  snap = engine.getSnapshot();
  assert.equal(snap.drawers[0].status, 'BATTER_READY');
  const events = engine.consumeEvents();
  assert.equal(hasEvent(events, 'POUR_START'), true);
  assert.equal(hasEvent(events, 'POUR_DONE'), true);
});

test('stone_mill upgrade auto-fills empty drawers at day start, after scrape, and after trash', () => {
  const engine = new GameEngine(GAME_CONFIG, 123);
  engine.startGame();
  engine.debugAddCoins(100);
  assert.equal(engine.buyUpgrade('stone_mill'), true);

  let snap = engine.getSnapshot();
  assert.equal(snap.drawers[0].status, 'BATTER_READY');
  assert.equal(snap.drawers[1].status, 'BATTER_READY');

  // Start a new day -> still auto-filled immediately.
  engine.debugFastForwardSettlement();
  engine.startNextDay();
  snap = engine.getSnapshot();
  assert.equal(snap.drawers[0].status, 'BATTER_READY');
  assert.equal(snap.drawers[1].status, 'BATTER_READY');

  // Scrape drawer 0 -> auto-refills to BATTER_READY.
  engine.setActiveDrawer(0);
  engine.pressTool('egg');
  engine.toggleDrawerPushPull(0);
  advance(engine, 4.0);
  engine.toggleDrawerPushPull(0);
  assert.equal(engine.getSnapshot().drawers[0].status, 'READY_TO_SCRAPE');
  engine.updateScrape(0, 1.0);
  assert.equal(engine.getSnapshot().drawers[0].status, 'BATTER_READY');

  // Trash drawer 1 -> auto-refills to BATTER_READY.
  engine.pressTool('meat');
  engine.trashDrawer(1);
  assert.equal(engine.getSnapshot().drawers[1].status, 'BATTER_READY');
});

test('Steamer covers all 4 intervals (raw, perfect, overcooked, burnt) and preserves steamTime', () => {
  const engine = new GameEngine(GAME_CONFIG, 7);
  engine.startGame();

  // 1) Raw interval + early pull-out preserving steamTime.
  engine.setActiveDrawer(0);
  engine.pressTool('batter');
  advance(engine, 0.9);
  engine.pressTool('egg');
  engine.toggleDrawerPushPull(0);
  advance(engine, 1.5);
  engine.toggleDrawerPushPull(0);
  let snap = engine.getSnapshot();
  assert.equal(snap.drawers[0].status, 'UNDERCOOKED_OUT');
  assert.ok(Math.abs(snap.drawers[0].steamTime - 1.5) < 0.06);

  // Push back in for 2.0s more (total 3.5s) -> PERFECT.
  engine.toggleDrawerPushPull(0);
  advance(engine, 2.0);
  engine.toggleDrawerPushPull(0);
  snap = engine.getSnapshot();
  assert.equal(snap.drawers[0].status, 'READY_TO_SCRAPE');
  assert.equal(snap.drawers[0].quality, 'PERFECT');

  // 2) Overcooked interval (6.5..9.0s).
  engine.setActiveDrawer(1);
  engine.pressTool('batter');
  advance(engine, 0.9);
  engine.pressTool('meat');
  engine.toggleDrawerPushPull(1);
  advance(engine, 7.2);
  engine.toggleDrawerPushPull(1);
  snap = engine.getSnapshot();
  assert.equal(snap.drawers[1].status, 'READY_TO_SCRAPE');
  assert.equal(snap.drawers[1].quality, 'OVERCOOKED');

  // 3) Burnt interval (9.0s+).
  engine.trashDrawer(1);
  engine.setActiveDrawer(1);
  engine.pressTool('batter');
  advance(engine, 0.9);
  engine.toggleDrawerPushPull(1);
  advance(engine, 9.5);
  snap = engine.getSnapshot();
  assert.equal(snap.drawers[1].status, 'BURNT_OUT');
  assert.equal(snap.drawers[1].quality, null);
});

test('copper_tray upgrade widens perfectEnd (6.5 -> 8.5) and overcookedEnd (9.0 -> 11.0)', () => {
  const engine = new GameEngine(GAME_CONFIG, 9);
  engine.startGame();
  engine.debugAddCoins(100);
  assert.equal(engine.buyUpgrade('copper_tray'), true);

  let snap = engine.getSnapshot();
  assert.equal(snap.steamThresholds.perfectEnd, 8.5);
  assert.equal(snap.steamThresholds.overcookedEnd, 11.0);

  makeReadyRoll(engine, 0, ['egg'], 7.6);
  snap = engine.getSnapshot();
  assert.equal(snap.drawers[0].status, 'READY_TO_SCRAPE');
  assert.equal(snap.drawers[0].quality, 'PERFECT');

  makeReadyRoll(engine, 1, ['meat'], 10.2);
  snap = engine.getSnapshot();
  assert.equal(snap.drawers[1].status, 'READY_TO_SCRAPE');
  assert.equal(snap.drawers[1].quality, 'OVERCOOKED');
});

test('Smart targeting prevents duplicate toppings and hints batter-first', () => {
  const engine = new GameEngine(GAME_CONFIG, 15);
  engine.startGame();
  engine.consumeEvents();

  // Adding topping on EMPTY drawer emits hint.
  engine.pressTool('egg');
  let events = engine.consumeEvents();
  assert.equal(hasEvent(events, 'ERROR_HINT'), true);
  assert.equal(engine.getSnapshot().drawers[0].toppings.length, 0);

  // Pour batter on drawer 0, add egg twice -> only one egg stored.
  engine.pressTool('batter');
  advance(engine, 0.9);
  engine.pressTool('egg');
  engine.pressTool('egg');
  events = engine.consumeEvents();
  assert.deepEqual(engine.getSnapshot().drawers[0].toppings, ['egg']);
  assert.equal(hasEvent(events, 'ERROR_HINT'), true);

  // Active drawer is busy steaming, smart targeting routes topping to other BATTER_READY drawer.
  engine.toggleDrawerPushPull(0);
  engine.pressTool('batter');
  advance(engine, 0.9);
  engine.setActiveDrawer(0);
  engine.pressTool('lettuce');
  assert.deepEqual(engine.getSnapshot().drawers[1].toppings, ['lettuce']);
});

test('Swipe scrape commits at >= 0.85, resets below 0.85, and protects roll when plates full', () => {
  const engine = new GameEngine(GAME_CONFIG, 21);
  engine.startGame();

  makeReadyRoll(engine, 0, ['egg'], 4.0);
  assert.equal(engine.getSnapshot().drawers[0].status, 'READY_TO_SCRAPE');

  // Below threshold resets.
  engine.updateScrape(0, 0.6);
  assert.equal(engine.endScrape(0), false);
  assert.equal(engine.getSnapshot().drawers[0].scrapeProgress, 0);
  assert.equal(engine.getSnapshot().drawers[0].status, 'READY_TO_SCRAPE');

  // At 0.85 commits to plate 0.
  engine.updateScrape(0, 0.85);
  assert.equal(engine.endScrape(0), true);
  assert.equal(engine.getSnapshot().plates[0].status, 'PLATED');
  assert.equal(engine.getSnapshot().drawers[0].status, 'EMPTY');

  // Fill plate 1.
  makeReadyRoll(engine, 1, ['meat'], 4.0);
  assert.equal(engine.updateScrape(1, 1.0), true);
  assert.equal(engine.getSnapshot().plates[1].status, 'PLATED');

  // Third roll cannot scrape while both plates full; roll is preserved!
  makeReadyRoll(engine, 0, ['lettuce'], 4.0);
  engine.consumeEvents();
  engine.updateScrape(0, 0.9);
  assert.equal(engine.endScrape(0), false);
  const events = engine.consumeEvents();
  assert.equal(hasEvent(events, 'NO_EMPTY_PLATE'), true);
  assert.equal(engine.getSnapshot().drawers[0].status, 'READY_TO_SCRAPE');
  assert.equal(engine.getSnapshot().drawers[0].scrapeProgress, 0);
  assert.deepEqual(engine.getSnapshot().drawers[0].toppings, ['lettuce']);
});

test('evaluateServe enforces MISSING_SAUCE, 走青 rejection, exact toppings, head_soy, and 0.6x overcooked', () => {
  const noScallionOrder = {
    id: 'o1',
    label: '蛋肠',
    mainToppings: ['egg'] as ['egg'],
    requiredToppings: ['egg'] as ToppingType[],
    noScallion: true,
    basePrice: 10,
  };
  const normalOrder = {
    id: 'o2',
    label: '蛋肉肠',
    mainToppings: ['egg', 'meat'] as ['egg', 'meat'],
    requiredToppings: ['egg', 'meat', 'scallion'] as ToppingType[],
    noScallion: false,
    basePrice: 15,
  };

  // Unsauced rejected.
  const unsauced = evaluateServe(
    { index: 0, status: 'PLATED', toppings: ['egg'], quality: 'PERFECT', hasSauce: false },
    noScallionOrder,
    { headSoy: false, patienceRatio: 0.9, config: GAME_CONFIG, hooks: {} }
  );
  assert.deepEqual(unsauced, { ok: false, reason: 'MISSING_SAUCE' });

  // 走青 strictly rejects scallion.
  const withScallion = evaluateServe(
    { index: 0, status: 'SAUCED', toppings: ['egg', 'scallion'], quality: 'PERFECT', hasSauce: true },
    noScallionOrder,
    { headSoy: false, patienceRatio: 0.9, config: GAME_CONFIG, hooks: {} }
  );
  assert.deepEqual(withScallion, { ok: false, reason: 'WRONG_SCALLION' });

  // Wrong toppings rejected.
  const wrongTop = evaluateServe(
    { index: 0, status: 'SAUCED', toppings: ['egg', 'scallion'], quality: 'PERFECT', hasSauce: true },
    normalOrder,
    { headSoy: false, patienceRatio: 0.9, config: GAME_CONFIG, hooks: {} }
  );
  assert.deepEqual(wrongTop, { ok: false, reason: 'WRONG_TOPPINGS' });

  // head_soy + speed tip on PERFECT.
  const perfect = evaluateServe(
    { index: 0, status: 'SAUCED', toppings: ['egg', 'meat', 'scallion'], quality: 'PERFECT', hasSauce: true },
    normalOrder,
    { headSoy: true, patienceRatio: 0.75, config: GAME_CONFIG, hooks: {} }
  );
  assert.deepEqual(perfect, {
    ok: true,
    baseAmount: 18,
    speedTip: 2,
    totalAmount: 20,
    quality: 'PERFECT',
  });

  // OVERCOOKED gets 0.6x rounded, no head_soy bonus.
  const overcooked = evaluateServe(
    { index: 0, status: 'SAUCED', toppings: ['egg', 'meat', 'scallion'], quality: 'OVERCOOKED', hasSauce: true },
    normalOrder,
    { headSoy: true, patienceRatio: 0.3, config: GAME_CONFIG, hooks: {} }
  );
  assert.deepEqual(overcooked, {
    ok: true,
    baseAmount: 9,
    speedTip: 0,
    totalAmount: 9,
    quality: 'OVERCOOKED',
  });
});

test('Unsauced serve via engine refuses WITHOUT consuming plate; wrong serve consumes plate', () => {
  const engine = new GameEngine(GAME_CONFIG, 33);
  engine.startGame();
  advance(engine, 1.0); // Spawn first customer in slot 0.

  const customer = engine.getSnapshot().customers[0];
  assert.ok(customer !== null);

  makeReadyRoll(engine, 0, customer.order.requiredToppings, 4.0);
  engine.updateScrape(0, 1.0);
  assert.equal(engine.getSnapshot().plates[0].status, 'PLATED');

  engine.consumeEvents();
  const servedUnsauced = engine.servePlateToCustomer(0, 0);
  assert.equal(servedUnsauced, false);
  // Plate is NOT consumed!
  assert.equal(engine.getSnapshot().plates[0].status, 'PLATED');
  const events = engine.consumeEvents();
  assert.equal(events.some((e) => e.type === 'ORDER_REJECTED' && e.reason === 'MISSING_SAUCE'), true);

  // Now sauce it and serve successfully.
  assert.equal(engine.applySauce(0), true);
  assert.equal(engine.servePlateToCustomer(0, 0), true);
  assert.equal(engine.getSnapshot().plates[0].status, 'EMPTY');
  assert.equal(engine.getSnapshot().customers[0], null);
  assert.ok(engine.getSnapshot().coins > 0);
});

test('Trash drawer and plate never deadlock and track wasteCost', () => {
  const engine = new GameEngine(GAME_CONFIG, 44);
  engine.startGame();
  engine.debugAddCoins(20);

  // Burnt drawer can be trashed straight back to EMPTY.
  engine.pressTool('batter');
  advance(engine, 0.9);
  engine.toggleDrawerPushPull(0);
  advance(engine, 10.0);
  assert.equal(engine.getSnapshot().drawers[0].status, 'BURNT_OUT');
  assert.equal(engine.trashDrawer(0), true);
  assert.equal(engine.getSnapshot().drawers[0].status, 'EMPTY');
  assert.equal(engine.getSnapshot().wasteCost, GAME_CONFIG.wasteDrawerCost);

  // Plate can be trashed.
  makeReadyRoll(engine, 0, ['egg'], 4.0);
  engine.updateScrape(0, 1.0);
  assert.equal(engine.trashPlate(0), true);
  assert.equal(engine.getSnapshot().plates[0].status, 'EMPTY');
  assert.equal(
    engine.getSnapshot().wasteCost,
    GAME_CONFIG.wasteDrawerCost + GAME_CONFIG.wastePlateCost
  );
});

test('Cockroach applies 2.5x patience drain and slipper slap awards +4 hygiene tip', () => {
  const engineA = new GameEngine(GAME_CONFIG, 55);
  const engineB = new GameEngine(GAME_CONFIG, 55);
  engineA.startGame();
  engineB.startGame();
  advance(engineA, 0.5);
  advance(engineB, 0.5);

  const pA0 = engineA.getSnapshot().customers[0]!.patience;
  const pB0 = engineB.getSnapshot().customers[0]!.patience;

  engineB.debugTriggerCockroach();
  assert.equal(engineB.getSnapshot().cockroach.active, true);

  advance(engineA, 2.0);
  advance(engineB, 2.0);

  const drainA = pA0 - engineA.getSnapshot().customers[0]!.patience;
  const drainB = pB0 - engineB.getSnapshot().customers[0]!.patience;
  assert.ok(Math.abs(drainB / drainA - GAME_CONFIG.cockroachPatienceMultiplier) < 0.05);

  // Slapping without slipper fails safely.
  assert.equal(engineB.tapCockroach(), false);
  assert.equal(engineB.getSnapshot().cockroach.active, true);

  // Equip slipper and slap -> +4 hygiene tip.
  const coinsBefore = engineB.getSnapshot().coins;
  engineB.pressTool('slipper');
  assert.equal(engineB.getSnapshot().slapMode, true);
  assert.equal(engineB.tapCockroach(), true);
  assert.equal(engineB.getSnapshot().cockroach.active, false);
  assert.equal(engineB.getSnapshot().coins, coinsBefore + GAME_CONFIG.hygieneTipCoins);
});

test('Runner FLEEING 3.5s catch pays 2x price vs escape increments runnersEscaped', () => {
  const catchEngine = new GameEngine(GAME_CONFIG, 66);
  catchEngine.startGame();
  advance(catchEngine, 0.5);
  catchEngine.debugTriggerRunner();
  const runnerSnap = catchEngine.getSnapshot().customers[0];
  assert.ok(runnerSnap !== null && runnerSnap.state === 'FLEEING');
  const expected = runnerSnap.order.basePrice * GAME_CONFIG.runnerPriceMultiplier;
  assert.equal(catchEngine.tapCustomer(0), true);
  assert.equal(catchEngine.getSnapshot().coins, expected);
  assert.equal(catchEngine.getSnapshot().customers[0], null);

  const escapeEngine = new GameEngine(GAME_CONFIG, 66);
  escapeEngine.startGame();
  advance(escapeEngine, 0.5);
  escapeEngine.debugTriggerRunner();
  advance(escapeEngine, GAME_CONFIG.runnerEscapeSec + 0.1);
  assert.equal(escapeEngine.getSnapshot().customers[0], null);
  escapeEngine.debugFastForwardSettlement();
  assert.equal(escapeEngine.getSnapshot().settlement!.runnersEscaped, 1);
});

test('90s -> DAY_DRAINING -> SETTLEMENT -> upgrade purchase -> Day 2', () => {
  const engine = new GameEngine(GAME_CONFIG, 77);
  engine.startGame();
  engine.debugAddCoins(50);

  advance(engine, 90.05);
  let snap = engine.getSnapshot();
  assert.equal(snap.phase, 'DAY_DRAINING');
  assert.equal(snap.timeLeft, 0);

  // Serve all remaining customers to drain cleanly into SETTLEMENT.
  for (let s = 0; s < 3; s += 1) {
    const slot = s as 0 | 1 | 2;
    const c = engine.getSnapshot().customers[slot];
    if (!c) continue;
    makeReadyRoll(engine, 0, c.order.requiredToppings, 4.0);
    engine.updateScrape(0, 1.0);
    engine.applySauce(0);
    assert.equal(engine.servePlateToCustomer(0, slot), true);
  }

  engine.step(0.05);
  snap = engine.getSnapshot();
  assert.equal(snap.phase, 'SETTLEMENT');
  assert.ok(snap.settlement !== null);

  assert.equal(engine.buyUpgrade('arcade_fan'), true);
  engine.startNextDay();
  snap = engine.getSnapshot();
  assert.equal(snap.phase, 'PLAYING');
  assert.equal(snap.day, 2);
  assert.equal(snap.upgrades.arcade_fan, true);
});

testAsync('XhsMiniToolStorageAdapter NEVER touches localStorage when SDK missing, version unknown, < 9460, or write throws', async () => {
  let localGetCalls = 0;
  let localSetCalls = 0;
  const fakeLocalStorage = {
    getItem() {
      localGetCalls += 1;
      return '{"version":1,"day":9,"coins":999,"totalServed":0,"bestDayRevenue":0,"upgrades":{"stone_mill":false,"copper_tray":false,"head_soy":false,"arcade_fan":false},"muted":false,"updatedAt":0}';
    },
    setItem() {
      localSetCalls += 1;
    },
  };

  const sampleSave: SaveData = {
    version: 1,
    day: 2,
    coins: 88,
    totalServed: 5,
    bestDayRevenue: 88,
    upgrades: { stone_mill: false, copper_tray: true, head_soy: false, arcade_fan: false },
    muted: false,
    updatedAt: 123456,
  };

  const origWindow = (globalThis as { window?: unknown }).window;
  const adapter = new XhsMiniToolStorageAdapter();

  try {
    // 1) SDK missing.
    (globalThis as { window?: unknown }).window = { localStorage: fakeLocalStorage };
    assert.equal(await adapter.load(), null);
    assert.equal((await adapter.save(sampleSave)).ok, false);

    // 2) Unknown buildVersion.
    (globalThis as { window?: unknown }).window = {
      localStorage: fakeLocalStorage,
      xhs: {
        miniTool: {
          getLaunchOptions: async () => ({}),
          getStorage: async () => ({ errMsg: 'getStorage:ok', data: '{}' }),
          setStorage: async () => ({ errMsg: 'setStorage:ok' }),
        },
      },
    };
    assert.equal(await adapter.load(), null);
    assert.equal((await adapter.save(sampleSave)).ok, false);

    // 3) Client version < 9460 (buildVersion 9459001 -> client 9459).
    (globalThis as { window?: unknown }).window = {
      localStorage: fakeLocalStorage,
      xhs: {
        launchOptions: { miniToolEnv: { buildVersion: 9459001 } },
        miniTool: {
          getStorage: async () => ({ errMsg: 'getStorage:ok', data: JSON.stringify(sampleSave) }),
          setStorage: async () => ({ errMsg: 'setStorage:ok' }),
        },
      },
    };
    assert.equal(await adapter.load(), null);
    assert.equal((await adapter.save(sampleSave)).ok, false);

    // 4) SDK >= 9460 but setStorage throws.
    (globalThis as { window?: unknown }).window = {
      localStorage: fakeLocalStorage,
      xhs: {
        launchOptions: { miniToolEnv: { buildVersion: 9460001 } },
        miniTool: {
          getStorage: async () => {
            throw new Error('boom');
          },
          setStorage: async () => {
            throw new Error('quota');
          },
        },
      },
    };
    assert.equal(await adapter.load(), null);
    const failedSave = await adapter.save(sampleSave);
    assert.equal(failedSave.ok, false);

    // 5) Happy path >= 9460.
    let stored = '';
    (globalThis as { window?: unknown }).window = {
      localStorage: fakeLocalStorage,
      xhs: {
        launchOptions: { miniToolEnv: { buildVersion: 9500001 } },
        miniTool: {
          getStorage: async () => ({ errMsg: 'getStorage:ok', data: stored }),
          setStorage: async ({ data }: { key: string; data: string }) => {
            stored = data;
            return { errMsg: 'setStorage:ok' };
          },
        },
      },
    };
    assert.equal((await adapter.save(sampleSave)).ok, true);
    const loaded = await adapter.load();
    assert.deepEqual(loaded, sampleSave);

    // Strictly ZERO localStorage touches across every case!
    assert.equal(localGetCalls, 0);
    assert.equal(localSetCalls, 0);
  } finally {
    if (origWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = origWindow;
    }
  }
});

async function runAll(): Promise<void> {
  for (let i = 0; i < pendingAsync.length; i += 1) {
    const t = pendingAsync[i];
    try {
      await t.fn();
      passed += 1;
      console.log('  PASS ' + t.name);
    } catch (err) {
      failed += 1;
      console.error('  FAIL ' + t.name);
      console.error(err);
    }
  }

  console.log('\nTest summary: ' + passed + ' passed, ' + failed + ' failed.');
  if (failed > 0) {
    process.exitCode = 1;
  }
}

runAll();
