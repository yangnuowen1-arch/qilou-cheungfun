import type {
  ExtensionHooks,
  GameConfig,
  OrderSpec,
  PlateState,
  RollQuality,
  ServeFailureReason,
  ToppingType,
} from '../config/types';
import { SeededRng } from './rng';

function createEmptyPlate(index: 0 | 1): PlateState {
  return {
    index: index,
    status: 'EMPTY',
    toppings: [],
    quality: null,
    hasSauce: false,
  };
}

function clonePlate(p: PlateState): PlateState {
  return {
    index: p.index,
    status: p.status,
    toppings: p.toppings.slice(),
    quality: p.quality,
    hasSauce: p.hasSauce,
  };
}

export function containsTopping(list: readonly ToppingType[], topping: ToppingType): boolean {
  for (let i = 0; i < list.length; i += 1) {
    if (list[i] === topping) return true;
  }
  return false;
}

function sameToppingSet(a: readonly ToppingType[], b: readonly ToppingType[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (!containsTopping(b, a[i])) return false;
  }
  for (let i = 0; i < b.length; i += 1) {
    if (!containsTopping(a, b[i])) return false;
  }
  return true;
}

export function generateOrder(
  rng: SeededRng,
  config: GameConfig,
  orderSeq: number,
  hooks: ExtensionHooks
): OrderSpec {
  const recipe = rng.pick(config.recipes);
  const noScallion = rng.chance(config.noScallionRate);
  const requiredToppings: ToppingType[] = recipe.mainToppings.slice();
  if (!noScallion) {
    requiredToppings.push('scallion');
  }

  let order: OrderSpec = {
    id: recipe.id + '_' + String(orderSeq),
    label: recipe.label,
    mainToppings: recipe.mainToppings.slice(),
    requiredToppings: requiredToppings,
    noScallion: noScallion,
    basePrice: recipe.basePrice,
  };

  if (hooks.drinkStation && typeof hooks.drinkStation.onOrderCreated === 'function') {
    order = hooks.drinkStation.onOrderCreated(order);
  }

  return order;
}

export type ServeEvaluation =
  | {
      ok: true;
      baseAmount: number;
      speedTip: number;
      totalAmount: number;
      quality: RollQuality;
    }
  | {
      ok: false;
      reason: ServeFailureReason;
    };

export interface ServeEvalOptions {
  headSoy: boolean;
  patienceRatio: number;
  config: GameConfig;
  hooks: ExtensionHooks;
}

export function evaluateServe(
  plate: PlateState,
  order: OrderSpec,
  options: ServeEvalOptions
): ServeEvaluation {
  if (plate.status === 'EMPTY') {
    return { ok: false, reason: 'WRONG_TOPPINGS' };
  }

  if (!plate.hasSauce || plate.status !== 'SAUCED') {
    return { ok: false, reason: 'MISSING_SAUCE' };
  }

  if (order.noScallion && containsTopping(plate.toppings, 'scallion')) {
    return { ok: false, reason: 'WRONG_SCALLION' };
  }

  if (!sameToppingSet(plate.toppings, order.requiredToppings)) {
    return { ok: false, reason: 'WRONG_TOPPINGS' };
  }

  const quality: RollQuality = plate.quality === 'OVERCOOKED' ? 'OVERCOOKED' : 'PERFECT';
  let base = order.basePrice;

  if (options.hooks.drinkStation && typeof options.hooks.drinkStation.getBonusPrice === 'function') {
    base += options.hooks.drinkStation.getBonusPrice(order);
  }

  if (options.headSoy && quality === 'PERFECT') {
    base += options.config.headSoyPerfectBonus;
  }

  if (options.hooks.sauceFaction && typeof options.hooks.sauceFaction.getPriceModifier === 'function') {
    base = options.hooks.sauceFaction.getPriceModifier(quality, base);
  }

  const finalBase =
    quality === 'OVERCOOKED'
      ? Math.round(base * options.config.overcookedPriceMultiplier)
      : Math.round(base);

  const speedTip =
    options.patienceRatio >= options.config.speedTipPatienceRatio
      ? options.config.speedTipCoins
      : 0;

  return {
    ok: true,
    baseAmount: finalBase,
    speedTip: speedTip,
    totalAmount: finalBase + speedTip,
    quality: quality,
  };
}

export class PlateManager {
  private plates: [PlateState, PlateState];

  constructor() {
    this.plates = [createEmptyPlate(0), createEmptyPlate(1)];
  }

  reset(): void {
    this.plates = [createEmptyPlate(0), createEmptyPlate(1)];
  }

  getPlateRef(idx: 0 | 1): PlateState {
    return this.plates[idx];
  }

  snapshot(): [PlateState, PlateState] {
    return [clonePlate(this.plates[0]), clonePlate(this.plates[1])];
  }

  placeRollOnEmptyPlate(toppings: ToppingType[], quality: RollQuality): 0 | 1 | null {
    for (let i = 0; i < 2; i += 1) {
      const idx = i as 0 | 1;
      if (this.plates[idx].status === 'EMPTY') {
        this.plates[idx] = {
          index: idx,
          status: 'PLATED',
          toppings: toppings.slice(),
          quality: quality,
          hasSauce: false,
        };
        return idx;
      }
    }
    return null;
  }

  applySauce(plateIdx?: 0 | 1): 0 | 1 | null {
    if (plateIdx === 0 || plateIdx === 1) {
      const p = this.plates[plateIdx];
      if (p.status === 'PLATED') {
        p.status = 'SAUCED';
        p.hasSauce = true;
        return plateIdx;
      }
      return null;
    }

    for (let i = 0; i < 2; i += 1) {
      const idx = i as 0 | 1;
      if (this.plates[idx].status === 'PLATED') {
        this.plates[idx].status = 'SAUCED';
        this.plates[idx].hasSauce = true;
        return idx;
      }
    }
    return null;
  }

  clearPlate(idx: 0 | 1): boolean {
    if (this.plates[idx].status === 'EMPTY') return false;
    this.plates[idx] = createEmptyPlate(idx);
    return true;
  }
}
