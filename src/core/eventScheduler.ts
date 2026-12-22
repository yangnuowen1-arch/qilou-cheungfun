import type { GameConfig } from '../config/types';
import { SeededRng } from './rng';

export type ScheduledEventKind = 'cockroach' | 'runner' | null;

export interface SchedulerContext {
  day: number;
  timeLeft: number;
  elapsedDayTime: number;
  cockroachActive: boolean;
  runnerActive: boolean;
  activeCustomers: number;
}

export class EventScheduler {
  private cockroachCooldown = 8;
  private runnerCooldown = 14;
  private globalCooldown = 4;
  private readonly config: GameConfig;
  private readonly rng: SeededRng;

  constructor(config: GameConfig, rng: SeededRng) {
    this.config = config;
    this.rng = rng;
  }

  resetForDay(day: number): void {
    this.cockroachCooldown = day <= 1 ? 4 : 9;
    this.runnerCooldown = day <= 1 ? 10 : 14;
    this.globalCooldown = 4;
  }

  notifyManualTrigger(kind: 'cockroach' | 'runner'): void {
    this.globalCooldown = 6;
    if (kind === 'cockroach') {
      this.cockroachCooldown = this.config.cockroachCooldownSec;
    } else {
      this.runnerCooldown = this.config.runnerCooldownSec;
    }
  }

  step(dt: number, ctx: SchedulerContext): ScheduledEventKind {
    const eligible =
      ctx.day >= 2
        ? ctx.elapsedDayTime >= 5
        : ctx.timeLeft <= this.config.cockroachTriggerDayTimeLeftSec;

    if (!eligible) {
      return null;
    }

    if (this.globalCooldown > 0) this.globalCooldown -= dt;
    if (this.cockroachCooldown > 0) this.cockroachCooldown -= dt;
    if (this.runnerCooldown > 0) this.runnerCooldown -= dt;

    if (this.globalCooldown > 0 || ctx.cockroachActive || ctx.runnerActive) {
      return null;
    }

    if (this.cockroachCooldown <= 0 && this.rng.chance(dt * 0.28)) {
      this.cockroachCooldown = this.config.cockroachCooldownSec;
      this.globalCooldown = 8;
      return 'cockroach';
    }

    if (ctx.activeCustomers > 0 && this.runnerCooldown <= 0 && this.rng.chance(dt * 0.22)) {
      this.runnerCooldown = this.config.runnerCooldownSec;
      this.globalCooldown = 8;
      return 'runner';
    }

    return null;
  }
}
