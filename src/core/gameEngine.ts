import { GAME_CONFIG, getDayTarget, getUpgradeDefinition } from '../config/gameConfig';
import type {
  CockroachEvent,
  EngineEvent,
  EngineSnapshot,
  ExtensionHooks,
  GameConfig,
  GamePhase,
  SaveData,
  SettlementSummary,
  ToolId,
  UpgradeId,
  UpgradeState,
} from '../config/types';
import { CustomerManager } from './customerManager';
import { EventScheduler } from './eventScheduler';
import { evaluateServe, PlateManager } from './plateAndOrder';
import { SeededRng } from './rng';
import { SteamerSystem } from './steamer';

const MAX_DT_SEC = 0.1;

function createDefaultUpgrades(): UpgradeState {
  return {
    stone_mill: false,
    copper_tray: false,
    head_soy: false,
    arcade_fan: false,
  };
}

function createInactiveCockroach(): CockroachEvent {
  return {
    active: false,
    x: 0.5,
    y: 0.52,
    vx: 0.14,
    vy: 0.05,
    aliveTime: 0,
    wigglePhase: 0,
  };
}

function cloneCockroach(c: CockroachEvent): CockroachEvent {
  return {
    active: c.active,
    x: c.x,
    y: c.y,
    vx: c.vx,
    vy: c.vy,
    aliveTime: c.aliveTime,
    wigglePhase: c.wigglePhase,
  };
}

function cloneUpgrades(u: UpgradeState): UpgradeState {
  return {
    stone_mill: !!u.stone_mill,
    copper_tray: !!u.copper_tray,
    head_soy: !!u.head_soy,
    arcade_fan: !!u.arcade_fan,
  };
}

function cloneSettlement(s: SettlementSummary | null): SettlementSummary | null {
  if (!s) return null;
  return {
    day: s.day,
    targetCoins: s.targetCoins,
    targetMet: s.targetMet,
    revenue: s.revenue,
    wasteCost: s.wasteCost,
    tips: s.tips,
    penalties: s.penalties,
    netIncome: s.netIncome,
    totalCoins: s.totalCoins,
    servedCount: s.servedCount,
    perfectCount: s.perfectCount,
    perfectRate: s.perfectRate,
    burntCount: s.burntCount,
    cockroachesSlapped: s.cockroachesSlapped,
    runnersCaught: s.runnersCaught,
    runnersEscaped: s.runnersEscaped,
    customersLeftAngry: s.customersLeftAngry,
    rating: s.rating,
  };
}

export class GameEngine {
  private readonly config: GameConfig;
  private readonly rng: SeededRng;
  private readonly steamer: SteamerSystem;
  private readonly plates: PlateManager;
  private readonly customers: CustomerManager;
  private readonly scheduler: EventScheduler;

  private phase: GamePhase = 'TITLE';
  private paused = false;
  private day = 1;
  private timeLeft: number;
  private elapsedDayTime = 0;
  private elapsedTime = 0;
  private coins = 0;
  private totalServed = 0;
  private bestDayRevenue = 0;

  private daySalesRevenue = 0;
  private dayTips = 0;
  private dayWasteCost = 0;
  private dayPenalties = 0;
  private dayServedCount = 0;
  private dayPerfectCount = 0;
  private dayCockroachesSlapped = 0;
  private dayRunnersCaught = 0;
  private comboCount = 0;

  private selectedPlate: 0 | 1 | null = null;
  private slapMode = false;
  private statusHint = '';
  private statusHintTimer = 0;

  private upgrades: UpgradeState = createDefaultUpgrades();
  private cockroach: CockroachEvent = createInactiveCockroach();
  private settlement: SettlementSummary | null = null;
  private hooks: ExtensionHooks = {};
  private eventQueue: EngineEvent[] = [];

  constructor(config: GameConfig = GAME_CONFIG, seed?: number) {
    this.config = config;
    this.rng = new SeededRng(seed);
    this.steamer = new SteamerSystem(config);
    this.plates = new PlateManager();
    this.customers = new CustomerManager(config, this.rng);
    this.scheduler = new EventScheduler(config, this.rng);
    this.timeLeft = config.dayDurationSec;
  }

