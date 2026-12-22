export type MainToppingType = 'egg' | 'meat' | 'lettuce';

export type ToppingType = MainToppingType | 'scallion';

export type DrawerStatus =
  | 'EMPTY'
  | 'POURING'
  | 'BATTER_READY'
  | 'STEAMING'
  | 'UNDERCOOKED_OUT'
  | 'READY_TO_SCRAPE'
  | 'BURNT_OUT';

export type RollQuality = 'PERFECT' | 'OVERCOOKED';

export type PlateStatus = 'EMPTY' | 'PLATED' | 'SAUCED';

export type CustomerState = 'WAITING' | 'FLEEING';

export type CustomerArchetype = 'office' | 'auntie' | 'student' | 'runner';

export type CustomerMood = 'neutral' | 'happy' | 'angry' | 'panic';

export type UpgradeId = 'stone_mill' | 'copper_tray' | 'head_soy' | 'arcade_fan';

export type GamePhase = 'TITLE' | 'PLAYING' | 'DAY_DRAINING' | 'SETTLEMENT';

export type ToolId =
  | 'batter'
  | 'egg'
  | 'meat'
  | 'lettuce'
  | 'scallion'
  | 'sauce'
  | 'slipper'
  | 'trash';

export interface DrawerState {
  index: 0 | 1;
  status: DrawerStatus;
  isPulledOut: boolean;
  pourTimer: number;
  pourDuration: number;
  steamTime: number;
  toppings: ToppingType[];
  scrapeProgress: number;
  quality: RollQuality | null;
}

export interface PlateState {
  index: 0 | 1;
  status: PlateStatus;
  toppings: ToppingType[];
  quality: RollQuality | null;
  hasSauce: boolean;
}

export interface OrderSpec {
  id: string;
  label: string;
  mainToppings: MainToppingType[];
  requiredToppings: ToppingType[];
  noScallion: boolean;
  basePrice: number;
}

export interface CustomerEntity {
  id: number;
  slot: 0 | 1 | 2;
  name: string;
  archetype: CustomerArchetype;
  order: OrderSpec;
  state: CustomerState;
  patience: number;
  maxPatience: number;
  isRunner: boolean;
  fleeTimer: number;
  fleeDuration: number;
  fleeProgress: number;
  bubbleText: string;
  bubbleTimer: number;
  mood: CustomerMood;
  enteredAt: number;
}

export interface CockroachEvent {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  aliveTime: number;
  wigglePhase: number;
}

export interface UpgradeState {
  stone_mill: boolean;
  copper_tray: boolean;
  head_soy: boolean;
  arcade_fan: boolean;
}

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  shortDesc: string;
  cost: number;
  cantoneseTag: string;
}

export interface RecipeDefinition {
  id: string;
  label: string;
  mainToppings: MainToppingType[];
  basePrice: number;
}

export interface SettlementSummary {
  day: number;
  targetCoins: number;
  targetMet: boolean;
  revenue: number;
  wasteCost: number;
  tips: number;
  penalties: number;
  netIncome: number;
  totalCoins: number;
  servedCount: number;
  perfectCount: number;
  perfectRate: number;
  burntCount: number;
  cockroachesSlapped: number;
  runnersCaught: number;
  runnersEscaped: number;
  customersLeftAngry: number;
  rating: 'S' | 'A' | 'B' | 'C';
}

export interface SaveData {
  version: number;
  day: number;
  coins: number;
  totalServed: number;
  bestDayRevenue: number;
  upgrades: UpgradeState;
  muted: boolean;
  updatedAt: number;
}

export interface SteamThresholds {
  rawEnd: number;
  perfectEnd: number;
  overcookedEnd: number;
}

export interface EngineSnapshot {
  phase: GamePhase;
  paused: boolean;
  day: number;
  timeLeft: number;
  dayDuration: number;
  coins: number;
  dayRevenue: number;
  dayTarget: number;
  wasteCost: number;
  activeDrawer: 0 | 1;
  selectedPlate: 0 | 1 | null;
  slapMode: boolean;
  drawers: [DrawerState, DrawerState];
  plates: [PlateState, PlateState];
  customers: [CustomerEntity | null, CustomerEntity | null, CustomerEntity | null];
  cockroach: CockroachEvent;
  upgrades: UpgradeState;
  steamThresholds: SteamThresholds;
  settlement: SettlementSummary | null;
  comboCount: number;
  elapsedTime: number;
  statusHint: string;
}

export type ServeFailureReason = 'MISSING_SAUCE' | 'WRONG_SCALLION' | 'WRONG_TOPPINGS';

