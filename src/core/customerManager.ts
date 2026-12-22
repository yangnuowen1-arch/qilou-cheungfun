import type {
  CustomerArchetype,
  CustomerEntity,
  EngineEvent,
  ExtensionHooks,
  GameConfig,
  UpgradeState,
} from '../config/types';
import { generateOrder } from './plateAndOrder';
import { SeededRng } from './rng';

function cloneCustomer(c: CustomerEntity | null): CustomerEntity | null {
  if (!c) return null;
  return {
    id: c.id,
    slot: c.slot,
    name: c.name,
    archetype: c.archetype,
    order: {
      id: c.order.id,
      label: c.order.label,
      mainToppings: c.order.mainToppings.slice(),
      requiredToppings: c.order.requiredToppings.slice(),
      noScallion: c.order.noScallion,
      basePrice: c.order.basePrice,
    },
    state: c.state,
    patience: c.patience,
    maxPatience: c.maxPatience,
    isRunner: c.isRunner,
    fleeTimer: c.fleeTimer,
    fleeDuration: c.fleeDuration,
    fleeProgress: c.fleeProgress,
    bubbleText: c.bubbleText,
    bubbleTimer: c.bubbleTimer,
    mood: c.mood,
    enteredAt: c.enteredAt,
  };
}

function formatLine(template: string, itemLabel: string): string {
  return template.split('{item}').join(itemLabel);
}

const NORMAL_ARCHETYPES: CustomerArchetype[] = ['office', 'auntie', 'student'];

export class CustomerManager {
  private slots: [CustomerEntity | null, CustomerEntity | null, CustomerEntity | null] = [
    null,
    null,
    null,
  ];
  private nextCustomerId = 1;
  private spawnTimer = 0.4;
  private customersLeftAngry = 0;
  private runnersEscaped = 0;
  private readonly config: GameConfig;
  private readonly rng: SeededRng;

  constructor(config: GameConfig, rng: SeededRng) {
    this.config = config;
    this.rng = rng;
  }

  resetForDay(): void {
    this.slots = [null, null, null];
    this.spawnTimer = 0.25;
    this.customersLeftAngry = 0;
    this.runnersEscaped = 0;
  }

  snapshot(): [CustomerEntity | null, CustomerEntity | null, CustomerEntity | null] {
    return [cloneCustomer(this.slots[0]), cloneCustomer(this.slots[1]), cloneCustomer(this.slots[2])];
  }

  getCustomerRef(slot: 0 | 1 | 2): CustomerEntity | null {
    return this.slots[slot];
  }

  getActiveCount(): number {
    let count = 0;
    for (let i = 0; i < 3; i += 1) {
      if (this.slots[i] !== null) count += 1;
    }
    return count;
  }

  getCustomersLeftAngry(): number {
    return this.customersLeftAngry;
  }

  getRunnersEscaped(): number {
    return this.runnersEscaped;
  }

  clearAllWithoutPenalty(): void {
    this.slots = [null, null, null];
  }

  removeCustomer(slot: 0 | 1 | 2): void {
    this.slots[slot] = null;
  }