  registerExtensionHooks(hooks: Partial<ExtensionHooks>): void {
    this.hooks = {
      drinkStation: hooks.drinkStation !== undefined ? hooks.drinkStation : this.hooks.drinkStation,
      sauceFaction: hooks.sauceFaction !== undefined ? hooks.sauceFaction : this.hooks.sauceFaction,
      rentCycle: hooks.rentCycle !== undefined ? hooks.rentCycle : this.hooks.rentCycle,
      humidityFog: hooks.humidityFog !== undefined ? hooks.humidityFog : this.hooks.humidityFog,
    };
  }

  startGame(): void {
    this.beginDay(this.day);
  }

  startNextDay(): void {
    this.day += 1;
    this.beginDay(this.day);
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  step(rawDtSec: number): void {
    if (this.paused || this.phase === 'TITLE' || this.phase === 'SETTLEMENT') {
      return;
    }

    const dt =
      !isFinite(rawDtSec) || rawDtSec <= 0
        ? 0
        : rawDtSec > MAX_DT_SEC
          ? MAX_DT_SEC
          : rawDtSec;
    if (dt === 0) return;

    this.elapsedTime += dt;
    this.elapsedDayTime += dt;

    if (this.statusHintTimer > 0) {
      this.statusHintTimer -= dt;
      if (this.statusHintTimer <= 0) {
        this.statusHint = '';
        this.statusHintTimer = 0;
      }
    }

    if (this.phase === 'PLAYING') {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.phase = 'DAY_DRAINING';
        this.emit({ type: 'DAY_DRAIN_START', day: this.day });
      }
    }

    const steamSpeed =
      this.hooks.humidityFog && typeof this.hooks.humidityFog.getSteamSpeedMultiplier === 'function'
        ? this.hooks.humidityFog.getSteamSpeedMultiplier(this.day, this.elapsedDayTime)
        : 1;

    this.steamer.step(dt, this.upgrades, steamSpeed, this.eventQueue);

    if (this.cockroach.active) {
      this.updateCockroach(dt);
    }

    if (this.phase === 'PLAYING') {
      const scheduled = this.scheduler.step(dt, {
        day: this.day,
        timeLeft: this.timeLeft,
        elapsedDayTime: this.elapsedDayTime,
        cockroachActive: this.cockroach.active,
        runnerActive: this.customers.hasFleeingRunner(),
        activeCustomers: this.customers.getActiveCount(),
      });
      if (scheduled === 'cockroach') {
        this.spawnCockroach();
      } else if (scheduled === 'runner') {
        this.customers.triggerRunner(this.elapsedTime, this.upgrades, this.hooks, this.eventQueue);
      }
    }

    this.customers.step(
      dt,
      this.phase === 'PLAYING',
      this.cockroach.active,
      this.elapsedTime,
      this.upgrades,
      this.hooks,
      this.eventQueue
    );

    // Capture any error hints emitted directly by steamer/customers during step.
    this.syncLatestHintFromQueue();

    if (this.phase === 'DAY_DRAINING' && this.customers.getActiveCount() === 0) {
      this.finalizeSettlement();
    }
  }

  setActiveDrawer(idx: 0 | 1): void {
    this.steamer.setActiveDrawer(idx);
  }