export type EngineEvent =
  | { type: 'GAME_START'; day: number }
  | { type: 'DAY_DRAIN_START'; day: number }
  | { type: 'SETTLEMENT_READY'; summary: SettlementSummary }
  | { type: 'POUR_START'; drawerIdx: 0 | 1 }
  | { type: 'POUR_DONE'; drawerIdx: 0 | 1; auto: boolean }
  | { type: 'TOPPING_ADDED'; drawerIdx: 0 | 1; topping: ToppingType }
  | { type: 'DRAWER_TOGGLED'; drawerIdx: 0 | 1; isPulledOut: boolean }
  | { type: 'STEAM_START'; drawerIdx: 0 | 1 }
  | { type: 'STEAM_PERFECT'; drawerIdx: 0 | 1 }
  | { type: 'STEAM_OVERCOOKED'; drawerIdx: 0 | 1 }
  | { type: 'STEAM_BURNT'; drawerIdx: 0 | 1 }
  | { type: 'SCRAPE_DONE'; drawerIdx: 0 | 1; plateIdx: 0 | 1; quality: RollQuality }
  | { type: 'NO_EMPTY_PLATE'; text: string }
  | { type: 'SAUCE_APPLIED'; plateIdx: 0 | 1 }
  | {
      type: 'ORDER_SERVED';
      slot: 0 | 1 | 2;
      plateIdx: 0 | 1;
      amount: number;
      quality: RollQuality;
      speedTip: number;
      isRunnerCaught: boolean;
      text: string;
    }
  | {
      type: 'ORDER_REJECTED';
      slot: 0 | 1 | 2;
      plateIdx: 0 | 1;
      reason: ServeFailureReason;
      text: string;
    }
  | { type: 'TRASHED'; target: 'drawer' | 'plate'; index: 0 | 1; penalty: number }
  | { type: 'CUSTOMER_SPAWNED'; slot: 0 | 1 | 2; customerId: number; isRunner: boolean }
  | { type: 'CUSTOMER_LEFT'; slot: 0 | 1 | 2; customerId: number; reason: 'PATIENCE' | 'RUNNER_ESCAPED'; text: string }
  | { type: 'COCKROACH_SPAWNED'; text: string }
  | { type: 'COCKROACH_SLAPPED'; tip: number; text: string }
  | { type: 'RUNNER_FLEEING'; slot: 0 | 1 | 2; text: string }
  | { type: 'RUNNER_CAUGHT'; slot: 0 | 1 | 2; amount: number; text: string }
  | { type: 'UPGRADE_PURCHASED'; id: UpgradeId; cost: number }
  | { type: 'SLAP_MODE_CHANGED'; active: boolean }
  | { type: 'ERROR_HINT'; text: string };

export interface DrinkStationHook {
  onDayStart?(day: number): void;
  onOrderCreated?(order: OrderSpec): OrderSpec;
  getBonusPrice?(order: OrderSpec): number;
}

export interface SauceFactionHook {
  id?: string;
  getPriceModifier?(quality: RollQuality, basePrice: number): number;
  getLabel?(): string;
}

export interface RentCycleHook {
  getDayRent?(day: number): number;
  onSettlement?(summary: SettlementSummary): SettlementSummary;
}

export interface HumidityFogHook {
  getSteamSpeedMultiplier?(day: number, elapsedSec: number): number;
  getFogIntensity?(day: number, elapsedSec: number): number;
}

export interface ExtensionHooks {
  drinkStation?: DrinkStationHook;
  sauceFaction?: SauceFactionHook;
  rentCycle?: RentCycleHook;
  humidityFog?: HumidityFogHook;
}

export interface CantoneseLines {
  orderNoScallion: string[];
  orderNormal: string[];
  urgent: string[];
  servePerfect: string[];
  serveOvercooked: string[];
  serveThankYou: string[];
  runnerShout: string[];
  runnerCaught: string[];
  runnerEscaped: string[];
  missingSauce: string;
  noEmptyPlate: string;
  burnt: string;
  wrongScallion: string;
  wrongToppings: string;
  cockroachSpawn: string;
  cockroachSlap: string;
  angryLeave: string;
  drawerBusyHint: string;
  drawerRawHint: string;
  batterFirstHint: string;
  duplicateToppingHint: string;
  noPlatedPlateHint: string;
  needSlipperHint: string;
}

export interface GameConfig {
  dayDurationSec: number;
  pourDurationSec: number;
  steamRawEndSec: number;
  steamPerfectEndSec: number;
  steamPerfectEndUpgradedSec: number;
  steamOvercookedEndSec: number;
  steamOvercookedEndUpgradedSec: number;
  overcookedPriceMultiplier: number;
  headSoyPerfectBonus: number;
  speedTipPatienceRatio: number;
  speedTipCoins: number;
  noScallionRate: number;
  maxCustomers: number;
  baseCustomerPatienceSec: number;
  arcadeFanPatienceMultiplier: number;
  customerSpawnMinSec: number;
  customerSpawnMaxSec: number;
  cockroachPatienceMultiplier: number;
  cockroachTriggerDayTimeLeftSec: number;
  cockroachCooldownSec: number;
  runnerEscapeSec: number;
  runnerPriceMultiplier: number;
  runnerCooldownSec: number;
  hygieneTipCoins: number;
  wastePlateCost: number;
  wasteDrawerCost: number;
  rejectPatiencePenaltyRatio: number;
  scrapeCommitThreshold: number;
  day1TargetCoins: number;
  day2TargetCoins: number;
  dayTargetIncrement: number;
  recipes: RecipeDefinition[];
  upgrades: UpgradeDefinition[];
  lines: CantoneseLines;
  customerNames: string[];
  saveVersion: number;
}
