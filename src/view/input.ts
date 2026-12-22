import type { GameEngine } from '../core/gameEngine';
import type { GameAudio } from './audio';
import type { JuiceManager } from './juice';
import {
  clientToLogical,
  distSq,
  getDrawerHandleRect,
  getDrawerVisualRect,
  pointInRect,
  type GameLayout,
  type Point,
  type StageTransform,
} from './layout';
import { getCockroachPosition, getCustomerVisualRect, type ActiveDragState } from './renderer';

interface PendingPointer {
  id: number;
  start: Point;
  current: Point;
  target:
    | { kind: 'drawer'; index: 0 | 1; onHandle: boolean }
    | { kind: 'plate'; index: 0 | 1 }
    | { kind: 'sauce' }
    | { kind: 'none' };
  dragActive: boolean;
  startScrapeProgress: number;
}

export interface InputControllerOptions {
  canvas: HTMLCanvasElement;
  engine: GameEngine;
  audio: GameAudio;
  juice: JuiceManager;
  getLayout: () => GameLayout;
  getTransform: () => StageTransform;
  isDebugOpen: () => boolean;
  setDebugOpen: (open: boolean) => void;
  onToggleMute: () => void;
  onPersistNow: () => void;
  onShowToast: (msg: string) => void;
}

export class InputController {
  private readonly canvas: HTMLCanvasElement;
  private readonly engine: GameEngine;
  private readonly audio: GameAudio;
  private readonly juice: JuiceManager;
  private readonly opts: InputControllerOptions;

  private activePointer: PendingPointer | null = null;
  private lastPointerLogical: Point | null = null;
  private dayTapCount = 0;
  private dayTapWindowStart = 0;

  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onPointerCancelBound: (e: PointerEvent) => void;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;

  constructor(opts: InputControllerOptions) {
    this.opts = opts;
    this.canvas = opts.canvas;
    this.engine = opts.engine;
    this.audio = opts.audio;
    this.juice = opts.juice;

    this.onPointerDownBound = (e) => this.handlePointerDown(e);
    this.onPointerMoveBound = (e) => this.handlePointerMove(e);
    this.onPointerUpBound = (e) => this.handlePointerUp(e);
    this.onPointerCancelBound = (e) => this.handlePointerCancel(e);
    this.onKeyDownBound = (e) => this.handleKeyDown(e);

    this.canvas.addEventListener('pointerdown', this.onPointerDownBound);
    this.canvas.addEventListener('pointermove', this.onPointerMoveBound);
    this.canvas.addEventListener('pointerup', this.onPointerUpBound);
    this.canvas.addEventListener('pointercancel', this.onPointerCancelBound);
    window.addEventListener('keydown', this.onKeyDownBound);
  }

  destroy(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDownBound);
    this.canvas.removeEventListener('pointermove', this.onPointerMoveBound);
    this.canvas.removeEventListener('pointerup', this.onPointerUpBound);
    this.canvas.removeEventListener('pointercancel', this.onPointerCancelBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
  }

  getLastPointer(): Point | null {
    return this.lastPointerLogical;
  }

  getActiveDrag(): ActiveDragState | null {
    const p = this.activePointer;
    if (!p || !p.dragActive) return null;
    if (p.target.kind === 'sauce') {
      return {
        kind: 'sauce',
        sourceIndex: 0,
        pointer: p.current,
        startPointer: p.start,
        currentProgress: 0,
      };
    }
    if (p.target.kind === 'plate') {
      return {
        kind: 'plate',
        sourceIndex: p.target.index,
        pointer: p.current,
        startPointer: p.start,
        currentProgress: 0,
      };
    }
    if (p.target.kind === 'drawer') {
      const snap = this.engine.getSnapshot();
      return {
        kind: 'scrape',
        sourceIndex: p.target.index,
        pointer: p.current,
        startPointer: p.start,
        currentProgress: snap.drawers[p.target.index].scrapeProgress,
      };
    }
    return null;
  }

  private toLogical(e: PointerEvent): Point {
    const rect = this.canvas.getBoundingClientRect();
    return clientToLogical(e.clientX, e.clientY, rect, this.opts.getTransform());
  }