  pressTool(toolId: ToolId): void {
    if (!this.isPlayablePhase()) return;

    if (toolId === 'batter') {
      this.setSlapMode(false);
      this.steamer.pourBatter(this.upgrades, this.eventQueue);
      this.syncLatestHintFromQueue();
      return;
    }

    if (toolId === 'egg' || toolId === 'meat' || toolId === 'lettuce' || toolId === 'scallion') {
      this.setSlapMode(false);
      this.steamer.addTopping(toolId, this.eventQueue);
      this.syncLatestHintFromQueue();
      return;
    }

    if (toolId === 'sauce') {
      this.setSlapMode(false);
      this.applySauce();
      return;
    }

    if (toolId === 'slipper') {
      this.setSlapMode(!this.slapMode);
      return;
    }

    if (toolId === 'trash') {
      this.setSlapMode(false);
      if (this.selectedPlate !== null && this.plates.getPlateRef(this.selectedPlate).status !== 'EMPTY') {
        this.trashPlate(this.selectedPlate);
        return;
      }
      const activeIdx = this.steamer.getActiveDrawer();
      if (this.steamer.hasTrashableContent(activeIdx)) {
        this.trashDrawer(activeIdx);
        return;
      }
      const otherIdx: 0 | 1 = activeIdx === 0 ? 1 : 0;
      if (this.steamer.hasTrashableContent(otherIdx)) {
        this.trashDrawer(otherIdx);
        return;
      }
      if (this.plates.getPlateRef(0).status !== 'EMPTY') {
        this.trashPlate(0);
        return;
      }
      if (this.plates.getPlateRef(1).status !== 'EMPTY') {
        this.trashPlate(1);
        return;
      }
      this.emitHint(this.config.lines.drawerBusyHint);
    }
  }

  tapDrawer(idx: 0 | 1): void {
    if (!this.isPlayablePhase()) return;
    this.setSlapMode(false);
    this.steamer.tapDrawer(idx, this.upgrades, this.eventQueue);
    this.syncLatestHintFromQueue();
  }

  toggleDrawerPushPull(idx: 0 | 1): void {
    if (!this.isPlayablePhase()) return;
    this.setSlapMode(false);
    this.steamer.togglePushPull(idx, this.upgrades, this.eventQueue);
    this.syncLatestHintFromQueue();
  }

  updateScrape(idx: 0 | 1, progress: number): boolean {
    if (!this.isPlayablePhase()) return false;
    const reachedFull = this.steamer.setScrapeProgress(idx, progress);
    if (reachedFull) {
      return this.tryCommitScrape(idx);
    }
    return false;
  }

  endScrape(idx: 0 | 1): boolean {
    if (!this.isPlayablePhase()) return false;
    if (this.steamer.canCommitScrape(idx)) {
      return this.tryCommitScrape(idx);
    }
    this.steamer.resetScrapeProgress(idx);
    return false;
  }

  applySauce(plateIdx?: 0 | 1): boolean {
    if (!this.isPlayablePhase()) return false;
    const target = this.plates.applySauce(plateIdx);
    if (target === null) {
      this.emitHint(this.config.lines.noPlatedPlateHint);
      return false;
    }
    this.emit({ type: 'SAUCE_APPLIED', plateIdx: target });
    return true;
  }

  selectPlate(idx: 0 | 1 | null): void {
    if (idx === null) {
      this.selectedPlate = null;
      return;
    }
    if (this.plates.getPlateRef(idx).status === 'EMPTY') {
      this.selectedPlate = null;
      return;
    }
    this.selectedPlate = idx;
    this.setSlapMode(false);
  }

