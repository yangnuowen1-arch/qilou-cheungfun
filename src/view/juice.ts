export type ParticleKind = 'steam' | 'smoke' | 'sparkle' | 'slap' | 'ripple' | 'sauce';

export interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  maxSize: number;
  life: number;
  maxLife: number;
  color: string;
  alpha: number;
}

export interface FlyingCoin {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  controlX: number;
  controlY: number;
  t: number;
  duration: number;
}

export interface FloatingPopup {
  text: string;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  strokeColor: string;
  fontSize: number;
}

interface BounceState {
  timer: number;
  duration: number;
  strength: number;
}

const MAX_HIT_STOP_SEC = 0.055;

export class JuiceManager {
  trauma = 0;
  private shakeSeed = 0;
  private hitStopRemaining = 0;
  readonly particles: Particle[] = [];
  readonly coins: FlyingCoin[] = [];
  readonly popups: FloatingPopup[] = [];
  private readonly bounces: Record<string, BounceState> = {};

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount));
  }

  triggerHitStop(durationSec: number): void {
    const capped = Math.min(MAX_HIT_STOP_SEC, Math.max(0, durationSec));
    // Shared deadline so overlapping impacts never stack
    if (capped > this.hitStopRemaining) {
      this.hitStopRemaining = capped;
    }
  }

  isHitStopped(): boolean {
    return this.hitStopRemaining > 0;
  }

  getShakeOffset(): { x: number; y: number; rot: number } {
    const amount = this.trauma * this.trauma;
    if (amount < 0.001) {
      return { x: 0, y: 0, rot: 0 };
    }
    const s = this.shakeSeed;
    return {
      x: Math.sin(s * 53.7) * 9 * amount,
      y: Math.cos(s * 67.3) * 7 * amount,
      rot: Math.sin(s * 41.1) * 0.012 * amount,
    };
  }

  triggerBounce(key: string, strength = 0.16, duration = 0.24): void {
    this.bounces[key] = { timer: 0, duration, strength };
  }

  getBounceScale(key: string): { sx: number; sy: number } {
    const b = this.bounces[key];
    if (!b) return { sx: 1, sy: 1 };
    const p = b.timer / b.duration;
    if (p >= 1) return { sx: 1, sy: 1 };
    const decay = Math.exp(-p * 5.2);
    const wave = Math.sin(p * Math.PI * 3.5);
    const delta = wave * decay * b.strength;
    return {
      sx: 1 + delta,
      sy: 1 - delta * 0.85,
    };
  }

  spawnSteam(x: number, y: number, count = 1, isBurnt = false): void {
    for (let i = 0; i < count; i += 1) {
      if (this.particles.length > 140) this.particles.shift();
      this.particles.push({
        kind: isBurnt ? 'smoke' : 'steam',
        x: x + (Math.random() - 0.5) * 44,
        y: y + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 18,
        vy: isBurnt ? -34 - Math.random() * 26 : -26 - Math.random() * 22,
        size: isBurnt ? 10 : 8,
        maxSize: isBurnt ? 28 : 24,
        life: 0,
        maxLife: isBurnt ? 1.05 + Math.random() * 0.3 : 0.9 + Math.random() * 0.35,
        color: isBurnt ? '#2e2a28' : '#ffffff',
        alpha: isBurnt ? 0.62 : 0.42,
      });
    }
  }

  spawnSparkles(x: number, y: number, count = 10, color = '#f6c844'): void {
    for (let i = 0; i < count; i += 1) {
      if (this.particles.length > 160) this.particles.shift();
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = 36 + Math.random() * 72;
      this.particles.push({
        kind: 'sparkle',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 20,
        size: 4 + Math.random() * 4,
        maxSize: 2,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.25,
        color,
        alpha: 1,
      });
    }
  }

  spawnSlapBurst(x: number, y: number): void {
    this.addTrauma(0.55);
    this.triggerHitStop(0.048);
    for (let i = 0; i < 14; i += 1) {
      if (this.particles.length > 160) this.particles.shift();
      const angle = (Math.PI * 2 * i) / 14 + Math.random() * 0.25;
      const speed = 55 + Math.random() * 110;
      this.particles.push({
        kind: 'slap',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 6 + Math.random() * 5,
        maxSize: 2,
        life: 0,
        maxLife: 0.32 + Math.random() * 0.16,
        color: i % 2 === 0 ? '#f04e30' : '#ffd24c',
        alpha: 1,
      });
    }
  }

  spawnRipple(x: number, y: number, color = '#ffffff'): void {
    if (this.particles.length > 160) this.particles.shift();
    this.particles.push({
      kind: 'ripple',
      x,
      y,
      vx: 0,
      vy: 0,
      size: 12,
      maxSize: 56,
      life: 0,
      maxLife: 0.46,
      color,
      alpha: 0.85,
    });
  }

  spawnSauceBurst(x: number, y: number): void {
    for (let i = 0; i < 8; i += 1) {
      if (this.particles.length > 160) this.particles.shift();
      const angle = Math.random() * Math.PI * 2;
      const speed = 22 + Math.random() * 44;
      this.particles.push({
        kind: 'sauce',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18,
        size: 4 + Math.random() * 3,
        maxSize: 2,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.15,
        color: i % 2 === 0 ? '#9e4710' : '#f2ae3d',
        alpha: 0.95,
      });
    }
  }

  spawnCoins(fromX: number, fromY: number, toX: number, toY: number, count: number): void {
    const clampedCount = Math.max(1, Math.min(8, Math.round(count)));
    for (let i = 0; i < clampedCount; i += 1) {
      const jitterX = (Math.random() - 0.5) * 44;
      const jitterY = (Math.random() - 0.5) * 18;
      this.coins.push({
        startX: fromX + jitterX,
        startY: fromY + jitterY,
        targetX: toX,
        targetY: toY,
        controlX: (fromX + toX) * 0.5 + (Math.random() - 0.5) * 90,
        controlY: Math.min(fromY, toY) - 60 - Math.random() * 50,
        t: -i * 0.055,
        duration: 0.52 + Math.random() * 0.12,
      });
    }
  }

  spawnPopup(
    text: string,
    x: number,
    y: number,
    color = '#ffffff',
    fontSize = 18,
    strokeColor = '#2c241e'
  ): void {
    if (this.popups.length > 16) this.popups.shift();
    this.popups.push({
      text,
      x: Math.max(56, Math.min(394, x)),
      y: Math.max(66, Math.min(730, y)),
      vy: -38,
      life: 0,
      maxLife: 1.25,
      color,
      strokeColor,
      fontSize,
    });
  }

  // Always uses real unscaled delta time so hit-stop never freezes shake/tweens
  update(realDt: number): void {
    const dt = Math.min(0.05, Math.max(0, realDt));
    this.shakeSeed += dt;

    if (this.hitStopRemaining > 0) {
      this.hitStopRemaining = Math.max(0, this.hitStopRemaining - dt);
    }

    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - dt * 2.4);
    }

    // Bounce springs
    const keys = Object.keys(this.bounces);
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      const b = this.bounces[k];
      b.timer += dt;
      if (b.timer >= b.duration) {
        delete this.bounces[k];
      }
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'sparkle' || p.kind === 'slap' || p.kind === 'sauce') {
        p.vy += 180 * dt;
      }
    }

    // Flying coins
    for (let i = this.coins.length - 1; i >= 0; i -= 1) {
      const c = this.coins[i];
      c.t += dt / c.duration;
      if (c.t >= 1) {
        this.coins.splice(i, 1);
      }
    }

    // Popups
    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const pop = this.popups[i];
      pop.life += dt;
      if (pop.life >= pop.maxLife) {
        this.popups.splice(i, 1);
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= Math.pow(0.28, dt);
    }
  }

  clear(): void {
    this.trauma = 0;
    this.hitStopRemaining = 0;
    this.particles.length = 0;
    this.coins.length = 0;
    this.popups.length = 0;
  }
}
