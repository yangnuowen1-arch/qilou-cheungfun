import type {
  DrawerState,
  EngineEvent,
  GameConfig,
  RollQuality,
  SteamThresholds,
  ToppingType,
  UpgradeState,
} from '../config/types';

function createEmptyDrawer(index: 0 | 1): DrawerState {
  return {
    index: index,
    status: 'EMPTY',
    isPulledOut: true,
    pourTimer: 0,
    pourDuration: 0,
    steamTime: 0,
    toppings: [],
    scrapeProgress: 0,
    quality: null,
  };
}

function cloneDrawer(d: DrawerState): DrawerState {
  return {
    index: d.index,
    status: d.status,
    isPulledOut: d.isPulledOut,
    pourTimer: d.pourTimer,
    pourDuration: d.pourDuration,
    steamTime: d.steamTime,
    toppings: d.toppings.slice(),
    scrapeProgress: d.scrapeProgress,
    quality: d.quality,
  };
}

function hasTopping(list: ToppingType[], target: ToppingType): boolean {
  for (let i = 0; i < list.length; i += 1) {
    if (list[i] === target) return true;
  }
  return false;
}

export class SteamerSystem {
  private drawers: [DrawerState, DrawerState];
  private activeDrawer: 0 | 1 = 0;
  private readonly config: GameConfig;
  private burntCount = 0;

  constructor(config: GameConfig) {
    this.config = config;
    this.drawers = [createEmptyDrawer(0), createEmptyDrawer(1)];
  }

  getThresholds(upgrades: UpgradeState): SteamThresholds {
    return {
      rawEnd: this.config.steamRawEndSec,
      perfectEnd: upgrades.copper_tray
        ? this.config.steamPerfectEndUpgradedSec
        : this.config.steamPerfectEndSec,
      overcookedEnd: upgrades.copper_tray
        ? this.config.steamOvercookedEndUpgradedSec
        : this.config.steamOvercookedEndSec,
    };
  }

  getActiveDrawer(): 0 | 1 {
    return this.activeDrawer;
  }

  setActiveDrawer(idx: 0 | 1): void {
    this.activeDrawer = idx;
  }

  getBurntCount(): number {
    return this.burntCount;
  }

  getDrawerRef(idx: 0 | 1): DrawerState {
    return this.drawers[idx];
  }

  snapshot(): [DrawerState, DrawerState] {
    return [cloneDrawer(this.drawers[0]), cloneDrawer(this.drawers[1])];
  }

  resetForDay(upgrades: UpgradeState, events: EngineEvent[]): void {
    this.drawers = [createEmptyDrawer(0), createEmptyDrawer(1)];
    this.activeDrawer = 0;
    this.burntCount = 0;
    if (upgrades.stone_mill) {
      this.autoFillIfNeeded(0, upgrades, events);
      this.autoFillIfNeeded(1, upgrades, events);
    }
  }

  onUpgradePurchased(upgrades: UpgradeState, events: EngineEvent[]): void {
    if (upgrades.stone_mill) {
      this.autoFillIfNeeded(0, upgrades, events);
      this.autoFillIfNeeded(1, upgrades, events);
    }
  }

  step(dt: number, upgrades: UpgradeState, steamSpeedMultiplier: number, events: EngineEvent[]): void {
    const thresholds = this.getThresholds(upgrades);
    const speed = steamSpeedMultiplier > 0 ? steamSpeedMultiplier : 1;

    for (let i = 0; i < 2; i += 1) {
      const idx = i as 0 | 1;
      const d = this.drawers[idx];

      if (d.status === 'POURING') {
        d.pourTimer += dt;
        if (d.pourTimer >= d.pourDuration) {
          d.pourTimer = d.pourDuration;
          d.status = 'BATTER_READY';
          events.push({ type: 'POUR_DONE', drawerIdx: idx, auto: false });
        }
      } else if (d.status === 'STEAMING') {
        const prevTime = d.steamTime;
        d.steamTime += dt * speed;

        if (prevTime < thresholds.rawEnd && d.steamTime >= thresholds.rawEnd) {
          d.quality = 'PERFECT';
          events.push({ type: 'STEAM_PERFECT', drawerIdx: idx });
        } else if (prevTime < thresholds.perfectEnd && d.steamTime >= thresholds.perfectEnd) {
          d.quality = 'OVERCOOKED';
          events.push({ type: 'STEAM_OVERCOOKED', drawerIdx: idx });
        } else if (d.steamTime >= thresholds.rawEnd && d.steamTime < thresholds.perfectEnd) {
          d.quality = 'PERFECT';
        } else if (d.steamTime >= thresholds.perfectEnd && d.steamTime < thresholds.overcookedEnd) {
          d.quality = 'OVERCOOKED';
        }

        if (prevTime < thresholds.overcookedEnd && d.steamTime >= thresholds.overcookedEnd) {
          d.status = 'BURNT_OUT';
          d.quality = null;
          this.burntCount += 1;
          events.push({ type: 'STEAM_BURNT', drawerIdx: idx });
        }
      } else if (d.status === 'EMPTY' && d.isPulledOut && upgrades.stone_mill) {
        this.autoFillIfNeeded(idx, upgrades, events);
      }
    }
  }

