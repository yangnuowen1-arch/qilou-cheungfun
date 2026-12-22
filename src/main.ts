import './style.css';
import { GAME_CONFIG } from './config/gameConfig';
import type { EngineEvent, SaveData } from './config/types';
import { GameEngine } from './core/gameEngine';
import { createStorageAdapter } from './platform/storage';
import { getWindowInsets, setKeepScreenOn, vibrateShort, type WindowInsets } from './platform/xhsBridge';
import { GameAudio } from './view/audio';
import { InputController } from './view/input';
import { JuiceManager } from './view/juice';
import { computeStageTransform, createLayout, getDrawerVisualRect, type GameLayout, type StageTransform } from './view/layout';
import { GameRenderer, getCockroachPosition, type SlapFxState } from './view/renderer';
import { SpriteAtlas } from './view/spriteAtlas';

declare const __MINITOOL_PROD__: boolean;

class QilouApp {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly engine = new GameEngine(GAME_CONFIG);
  private readonly audio = new GameAudio();
  private readonly juice = new JuiceManager();
  private readonly sprites = new SpriteAtlas();
  private readonly renderer = new GameRenderer();
  private readonly storage = createStorageAdapter(__MINITOOL_PROD__);
  private readonly input: InputController;

  private insets: WindowInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  private transform: StageTransform = computeStageTransform(window.innerWidth, window.innerHeight);
  private layout: GameLayout = createLayout(this.insets, this.transform.scale);

  private debugOpen = false;
  private toastText = '';
  private toastTimer = 0;
  private drawerPullAnim: [number, number] = [1, 1];
  private steamEmitAcc: [number, number] = [0, 0];
  private lastFrameTime = 0;
  private rafId = 0;
  private timeNow = 0;
  private keepScreenOnActive = false;
  private chefProudTimer = 0;
  private slapFx: SlapFxState | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    this.ctx = ctx;

    this.input = new InputController({
      canvas: this.canvas,
      engine: this.engine,
      audio: this.audio,
      juice: this.juice,
      getLayout: () => this.layout,
      getTransform: () => this.transform,
      isDebugOpen: () => this.debugOpen,
      setDebugOpen: (open) => {
        this.debugOpen = open;
      },
      onToggleMute: () => {
        this.audio.toggleMute();
        void this.persistSave(true);
      },
      onPersistNow: () => {
        void this.persistSave(false);
      },
      onShowToast: (msg) => this.showToast(msg),
    });

    this.syncViewport();
    this.sprites.preloadAll();
    this.bindLifecycleEvents();
    this.hideStaticShell();
    void this.bootstrapPlatformAndSave();