  private handlePointerDown(e: PointerEvent): void {
    this.audio.unlock();
    const p = this.toLogical(e);
    this.lastPointerLogical = p;
    const layout = this.opts.getLayout();
    const snap = this.engine.getSnapshot();

    // Always allow mute button toggle
    if (pointInRect(p.x, p.y, layout.muteRect)) {
      this.opts.onToggleMute();
      this.audio.playButtonPop();
      return;
    }

    // 3-tap hotspot on 第 X 天 to toggle mobile debug panel
    if (pointInRect(p.x, p.y, layout.dayHotspot)) {
      this.handleDayHotspotTap();
      return;
    }

    // Mobile debug overlay buttons
    if (this.opts.isDebugOpen() && pointInRect(p.x, p.y, layout.debugPanel)) {
      this.handleDebugPanelTap(p);
      return;
    }

    // Title overlay
    if (snap.phase === 'TITLE') {
      if (pointInRect(p.x, p.y, layout.titleStartBtn)) {
        this.audio.playButtonPop();
        this.engine.startGame();
      }
      return;
    }

    // Settlement overlay
    if (snap.phase === 'SETTLEMENT') {
      for (let i = 0; i < layout.settlementUpgrades.length; i += 1) {
        const ul = layout.settlementUpgrades[i];
        if (pointInRect(p.x, p.y, ul.buyBtnRect) || pointInRect(p.x, p.y, ul.cardRect)) {
          if (this.engine.buyUpgrade(ul.id)) {
            this.audio.playUpgradeBuy();
            this.opts.onPersistNow();
          } else if (!snap.upgrades[ul.id]) {
            this.audio.playErrorBuzz();
            this.opts.onShowToast('金币未够，听日再买！');
          }
          return;
        }
      }
      if (pointInRect(p.x, p.y, layout.settlementNextBtn)) {
        this.audio.playButtonPop();
        this.engine.startNextDay();
      }
      return;
    }

    if (snap.paused) return;

    // 1. High-priority tap: fleeing runner uncle!
    for (let i = 0; i < 3; i += 1) {
      const cust = snap.customers[i];
      if (cust && cust.state === 'FLEEING') {
        const slotLayout = layout.customers[i];
        const visualRect = getCustomerVisualRect(slotLayout, cust);
        const expanded = {
          x: visualRect.x - 16,
          y: visualRect.y - 16,
          w: visualRect.w + 32,
          h: visualRect.h + 32,
        };
        if (pointInRect(p.x, p.y, expanded) || pointInRect(p.x, p.y, slotLayout.bubbleRect)) {
          this.engine.tapCustomer(i as 0 | 1 | 2);
          return;
        }
      }
    }

    // 2. High-priority tap: cockroach! (extra forgiving radius in slapMode)
    if (snap.cockroach.active) {
      const cp = getCockroachPosition(snap.cockroach);
      const hitRadius = snap.slapMode ? 56 : 36;
      if (distSq(p.x, p.y, cp.x, cp.y) <= hitRadius * hitRadius) {
        this.engine.tapCockroach();
        return;
      }
    }

    // 2b. While slapMode is active, keep flip-flop equipped on a near miss!
    // Only allow toggling the slipper button itself to exit slapMode.
    if (snap.slapMode) {
      if (pointInRect(p.x, p.y, layout.toolById.slipper.rect)) {
        this.juice.triggerBounce('tool_slipper', 0.16, 0.22);
        this.audio.playButtonPop();
        this.engine.pressTool('slipper');
        return;
      }
      this.audio.playSlap();
      this.juice.spawnRipple(p.x, p.y, '#ffe875');
      this.juice.spawnPopup('差少少！再拍', p.x, p.y - 18, '#ffe875', 14);
      return;
    }

    // 3. Tool buttons (bottom 2x4 countertop kitchenware deck)
    for (let i = 0; i < layout.tools.length; i += 1) {
      const tool = layout.tools[i];
      if (pointInRect(p.x, p.y, tool.rect)) {
        this.juice.triggerBounce(`tool_${tool.id}`, 0.16, 0.22);
        if (tool.id === 'slipper') {
          this.audio.playButtonPop();
        }
        if (tool.id === 'sauce') {
          this.activePointer = {
            id: e.pointerId,
            start: p,
            current: p,
            target: { kind: 'sauce' },
            dragActive: false,
            startScrapeProgress: 0,
          };
          this.safeSetCapture(e.pointerId);
          return;
        }
        this.engine.pressTool(tool.id);
        return;
      }
    }

    // 4. Steamer drawers (handle tap, tray tap, vertical swipe toggle, or horizontal scrape!)
    for (let i = 0; i < 2; i += 1) {
      const idx = i as 0 | 1;
      const drawer = snap.drawers[idx];
      const dLayout = layout.drawers[idx];
      const visual = getDrawerVisualRect(dLayout, drawer.isPulledOut);
      const handle = getDrawerHandleRect(dLayout, drawer.isPulledOut);
      const onHandle = pointInRect(p.x, p.y, {
        x: handle.x - 10,
        y: handle.y - 6,
        w: handle.w + 20,
        h: handle.h + 12,
      });
      if (onHandle || pointInRect(p.x, p.y, visual) || pointInRect(p.x, p.y, dLayout.slotRect)) {
        this.engine.setActiveDrawer(idx);
        this.activePointer = {
          id: e.pointerId,
          start: p,
          current: p,
          target: { kind: 'drawer', index: idx, onHandle },
          dragActive: false,
          startScrapeProgress: drawer.scrapeProgress,
        };
        this.safeSetCapture(e.pointerId);
        return;
      }
    }

    // 5. Plates (select OR start drag to serve/trash)
    for (let i = 0; i < 2; i += 1) {
      const idx = i as 0 | 1;
      const plate = snap.plates[idx];
      const pLayout = layout.plates[idx];
      if (pointInRect(p.x, p.y, pLayout.rect)) {
        if (plate.status !== 'EMPTY') {
          this.activePointer = {
            id: e.pointerId,
            start: p,
            current: p,
            target: { kind: 'plate', index: idx },
            dragActive: false,
            startScrapeProgress: 0,
          };
          this.safeSetCapture(e.pointerId);
        }
        return;
      }
    }

    // 6. Customer slot tap (serve selected/only-sauced plate)
    for (let i = 0; i < 3; i += 1) {
      const slotLayout = layout.customers[i];
      if (pointInRect(p.x, p.y, slotLayout.areaRect)) {
        this.engine.tapCustomer(i as 0 | 1 | 2);
        return;
      }
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    const p = this.toLogical(e);
    this.lastPointerLogical = p;

    const pending = this.activePointer;
    if (!pending || pending.id !== e.pointerId) return;
    pending.current = p;

    const dx = p.x - pending.start.x;
    const dy = p.y - pending.start.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (pending.target.kind === 'sauce' || pending.target.kind === 'plate') {
      if (dist > 10) {
        pending.dragActive = true;
      }
      return;
    }

    if (pending.target.kind === 'drawer') {
      const idx = pending.target.index;
      const snap = this.engine.getSnapshot();
      const drawer = snap.drawers[idx];
      if (drawer.status === 'READY_TO_SCRAPE' && dx > 12 && Math.abs(dx) >= Math.abs(dy) * 0.75) {
        pending.dragActive = true;
        const dLayout = this.opts.getLayout().drawers[idx];
        const swipeSpan = dLayout.baseRect.w * 0.68;
        const progress = Math.max(0, Math.min(1, pending.startScrapeProgress + dx / swipeSpan));
        this.audio.playScrapeTick(progress);
        const committed = this.engine.updateScrape(idx, progress);
        if (committed) {
          this.activePointer = null;
          this.safeReleaseCapture(e.pointerId);
        }
      }
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    const pending = this.activePointer;
    if (!pending || pending.id !== e.pointerId) return;

    const p = this.toLogical(e);
    pending.current = p;
    this.lastPointerLogical = p;
    this.activePointer = null;
    this.safeReleaseCapture(e.pointerId);

    const layout = this.opts.getLayout();
    const dx = p.x - pending.start.x;
    const dy = p.y - pending.start.y;

    if (pending.target.kind === 'sauce') {
      if (pending.dragActive) {
        // Check drop onto a specific plate
        for (let i = 0; i < 2; i += 1) {
          if (pointInRect(p.x, p.y, layout.plates[i].rect)) {
            this.engine.applySauce(i as 0 | 1);
            return;
          }
        }
      }
      // Tap (or release outside) -> smart auto-drizzle
      this.engine.pressTool('sauce');
      return;
    }

    if (pending.target.kind === 'plate') {
      const idx = pending.target.index;
      if (pending.dragActive) {
        // Drop onto trash?
        if (pointInRect(p.x, p.y, layout.toolById.trash.rect)) {
          this.juice.triggerBounce('tool_trash', 0.2, 0.22);
          this.engine.trashPlate(idx);
          return;
        }
        // Drop onto a customer slot?
        for (let s = 0; s < 3; s += 1) {
          const slotLayout = layout.customers[s];
          if (pointInRect(p.x, p.y, slotLayout.areaRect)) {
            this.engine.servePlateToCustomer(idx, s as 0 | 1 | 2);
            return;
          }
        }
      }
      // Otherwise select plate
      this.engine.selectPlate(idx);
      this.audio.playButtonPop();
      return;
    }

    if (pending.target.kind === 'drawer') {
      const idx = pending.target.index;
      const snap = this.engine.getSnapshot();
      const drawer = snap.drawers[idx];

      if (pending.dragActive) {
        this.engine.endScrape(idx);
        return;
      }

      // Drop burnt drawer onto trash?
      if (drawer.status === 'BURNT_OUT' && pointInRect(p.x, p.y, layout.toolById.trash.rect)) {
        this.engine.trashDrawer(idx);
        return;
      }

      // Vertical swipe toggles push/pull clearly
      if (Math.abs(dy) > 22 && Math.abs(dy) > Math.abs(dx)) {
        this.engine.toggleDrawerPushPull(idx);
        return;
      }

      if (pending.target.onHandle) {
        this.engine.toggleDrawerPushPull(idx);
      } else {
        this.engine.tapDrawer(idx);
      }
    }
  }

  private handlePointerCancel(e: PointerEvent): void {
    const pending = this.activePointer;
    if (!pending || pending.id !== e.pointerId) return;
    if (pending.target.kind === 'drawer' && pending.dragActive) {
      this.engine.endScrape(pending.target.index);
    }
    this.activePointer = null;
    this.safeReleaseCapture(e.pointerId);
  }

  private handleDayHotspotTap(): void {
    const now = performance.now ? performance.now() : Date.now();
    if (now - this.dayTapWindowStart > 1200) {
      this.dayTapWindowStart = now;
      this.dayTapCount = 1;
    } else {
      this.dayTapCount += 1;
    }
    if (this.dayTapCount >= 3) {
      this.dayTapCount = 0;
      this.dayTapWindowStart = 0;
      const next = !this.opts.isDebugOpen();
      this.opts.setDebugOpen(next);
      this.audio.playButtonPop();
      this.opts.onShowToast(next ? '已开启调试栏' : '已关闭调试栏');
    }
  }

  private handleDebugPanelTap(p: Point): void {
    const layout = this.opts.getLayout();
    for (let i = 0; i < layout.debugButtons.length; i += 1) {
      const b = layout.debugButtons[i];
      if (!pointInRect(p.x, p.y, b.rect)) continue;
      this.audio.playButtonPop();
      if (b.id === 'cockroach') {
        this.engine.debugTriggerCockroach();
      } else if (b.id === 'runner') {
        this.engine.debugTriggerRunner();
      } else if (b.id === 'settlement') {
        this.engine.debugFastForwardSettlement();
      } else if (b.id === 'coins') {
        this.engine.debugAddCoins(100);
        this.opts.onShowToast('+100 测试金币');
      } else if (b.id === 'close') {
        this.opts.setDebugOpen(false);
      }
      return;
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.repeat) return;
    const key = (e.key || '').toLowerCase();
    if (key === 'k') {
      this.engine.debugTriggerCockroach();
    } else if (key === 'l') {
      this.engine.debugTriggerRunner();
    } else if (key === 't') {
      this.engine.debugFastForwardSettlement();
    } else if (key === 'm') {
      this.opts.onToggleMute();
    }
  }

  private safeSetCapture(pointerId: number): void {
    try {
      if (typeof this.canvas.setPointerCapture === 'function') {
        this.canvas.setPointerCapture(pointerId);
      }
    } catch (_err) {
      // Ignore unsupported capture
    }
  }

  private safeReleaseCapture(pointerId: number): void {
    try {
      if (typeof this.canvas.releasePointerCapture === 'function') {
        this.canvas.releasePointerCapture(pointerId);
      }
    } catch (_err) {
      // Ignore unsupported release
    }
  }
}