  servePlateToCustomer(plateIdx: 0 | 1, customerSlot: 0 | 1 | 2): boolean {
    if (!this.isPlayablePhase()) return false;

    const plate = this.plates.getPlateRef(plateIdx);
    const customer = this.customers.getCustomerRef(customerSlot);
    if (plate.status === 'EMPTY' || !customer) {
      return false;
    }

    if (customer.state === 'FLEEING') {
      return this.catchRunner(customerSlot);
    }

    const patienceRatio = customer.maxPatience > 0 ? customer.patience / customer.maxPatience : 0;
    const evalResult = evaluateServe(plate, customer.order, {
      headSoy: this.upgrades.head_soy,
      patienceRatio: patienceRatio,
      config: this.config,
      hooks: this.hooks,
    });

    if (!evalResult.ok) {
      if (evalResult.reason === 'MISSING_SAUCE') {
        const text = this.config.lines.missingSauce;
        this.emit({
          type: 'ORDER_REJECTED',
          slot: customerSlot,
          plateIdx: plateIdx,
          reason: 'MISSING_SAUCE',
          text: text,
        });
        this.setHint(text);
        return false;
      }

      const rejectText =
        evalResult.reason === 'WRONG_SCALLION'
          ? this.config.lines.wrongScallion
          : this.config.lines.wrongToppings;

      this.plates.clearPlate(plateIdx);
      if (this.selectedPlate === plateIdx) {
        this.selectedPlate = null;
      }
      this.comboCount = 0;
      this.customers.applyRejectPenalty(customerSlot, rejectText, this.eventQueue);
      this.emit({
        type: 'ORDER_REJECTED',
        slot: customerSlot,
        plateIdx: plateIdx,
        reason: evalResult.reason,
        text: rejectText,
      });
      this.setHint(rejectText);
      return false;
    }

    this.plates.clearPlate(plateIdx);
    if (this.selectedPlate === plateIdx) {
      this.selectedPlate = null;
    }
    this.customers.removeCustomer(customerSlot);

    this.daySalesRevenue += evalResult.baseAmount;
    this.dayTips += evalResult.speedTip;
    this.coins += evalResult.totalAmount;
    this.dayServedCount += 1;
    this.totalServed += 1;
    this.comboCount += 1;
    if (evalResult.quality === 'PERFECT') {
      this.dayPerfectCount += 1;
    }

    const text =
      evalResult.quality === 'PERFECT'
        ? this.rng.pick(this.config.lines.servePerfect)
        : this.rng.pick(this.config.lines.serveOvercooked);

    this.emit({
      type: 'ORDER_SERVED',
      slot: customerSlot,
      plateIdx: plateIdx,
      amount: evalResult.totalAmount,
      quality: evalResult.quality,
      speedTip: evalResult.speedTip,
      isRunnerCaught: false,
      text: text,
    });
    return true;
  }

  trashPlate(plateIdx: 0 | 1): boolean {
    if (!this.isPlayablePhase()) return false;
    const removed = this.plates.clearPlate(plateIdx);
    if (!removed) return false;

    if (this.selectedPlate === plateIdx) {
      this.selectedPlate = null;
    }

    const penalty = this.config.wastePlateCost;
    this.dayWasteCost += penalty;
    this.coins = Math.max(0, this.coins - penalty);
    this.emit({ type: 'TRASHED', target: 'plate', index: plateIdx, penalty: penalty });
    return true;
  }

  trashDrawer(drawerIdx: 0 | 1): boolean {
    if (!this.isPlayablePhase()) return false;
    const removed = this.steamer.trashDrawer(drawerIdx, this.upgrades, this.eventQueue);
    if (!removed) return false;

    const penalty = this.config.wasteDrawerCost;
    this.dayWasteCost += penalty;
    this.coins = Math.max(0, this.coins - penalty);
    this.emit({ type: 'TRASHED', target: 'drawer', index: drawerIdx, penalty: penalty });
    return true;
  }

  tapCockroach(): boolean {
    if (!this.isPlayablePhase() || !this.cockroach.active) return false;

    if (!this.slapMode) {
      this.emitHint(this.config.lines.needSlipperHint);
      return false;
    }

    this.cockroach.active = false;
    this.setSlapMode(false);
    const tip = this.config.hygieneTipCoins;
    this.dayTips += tip;
    this.coins += tip;
    this.dayCockroachesSlapped += 1;
    this.emit({
      type: 'COCKROACH_SLAPPED',
      tip: tip,
      text: this.config.lines.cockroachSlap,
    });
    return true;
  }

  tapCustomer(slot: 0 | 1 | 2): boolean {
    if (!this.isPlayablePhase()) return false;
    const customer = this.customers.getCustomerRef(slot);
    if (!customer) return false;

    if (customer.state === 'FLEEING') {
      return this.catchRunner(slot);
    }

    if (this.selectedPlate !== null) {
      return this.servePlateToCustomer(this.selectedPlate, slot);
    }

    // Convenience: if player didn't pre-select a plate, auto-serve the first SAUCED plate only if unique.
    const p0 = this.plates.getPlateRef(0).status === 'SAUCED';
    const p1 = this.plates.getPlateRef(1).status === 'SAUCED';
    if (p0 && !p1) {
      return this.servePlateToCustomer(0, slot);
    }
    if (!p0 && p1) {
      return this.servePlateToCustomer(1, slot);
    }

    return false;
  }