  step(
    dt: number,
    allowSpawning: boolean,
    cockroachActive: boolean,
    elapsedTime: number,
    upgrades: UpgradeState,
    hooks: ExtensionHooks,
    events: EngineEvent[]
  ): void {
    if (allowSpawning && this.getActiveCount() < this.config.maxCustomers) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnCustomer(elapsedTime, upgrades, hooks, events);
        this.spawnTimer = this.rng.range(
          this.config.customerSpawnMinSec,
          this.config.customerSpawnMaxSec
        );
      }
    }

    const drainMultiplier = cockroachActive ? this.config.cockroachPatienceMultiplier : 1;

    for (let i = 0; i < 3; i += 1) {
      const slot = i as 0 | 1 | 2;
      const c = this.slots[slot];
      if (!c) continue;

      if (c.bubbleTimer > 0) {
        c.bubbleTimer -= dt;
        if (c.bubbleTimer < 0) c.bubbleTimer = 0;
      }

      if (c.state === 'FLEEING') {
        c.fleeTimer -= dt;
        if (c.fleeTimer < 0) c.fleeTimer = 0;
        const duration = c.fleeDuration > 0 ? c.fleeDuration : this.config.runnerEscapeSec;
        const progress = 1 - c.fleeTimer / duration;
        c.fleeProgress = progress < 0 ? 0 : progress > 1 ? 1 : progress;

        if (c.fleeTimer <= 0) {
          const text = this.rng.pick(this.config.lines.runnerEscaped);
          this.runnersEscaped += 1;
          this.slots[slot] = null;
          events.push({
            type: 'CUSTOMER_LEFT',
            slot: slot,
            customerId: c.id,
            reason: 'RUNNER_ESCAPED',
            text: text,
          });
        }
        continue;
      }

      const prevRatio = c.maxPatience > 0 ? c.patience / c.maxPatience : 0;
      c.patience -= dt * drainMultiplier;
      const ratio = c.maxPatience > 0 ? c.patience / c.maxPatience : 0;

      if (prevRatio >= 0.25 && ratio < 0.25 && c.patience > 0) {
        c.mood = 'angry';
        c.bubbleText = this.rng.pick(this.config.lines.urgent);
        c.bubbleTimer = 3.0;
      }

      if (c.patience <= 0) {
        c.patience = 0;
        this.customersLeftAngry += 1;
        this.slots[slot] = null;
        events.push({
          type: 'CUSTOMER_LEFT',
          slot: slot,
          customerId: c.id,
          reason: 'PATIENCE',
          text: this.config.lines.angryLeave,
        });
      }
    }
  }

  applyRejectPenalty(slot: 0 | 1 | 2, bubbleText: string, events: EngineEvent[]): void {
    const c = this.slots[slot];
    if (!c || c.state !== 'WAITING') return;

    c.patience -= c.maxPatience * this.config.rejectPatiencePenaltyRatio;
    c.mood = 'angry';
    c.bubbleText = bubbleText;
    c.bubbleTimer = 2.5;

    if (c.patience <= 0) {
      c.patience = 0;
      this.customersLeftAngry += 1;
      this.slots[slot] = null;
      events.push({
        type: 'CUSTOMER_LEFT',
        slot: slot,
        customerId: c.id,
        reason: 'PATIENCE',
        text: this.config.lines.angryLeave,
      });
    }
  }

  triggerRunner(
    elapsedTime: number,
    upgrades: UpgradeState,
    hooks: ExtensionHooks,
    events: EngineEvent[]
  ): 0 | 1 | 2 | null {
    // Prefer turning an existing WAITING customer into a fleeing runner.
    let targetSlot: 0 | 1 | 2 | null = null;
    for (let i = 0; i < 3; i += 1) {
      const slot = i as 0 | 1 | 2;
      const c = this.slots[slot];
      if (c && c.state === 'WAITING' && !c.isRunner) {
        targetSlot = slot;
        break;
      }
    }

    if (targetSlot === null) {
      // If no waiting customer exists, spawn one specifically as a fleeing runner.
      const spawned = this.spawnCustomer(elapsedTime, upgrades, hooks, events, true);
      if (spawned === null) {
        return null;
      }
      targetSlot = spawned;
    }

    const runner = this.slots[targetSlot];
    if (!runner) return null;

    const shout = this.rng.pick(this.config.lines.runnerShout);
    runner.isRunner = true;
    runner.archetype = 'runner';
    runner.state = 'FLEEING';
    runner.mood = 'panic';
    runner.fleeDuration = this.config.runnerEscapeSec;
    runner.fleeTimer = this.config.runnerEscapeSec;
    runner.fleeProgress = 0;
    runner.bubbleText = shout;
    runner.bubbleTimer = this.config.runnerEscapeSec;

    events.push({
      type: 'RUNNER_FLEEING',
      slot: targetSlot,
      text: shout,
    });
    return targetSlot;
  }

  hasFleeingRunner(): boolean {
    for (let i = 0; i < 3; i += 1) {
      const c = this.slots[i];
      if (c && c.state === 'FLEEING') return true;
    }
    return false;
  }

  private findEmptySlot(): 0 | 1 | 2 | null {
    for (let i = 0; i < 3; i += 1) {
      if (this.slots[i] === null) {
        return i as 0 | 1 | 2;
      }
    }
    return null;
  }

  private spawnCustomer(
    elapsedTime: number,
    upgrades: UpgradeState,
    hooks: ExtensionHooks,
    events: EngineEvent[],
    isRunner: boolean = false
  ): 0 | 1 | 2 | null {
    const slot = this.findEmptySlot();
    if (slot === null) return null;

    const id = this.nextCustomerId;
    this.nextCustomerId += 1;

    const order = generateOrder(this.rng, this.config, id, hooks);
    const maxPatience =
      this.config.baseCustomerPatienceSec *
      (upgrades.arcade_fan ? this.config.arcadeFanPatienceMultiplier : 1);

    const template = order.noScallion
      ? this.rng.pick(this.config.lines.orderNoScallion)
      : this.rng.pick(this.config.lines.orderNormal);

    const entity: CustomerEntity = {
      id: id,
      slot: slot,
      name: this.rng.pick(this.config.customerNames),
      archetype: isRunner ? 'runner' : this.rng.pick(NORMAL_ARCHETYPES),
      order: order,
      state: 'WAITING',
      patience: maxPatience,
      maxPatience: maxPatience,
      isRunner: isRunner,
      fleeTimer: 0,
      fleeDuration: this.config.runnerEscapeSec,
      fleeProgress: 0,
      bubbleText: formatLine(template, order.label),
      bubbleTimer: 3.5,
      mood: 'neutral',
      enteredAt: elapsedTime,
    };

    this.slots[slot] = entity;
    events.push({
      type: 'CUSTOMER_SPAWNED',
      slot: slot,
      customerId: id,
      isRunner: isRunner,
    });
    return slot;
  }
}