    this.lastFrameTime = 0;
    this.rafId = window.requestAnimationFrame((ts) => this.frame(ts));
  }

  private async bootstrapPlatformAndSave(): Promise<void> {
    try {
      const insets = await getWindowInsets();
      this.insets = insets;
      this.layout = createLayout(this.insets, this.transform.scale);
    } catch (_err) {
      // Keep zero safe defaults
    }

    try {
      const saved: SaveData | null = await this.storage.load();
      if (saved) {
        this.engine.loadSaveData(saved);
        this.audio.setMuted(Boolean(saved.muted));
      }
    } catch (_err) {
      // Proceed fresh without fake persistence
    }
  }

  private async persistSave(silentIfFailed: boolean): Promise<void> {
    const data = this.engine.exportSaveData(this.audio.isMuted());
    const result = await this.storage.save(data);
    if (!result.ok && !silentIfFailed) {
      this.showToast('当前环境不支持本地存档（进度仅本次有效）');
    }
  }

  private showToast(msg: string): void {
    this.toastText = msg;
    this.toastTimer = 2.6;
  }

  private syncViewport(): void {
    const w = window.innerWidth || document.documentElement.clientWidth || 375;
    const h = window.innerHeight || document.documentElement.clientHeight || 667;
    document.documentElement.style.setProperty('--app-height', `${h}px`);

    this.transform = computeStageTransform(w, h);
    this.canvas.width = Math.max(1, Math.round(w * this.transform.dpr));
    this.canvas.height = Math.max(1, Math.round(h * this.transform.dpr));
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.layout = createLayout(this.insets, this.transform.scale);
  }

  private bindLifecycleEvents(): void {
    window.addEventListener('resize', () => this.syncViewport());
    window.addEventListener('orientationchange', () => {
      window.setTimeout(() => this.syncViewport(), 80);
    });
    document.addEventListener('visibilitychange', () => {
      const hidden = Boolean(document.hidden);
      this.engine.setPaused(hidden);
      this.audio.handleVisibilityChange(hidden);
      if (hidden) {
        this.updateKeepScreenOn(false);
      } else {
        const snap = this.engine.getSnapshot();
        this.updateKeepScreenOn(snap.phase === 'PLAYING' || snap.phase === 'DAY_DRAINING');
        this.lastFrameTime = 0;
      }
    });
  }

  private updateKeepScreenOn(desired: boolean): void {
    if (desired === this.keepScreenOnActive) return;
    this.keepScreenOnActive = desired;
    void setKeepScreenOn(desired);
  }

  private hideStaticShell(): void {
    const shell = document.getElementById('app-shell');
    if (shell) {
      shell.className = 'shell-hidden';
    }
  }

  private frame(nowMs: number): void {
    if (this.lastFrameTime === 0) {
      this.lastFrameTime = nowMs;
    }
    const rawDt = Math.max(0, Math.min(0.1, (nowMs - this.lastFrameTime) / 1000));
    this.lastFrameTime = nowMs;
    this.timeNow += rawDt;

    // Unscaled juice update so hit-stop never freezes shake or tweens
    this.juice.update(rawDt);

    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - rawDt);
    }
    if (this.chefProudTimer > 0) {
      this.chefProudTimer = Math.max(0, this.chefProudTimer - rawDt);
    }
    if (this.slapFx) {
      this.slapFx.timer += rawDt;
      if (this.slapFx.timer >= this.slapFx.maxTimer) {
        this.slapFx = null;
      }
    }

    // Advance pure game engine only when not in hit-stop
    if (!this.juice.isHitStopped()) {
      this.engine.step(rawDt);
    }

    const events = this.engine.consumeEvents();
    if (events.length > 0) {
      this.processEvents(events);
    }

    const snap = this.engine.getSnapshot();

    // Smooth drawer pull-out visual interpolation + ambient steam particles
    for (let i = 0; i < 2; i += 1) {
      const d = snap.drawers[i];
      const target = d.isPulledOut ? 1 : 0;
      const lerp = 1 - Math.exp(-rawDt * 14);
      this.drawerPullAnim[i] += (target - this.drawerPullAnim[i]) * lerp;

      const dRect = getDrawerVisualRect(this.layout.drawers[i], d.isPulledOut);
      if (d.status === 'STEAMING' || d.status === 'BURNT_OUT') {
        const rate = d.status === 'BURNT_OUT' ? 0.16 : 0.24;
        this.steamEmitAcc[i] += rawDt;
        if (this.steamEmitAcc[i] >= rate) {
          this.steamEmitAcc[i] = 0;
          this.juice.spawnSteam(dRect.x + dRect.w * 0.5, dRect.y + 8, 1, d.status === 'BURNT_OUT');
        }
      }
    }

    this.renderer.render(this.ctx, {
      snapshot: snap,
      layout: this.layout,
      transform: this.transform,
      juice: this.juice,
      sprites: this.sprites,
      muted: this.audio.isMuted(),
      debugOpen: this.debugOpen,
      drag: this.input.getActiveDrag(),
      pointer: this.input.getLastPointer(),
      toastText: this.toastText,
      toastAlpha: this.toastTimer < 0.4 ? this.toastTimer / 0.4 : 1,
      timeNow: this.timeNow,
      drawerPullAnim: this.drawerPullAnim,
      chefProud: this.chefProudTimer > 0,
      slapFx: this.slapFx,
    });

    this.rafId = window.requestAnimationFrame((ts) => this.frame(ts));
  }

  private processEvents(events: EngineEvent[]): void {
    const snap = this.engine.getSnapshot();

    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i];
      switch (ev.type) {
        case 'GAME_START':
          this.juice.clear();
          this.chefProudTimer = 0;
          this.slapFx = null;
          this.updateKeepScreenOn(true);
          this.audio.playPerfectDing();
          this.juice.spawnPopup(`第 ${ev.day} 天开档！`, 225, 290, '#ffe596', 24);
          break;

        case 'DAY_DRAIN_START':
          this.audio.playRunnerShout();
          this.juice.spawnPopup('够钟收档！送埋手头订单', 225, 260, '#ffd24c', 18);
          break;

        case 'SETTLEMENT_READY':
          this.updateKeepScreenOn(false);
          this.audio.playCoinChime();
          void this.persistSave(false);
          break;

        case 'POUR_START': {
          const r = getDrawerVisualRect(this.layout.drawers[ev.drawerIdx], true);
          this.audio.playPour();
          this.juice.spawnRipple(r.x + r.w * 0.5, r.y + r.h * 0.45, '#ffffff');
          break;
        }

        case 'POUR_DONE': {
          const r = getDrawerVisualRect(this.layout.drawers[ev.drawerIdx], true);
          this.juice.spawnRipple(r.x + r.w * 0.5, r.y + r.h * 0.45, '#e8f5e9');
          break;
        }

        case 'TOPPING_ADDED': {
          const r = getDrawerVisualRect(this.layout.drawers[ev.drawerIdx], true);
          this.audio.playTopping(ev.topping);
          this.juice.spawnSparkles(r.x + r.w * 0.5, r.y + r.h * 0.45, 5, '#ffe596');
          break;
        }

        case 'DRAWER_TOGGLED':
          this.audio.playDrawerToggle(ev.isPulledOut);
          break;

        case 'STEAM_START':
          this.audio.playSteamHiss();
          break;

        case 'STEAM_PERFECT': {
          const r = getDrawerVisualRect(this.layout.drawers[ev.drawerIdx], false);
          this.audio.playPerfectDing();
          this.juice.spawnSparkles(r.x + r.w * 0.5, r.y + 30, 8, '#59e083');
          this.juice.spawnPopup('刚刚好!', r.x + r.w * 0.5, r.y + 12, '#62f290', 17);
          break;
        }

        case 'STEAM_OVERCOOKED': {
          const r = getDrawerVisualRect(this.layout.drawers[ev.drawerIdx], false);
          this.audio.playErrorBuzz();
          this.juice.spawnPopup('偏老啦!', r.x + r.w * 0.5, r.y + 12, '#ffb74d', 16);
          break;
        }

        case 'STEAM_BURNT': {
          const r = getDrawerVisualRect(this.layout.drawers[ev.drawerIdx], true);
          this.audio.playErrorBuzz();
          this.juice.addTrauma(0.45);
          this.juice.spawnSteam(r.x + r.w * 0.5, r.y + 20, 6, true);
          this.juice.spawnPopup('糊咗！', r.x + r.w * 0.5, r.y + 10, '#ff6b57', 20);
          void vibrateShort('medium');
          break;
        }

        case 'SCRAPE_DONE': {
          const pl = this.layout.plates[ev.plateIdx];
          this.audio.playScrapeFinish();
          this.juice.spawnSparkles(pl.cx, pl.cy, 8, ev.quality === 'PERFECT' ? '#ffe596' : '#f5a65b');
          this.juice.spawnPopup(ev.quality === 'PERFECT' ? '靓肠上碟!' : '微老上碟', pl.cx, pl.cy - 26, '#fffaf0', 15);
          void vibrateShort('light');
          break;
        }

        case 'NO_EMPTY_PLATE':
          this.audio.playErrorBuzz();
          this.juice.addTrauma(0.25);
          this.juice.spawnPopup(ev.text, 340, 320, '#ff8f7d', 17);
          break;

        case 'SAUCE_APPLIED': {
          const pl = this.layout.plates[ev.plateIdx];
          this.audio.playSauceDrizzle();
          this.juice.spawnSauceBurst(pl.cx, pl.cy);
          break;
        }

        case 'ORDER_SERVED': {
          const sl = this.layout.customers[ev.slot];
          this.audio.playCoinChime();
          this.juice.spawnCoins(sl.coinOrigin.x, sl.coinOrigin.y, this.layout.coinsTarget.x, this.layout.coinsTarget.y, Math.min(6, Math.ceil(ev.amount / 3)));
          this.juice.spawnSparkles(sl.coinOrigin.x, sl.coinOrigin.y, 10, '#f7c948');
          const prefix = ev.isRunnerCaught ? `捉到! +${ev.amount}` : ev.quality === 'PERFECT' ? `+${ev.amount} 完美!` : `+${ev.amount}`;
          this.juice.spawnPopup(prefix, sl.coinOrigin.x, sl.coinOrigin.y - 24, '#ffe596', ev.quality === 'PERFECT' ? 19 : 16);
          if (ev.quality === 'PERFECT' || ev.isRunnerCaught) {
            this.chefProudTimer = 1.8;
            void vibrateShort('light');
          }
          break;
        }

        case 'ORDER_REJECTED': {
          const sl = this.layout.customers[ev.slot];
          this.audio.playErrorBuzz();
          this.juice.addTrauma(0.35);
          this.juice.spawnPopup(ev.text, sl.coinOrigin.x, sl.coinOrigin.y - 24, '#ff7d6b', 16);
          break;
        }

        case 'TRASHED': {
          const tr = this.layout.toolById.trash.rect;
          this.audio.playButtonPop();
          this.juice.spawnPopup(`-${ev.penalty} 损耗`, tr.x + tr.w * 0.5, tr.y - 8, '#ff9d92', 14);
          break;
        }

        case 'COCKROACH_SPAWNED':
          this.audio.playRunnerShout();
          this.juice.addTrauma(0.3);
          this.juice.spawnPopup(ev.text, 225, 340, '#ff8f7d', 18);
          break;

        case 'COCKROACH_SLAPPED': {
          const pos = getCockroachPosition(snap.cockroach);
          this.audio.playSlap();
          this.slapFx = { x: pos.x, y: pos.y, timer: 0, maxTimer: 0.55 };
          this.juice.spawnSlapBurst(pos.x, pos.y);
          this.juice.spawnCoins(pos.x, pos.y, this.layout.coinsTarget.x, this.layout.coinsTarget.y, 3);
          this.juice.spawnPopup(ev.text, pos.x, pos.y - 26, '#ffe596', 18);
          void vibrateShort('heavy');
          break;
        }

        case 'RUNNER_FLEEING': {
          const sl = this.layout.customers[ev.slot];
          this.audio.playRunnerShout();
          const px = Math.max(96, Math.min(354, sl.coinOrigin.x));
          this.juice.spawnPopup('走数大叔走啦！', px, 304, '#ffd24c', 17);
          break;
        }

        case 'RUNNER_CAUGHT':
          this.chefProudTimer = 1.8;
          this.juice.addTrauma(0.35);
          this.juice.triggerHitStop(0.042);
          void vibrateShort('medium');
          break;

        case 'CUSTOMER_LEFT': {
          const sl = this.layout.customers[ev.slot];
          this.audio.playErrorBuzz();
          this.juice.spawnPopup(ev.text, sl.coinOrigin.x, sl.coinOrigin.y - 20, '#ff9d92', 15);
          break;
        }

        case 'UPGRADE_PURCHASED':
          this.juice.spawnPopup('升级成功！', 225, 420, '#7be69b', 22);
          void vibrateShort('light');
          break;

        case 'ERROR_HINT':
          this.juice.spawnPopup(ev.text, 225, 290, '#ffd9a0', 14);
          break;

        default:
          break;
      }
    }
  }

  destroy(): void {
    window.cancelAnimationFrame(this.rafId);
    this.input.destroy();
  }
}

function boot(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;
  new QilouApp(canvas);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