  buyUpgrade(id: UpgradeId): boolean {
    if (this.upgrades[id]) return false;
    const def = getUpgradeDefinition(id);
    if (this.coins < def.cost) return false;

    this.coins -= def.cost;
    this.upgrades[id] = true;
    this.emit({ type: 'UPGRADE_PURCHASED', id: id, cost: def.cost });

    if (this.settlement) {
      this.settlement.totalCoins = this.coins;
    }

    this.steamer.onUpgradePurchased(this.upgrades, this.eventQueue);
    return true;
  }

  debugTriggerCockroach(): void {
    if (!this.isPlayablePhase()) return;
    if (this.cockroach.active) return;
    this.spawnCockroach();
    this.scheduler.notifyManualTrigger('cockroach');
  }

  debugTriggerRunner(): void {
    if (!this.isPlayablePhase()) return;
    const slot = this.customers.triggerRunner(
      this.elapsedTime,
      this.upgrades,
      this.hooks,
      this.eventQueue
    );
    if (slot !== null) {
      this.scheduler.notifyManualTrigger('runner');
    }
  }

  debugFastForwardSettlement(): void {
    if (!this.isPlayablePhase()) return;
    this.timeLeft = 0;
    this.cockroach.active = false;
    this.slapMode = false;
    this.customers.clearAllWithoutPenalty();
    this.finalizeSettlement();
  }

  debugAddCoins(amount: number): void {
    if (!isFinite(amount) || amount === 0) return;
    this.coins = Math.max(0, Math.round(this.coins + amount));
    if (this.settlement) {
      this.settlement.totalCoins = this.coins;
    }
  }

  consumeEvents(): EngineEvent[] {
    if (this.eventQueue.length === 0) return [];
    const out = this.eventQueue;
    this.eventQueue = [];
    return out;
  }

  getSnapshot(): EngineSnapshot {
    return {
      phase: this.phase,
      paused: this.paused,
      day: this.day,
      timeLeft: this.timeLeft,
      dayDuration: this.config.dayDurationSec,
      coins: this.coins,
      dayRevenue: this.daySalesRevenue + this.dayTips,
      dayTarget: getDayTarget(this.day),
      wasteCost: this.dayWasteCost,
      activeDrawer: this.steamer.getActiveDrawer(),
      selectedPlate: this.selectedPlate,
      slapMode: this.slapMode,
      drawers: this.steamer.snapshot(),
      plates: this.plates.snapshot(),
      customers: this.customers.snapshot(),
      cockroach: cloneCockroach(this.cockroach),
      upgrades: cloneUpgrades(this.upgrades),
      steamThresholds: this.steamer.getThresholds(this.upgrades),
      settlement: cloneSettlement(this.settlement),
      comboCount: this.comboCount,
      elapsedTime: this.elapsedTime,
      statusHint: this.statusHint,
    };
  }

  exportSaveData(muted: boolean = false): SaveData {
    return {
      version: this.config.saveVersion,
      day: this.day,
      coins: this.coins,
      totalServed: this.totalServed,
      bestDayRevenue: this.bestDayRevenue,
      upgrades: cloneUpgrades(this.upgrades),
      muted: muted,
      updatedAt: Date.now(),
    };
  }

  loadSaveData(data: SaveData | null): void {
    if (!data || typeof data !== 'object') return;
    if (typeof data.day === 'number' && data.day >= 1) {
      this.day = Math.floor(data.day);
    }
    if (typeof data.coins === 'number' && data.coins >= 0) {
      this.coins = Math.floor(data.coins);
    }
    if (typeof data.totalServed === 'number' && data.totalServed >= 0) {
      this.totalServed = Math.floor(data.totalServed);
    }
    if (typeof data.bestDayRevenue === 'number' && data.bestDayRevenue >= 0) {
      this.bestDayRevenue = Math.floor(data.bestDayRevenue);
    }
    if (data.upgrades && typeof data.upgrades === 'object') {
      this.upgrades = cloneUpgrades(data.upgrades);
    }
    this.phase = 'TITLE';
    this.paused = false;
    this.settlement = null;
  }