  pourBatter(upgrades: UpgradeState, events: EngineEvent[]): boolean {
    let targetIdx: 0 | 1 | null = null;
    const active = this.drawers[this.activeDrawer];

    if (active.isPulledOut && active.status === 'EMPTY') {
      targetIdx = this.activeDrawer;
    } else {
      for (let i = 0; i < 2; i += 1) {
        const idx = i as 0 | 1;
        if (this.drawers[idx].isPulledOut && this.drawers[idx].status === 'EMPTY') {
          targetIdx = idx;
          break;
        }
      }
    }

    if (targetIdx === null) {
      events.push({ type: 'ERROR_HINT', text: this.config.lines.drawerBusyHint });
      return false;
    }

    const d = this.drawers[targetIdx];
    this.activeDrawer = targetIdx;

    if (upgrades.stone_mill) {
      d.pourDuration = 0;
      d.pourTimer = 0;
      d.status = 'BATTER_READY';
      events.push({ type: 'POUR_DONE', drawerIdx: targetIdx, auto: true });
      return true;
    }

    d.status = 'POURING';
    d.pourTimer = 0;
    d.pourDuration = this.config.pourDurationSec;
    d.toppings = [];
    d.steamTime = 0;
    d.scrapeProgress = 0;
    d.quality = null;
    events.push({ type: 'POUR_START', drawerIdx: targetIdx });
    return true;
  }

  addTopping(topping: ToppingType, events: EngineEvent[]): boolean {
    const targetIdx = this.resolveToppingDrawer();
    if (targetIdx === null) {
      const anyEmpty =
        (this.drawers[0].isPulledOut && this.drawers[0].status === 'EMPTY') ||
        (this.drawers[1].isPulledOut && this.drawers[1].status === 'EMPTY');
      events.push({
        type: 'ERROR_HINT',
        text: anyEmpty ? this.config.lines.batterFirstHint : this.config.lines.drawerBusyHint,
      });
      return false;
    }

    const d = this.drawers[targetIdx];
    if (hasTopping(d.toppings, topping)) {
      events.push({ type: 'ERROR_HINT', text: this.config.lines.duplicateToppingHint });
      return false;
    }

    this.activeDrawer = targetIdx;
    d.toppings.push(topping);
    events.push({ type: 'TOPPING_ADDED', drawerIdx: targetIdx, topping: topping });
    return true;
  }

  tapDrawer(idx: 0 | 1, upgrades: UpgradeState, events: EngineEvent[]): void {
    this.activeDrawer = idx;
    const d = this.drawers[idx];
    if (!d.isPulledOut || d.status === 'STEAMING') {
      this.togglePushPull(idx, upgrades, events);
    }
  }

  togglePushPull(idx: 0 | 1, upgrades: UpgradeState, events: EngineEvent[]): void {
    const d = this.drawers[idx];
    const thresholds = this.getThresholds(upgrades);
    this.activeDrawer = idx;

    if (d.status === 'POURING') {
      events.push({ type: 'ERROR_HINT', text: this.config.lines.drawerBusyHint });
      return;
    }

    if (d.status === 'READY_TO_SCRAPE') {
      if (!d.isPulledOut) {
        d.isPulledOut = true;
        events.push({ type: 'DRAWER_TOGGLED', drawerIdx: idx, isPulledOut: true });
      }
      return;
    }

    if (d.status === 'BURNT_OUT') {
      if (!d.isPulledOut) {
        d.isPulledOut = true;
        events.push({ type: 'DRAWER_TOGGLED', drawerIdx: idx, isPulledOut: true });
      } else {
        events.push({ type: 'ERROR_HINT', text: this.config.lines.burnt });
      }
      return;
    }

    if (d.status === 'STEAMING') {
      d.isPulledOut = true;
      events.push({ type: 'DRAWER_TOGGLED', drawerIdx: idx, isPulledOut: true });
      if (d.steamTime < thresholds.rawEnd) {
        d.status = 'UNDERCOOKED_OUT';
        d.quality = null;
        events.push({ type: 'ERROR_HINT', text: this.config.lines.drawerRawHint });
      } else if (d.steamTime < thresholds.perfectEnd) {
        d.status = 'READY_TO_SCRAPE';
        d.quality = 'PERFECT';
        d.scrapeProgress = 0;
      } else if (d.steamTime < thresholds.overcookedEnd) {
        d.status = 'READY_TO_SCRAPE';
        d.quality = 'OVERCOOKED';
        d.scrapeProgress = 0;
      } else {
        d.status = 'BURNT_OUT';
        d.quality = null;
      }
      return;
    }

    if (d.status === 'BATTER_READY' || d.status === 'UNDERCOOKED_OUT') {
      d.isPulledOut = false;
      d.status = 'STEAMING';
      events.push({ type: 'DRAWER_TOGGLED', drawerIdx: idx, isPulledOut: false });
      events.push({ type: 'STEAM_START', drawerIdx: idx });
      return;
    }

    // EMPTY drawer: allow clean push/pull toggle; stone_mill auto-fills on pull-out.
    d.isPulledOut = !d.isPulledOut;
    events.push({ type: 'DRAWER_TOGGLED', drawerIdx: idx, isPulledOut: d.isPulledOut });
    if (d.isPulledOut) {
      this.autoFillIfNeeded(idx, upgrades, events);
    }
  }