  private beginDay(day: number): void {
    this.day = day;
    this.phase = 'PLAYING';
    this.paused = false;
    this.timeLeft = this.config.dayDurationSec;
    this.elapsedDayTime = 0;

    this.daySalesRevenue = 0;
    this.dayTips = 0;
    this.dayWasteCost = 0;
    this.dayPenalties = 0;
    this.dayServedCount = 0;
    this.dayPerfectCount = 0;
    this.dayCockroachesSlapped = 0;
    this.dayRunnersCaught = 0;
    this.comboCount = 0;

    this.selectedPlate = null;
    this.slapMode = false;
    this.statusHint = '';
    this.statusHintTimer = 0;
    this.cockroach = createInactiveCockroach();
    this.settlement = null;
    this.eventQueue = [];

    if (this.hooks.drinkStation && typeof this.hooks.drinkStation.onDayStart === 'function') {
      this.hooks.drinkStation.onDayStart(day);
    }

    this.steamer.resetForDay(this.upgrades, this.eventQueue);
    this.plates.reset();
    this.customers.resetForDay();
    this.scheduler.resetForDay(day);
    this.emit({ type: 'GAME_START', day: day });
  }

  private isPlayablePhase(): boolean {
    return this.phase === 'PLAYING' || this.phase === 'DAY_DRAINING';
  }

  private tryCommitScrape(drawerIdx: 0 | 1): boolean {
    const drawer = this.steamer.getDrawerRef(drawerIdx);
    if (drawer.status !== 'READY_TO_SCRAPE') return false;

    const quality = drawer.quality === 'OVERCOOKED' ? 'OVERCOOKED' : 'PERFECT';
    const plateIdx = this.plates.placeRollOnEmptyPlate(drawer.toppings, quality);
    if (plateIdx === null) {
      this.steamer.resetScrapeProgress(drawerIdx);
      const text = this.config.lines.noEmptyPlate;
      this.emit({ type: 'NO_EMPTY_PLATE', text: text });
      this.setHint(text);
      return false;
    }

    this.steamer.consumeScrapedRoll(drawerIdx, this.upgrades, this.eventQueue);
    this.selectedPlate = plateIdx;
    this.emit({
      type: 'SCRAPE_DONE',
      drawerIdx: drawerIdx,
      plateIdx: plateIdx,
      quality: quality,
    });
    return true;
  }

  private catchRunner(slot: 0 | 1 | 2): boolean {
    const runner = this.customers.getCustomerRef(slot);
    if (!runner || runner.state !== 'FLEEING') return false;

    const amount = Math.round(runner.order.basePrice * this.config.runnerPriceMultiplier);
    const text = this.rng.pick(this.config.lines.runnerCaught);

    this.customers.removeCustomer(slot);
    this.daySalesRevenue += amount;
    this.coins += amount;
    this.dayServedCount += 1;
    this.totalServed += 1;
    this.dayRunnersCaught += 1;
    this.comboCount += 1;

    this.emit({
      type: 'RUNNER_CAUGHT',
      slot: slot,
      amount: amount,
      text: text,
    });
    this.emit({
      type: 'ORDER_SERVED',
      slot: slot,
      plateIdx: 0,
      amount: amount,
      quality: 'PERFECT',
      speedTip: 0,
      isRunnerCaught: true,
      text: text,
    });
    return true;
  }

  private spawnCockroach(): void {
    this.cockroach = {
      active: true,
      x: this.rng.range(0.22, 0.78),
      y: this.rng.range(0.42, 0.56),
      vx: (this.rng.chance(0.5) ? 1 : -1) * this.rng.range(0.14, 0.22),
      vy: (this.rng.chance(0.5) ? 1 : -1) * this.rng.range(0.05, 0.1),
      aliveTime: 0,
      wigglePhase: 0,
    };
    this.emit({ type: 'COCKROACH_SPAWNED', text: this.config.lines.cockroachSpawn });
    this.setHint(this.config.lines.cockroachSpawn);
  }

  private updateCockroach(dt: number): void {
    const c = this.cockroach;
    c.aliveTime += dt;
    c.wigglePhase += dt * 18;
    c.x += c.vx * dt;
    c.y += c.vy * dt;

    if (c.x < 0.12) {
      c.x = 0.12;
      c.vx = Math.abs(c.vx);
    } else if (c.x > 0.88) {
      c.x = 0.88;
      c.vx = -Math.abs(c.vx);
    }

    if (c.y < 0.36) {
      c.y = 0.36;
      c.vy = Math.abs(c.vy);
    } else if (c.y > 0.6) {
      c.y = 0.6;
      c.vy = -Math.abs(c.vy);
    }
  }

  private finalizeSettlement(): void {
    const targetCoins = getDayTarget(this.day);
    let rent = 0;
    if (this.hooks.rentCycle && typeof this.hooks.rentCycle.getDayRent === 'function') {
      rent = Math.max(0, Math.round(this.hooks.rentCycle.getDayRent(this.day)));
      this.dayPenalties += rent;
      this.coins = Math.max(0, this.coins - rent);
    }

    const netIncome = this.daySalesRevenue + this.dayTips - this.dayWasteCost - this.dayPenalties;
    if (netIncome > this.bestDayRevenue) {
      this.bestDayRevenue = netIncome;
    }

    const perfectRate = this.dayServedCount > 0 ? this.dayPerfectCount / this.dayServedCount : 0;
    const targetMet = netIncome >= targetCoins;
    const customersLeftAngry = this.customers.getCustomersLeftAngry();

    let rating: 'S' | 'A' | 'B' | 'C' = 'C';
    if (targetMet && perfectRate >= 0.8 && customersLeftAngry === 0) {
      rating = 'S';
    } else if (targetMet && perfectRate >= 0.6) {
      rating = 'A';
    } else if (targetMet) {
      rating = 'B';
    }

    let summary: SettlementSummary = {
      day: this.day,
      targetCoins: targetCoins,
      targetMet: targetMet,
      revenue: this.daySalesRevenue,
      wasteCost: this.dayWasteCost,
      tips: this.dayTips,
      penalties: this.dayPenalties,
      netIncome: netIncome,
      totalCoins: this.coins,
      servedCount: this.dayServedCount,
      perfectCount: this.dayPerfectCount,
      perfectRate: perfectRate,
      burntCount: this.steamer.getBurntCount(),
      cockroachesSlapped: this.dayCockroachesSlapped,
      runnersCaught: this.dayRunnersCaught,
      runnersEscaped: this.customers.getRunnersEscaped(),
      customersLeftAngry: customersLeftAngry,
      rating: rating,
    };

    if (this.hooks.rentCycle && typeof this.hooks.rentCycle.onSettlement === 'function') {
      summary = this.hooks.rentCycle.onSettlement(summary);
    }

    this.settlement = summary;
    this.cockroach.active = false;
    this.slapMode = false;
    this.phase = 'SETTLEMENT';
    this.emit({ type: 'SETTLEMENT_READY', summary: cloneSettlement(summary) as SettlementSummary });
  }

  private setSlapMode(active: boolean): void {
    if (this.slapMode === active) return;
    this.slapMode = active;
    this.emit({ type: 'SLAP_MODE_CHANGED', active: active });
  }

  private emit(event: EngineEvent): void {
    this.eventQueue.push(event);
  }

  private emitHint(text: string): void {
    this.setHint(text);
    this.emit({ type: 'ERROR_HINT', text: text });
  }

  private setHint(text: string): void {
    this.statusHint = text;
    this.statusHintTimer = 2.4;
  }

  private syncLatestHintFromQueue(): void {
    for (let i = this.eventQueue.length - 1; i >= 0; i -= 1) {
      const ev = this.eventQueue[i];
      if (ev.type === 'ERROR_HINT') {
        this.setHint(ev.text);
        return;
      }
      if (ev.type === 'STEAM_BURNT') {
        this.setHint(this.config.lines.burnt);
        return;
      }
    }
  }
}