  setScrapeProgress(idx: 0 | 1, progress: number): boolean {
    const d = this.drawers[idx];
    if (d.status !== 'READY_TO_SCRAPE' || !d.isPulledOut) {
      return false;
    }
    const clamped = progress < 0 ? 0 : progress > 1 ? 1 : progress;
    d.scrapeProgress = clamped;
    return clamped >= 1;
  }

  canCommitScrape(idx: 0 | 1): boolean {
    const d = this.drawers[idx];
    return (
      d.status === 'READY_TO_SCRAPE' &&
      d.isPulledOut &&
      d.scrapeProgress >= this.config.scrapeCommitThreshold
    );
  }

  resetScrapeProgress(idx: 0 | 1): void {
    this.drawers[idx].scrapeProgress = 0;
  }

  consumeScrapedRoll(
    idx: 0 | 1,
    upgrades: UpgradeState,
    events: EngineEvent[]
  ): { toppings: ToppingType[]; quality: RollQuality } | null {
    const d = this.drawers[idx];
    if (d.status !== 'READY_TO_SCRAPE') return null;

    const quality: RollQuality = d.quality === 'OVERCOOKED' ? 'OVERCOOKED' : 'PERFECT';
    const toppings = d.toppings.slice();

    this.clearToEmpty(idx, true);
    this.autoFillIfNeeded(idx, upgrades, events);

    return { toppings: toppings, quality: quality };
  }

  hasTrashableContent(idx: 0 | 1): boolean {
    const status = this.drawers[idx].status;
    return status !== 'EMPTY';
  }

  trashDrawer(idx: 0 | 1, upgrades: UpgradeState, events: EngineEvent[]): boolean {
    const d = this.drawers[idx];
    if (d.status === 'EMPTY') return false;

    this.clearToEmpty(idx, true);
    this.autoFillIfNeeded(idx, upgrades, events);
    return true;
  }

  private resolveToppingDrawer(): 0 | 1 | null {
    const active = this.drawers[this.activeDrawer];
    if (active.isPulledOut && active.status === 'BATTER_READY') {
      return this.activeDrawer;
    }

    const otherIdx: 0 | 1 = this.activeDrawer === 0 ? 1 : 0;
    const other = this.drawers[otherIdx];
    if (other.isPulledOut && other.status === 'BATTER_READY') {
      return otherIdx;
    }

    return null;
  }

  private clearToEmpty(idx: 0 | 1, pulledOut: boolean): void {
    const d = this.drawers[idx];
    d.status = 'EMPTY';
    d.isPulledOut = pulledOut;
    d.pourTimer = 0;
    d.pourDuration = 0;
    d.steamTime = 0;
    d.toppings = [];
    d.scrapeProgress = 0;
    d.quality = null;
  }

  private autoFillIfNeeded(idx: 0 | 1, upgrades: UpgradeState, events: EngineEvent[]): void {
    if (!upgrades.stone_mill) return;
    const d = this.drawers[idx];
    if (d.status !== 'EMPTY' || !d.isPulledOut) return;

    d.status = 'BATTER_READY';
    d.pourTimer = 0;
    d.pourDuration = 0;
    d.steamTime = 0;
    d.toppings = [];
    d.scrapeProgress = 0;
    d.quality = null;
    events.push({ type: 'POUR_DONE', drawerIdx: idx, auto: true });
  }
}
