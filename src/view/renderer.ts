import { GAME_CONFIG } from '../config/gameConfig';
import type {
  CockroachEvent,
  CustomerEntity,
  DrawerState,
  EngineSnapshot,
  PlateState,
  SettlementSummary,
  ToolId,
  ToppingType,
} from '../config/types';
import type { JuiceManager } from './juice';
import {
  getDrawerHandleRect,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  type CustomerSlotLayout,
  type GameLayout,
  type Point,
  type Rect,
  type StageTransform,
  type ToolButtonLayout,
} from './layout';

export type DragKind = 'sauce' | 'plate' | 'scrape';

export interface ActiveDragState {
  kind: DragKind;
  sourceIndex: 0 | 1;
  pointer: Point;
  startPointer: Point;
  currentProgress: number;
}

export interface RenderContextState {
  snapshot: EngineSnapshot;
  layout: GameLayout;
  transform: StageTransform;
  juice: JuiceManager;
  muted: boolean;
  debugOpen: boolean;
  drag: ActiveDragState | null;
  pointer: Point | null;
  toastText: string;
  toastAlpha: number;
  timeNow: number;
  drawerPullAnim: [number, number];
}

const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

export function getCockroachPosition(c: CockroachEvent): Point {
  return {
    x: c.x * STAGE_WIDTH,
    y: c.y * STAGE_HEIGHT,
  };
}

export function getCustomerVisualRect(slotLayout: CustomerSlotLayout, customer: CustomerEntity): Rect {
  const base = slotLayout.avatarRect;
  if (customer.state !== 'FLEEING') {
    return base;
  }
  const dir = customer.slot === 2 ? 1 : customer.slot === 0 ? -1 : 1;
  const shift = customer.fleeProgress * 110 * dir;
  const bob = Math.abs(Math.sin(customer.fleeProgress * Math.PI * 10)) * 5;
  return {
    x: Math.max(8, Math.min(STAGE_WIDTH - base.w - 8, base.x + shift)),
    y: base.y - bob,
    w: base.w,
    h: base.h,
  };
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function setFont(ctx: CanvasRenderingContext2D, size: number, weight = '700'): void {
  ctx.font = `${weight} ${size}px ${FONT_STACK}`;
}

function getToppingLabel(t: ToppingType): string {
  if (t === 'egg') return '蛋';
  if (t === 'meat') return '肉';
  if (t === 'lettuce') return '菜';
  return '葱';
}

function getToppingColor(t: ToppingType): string {
  if (t === 'egg') return '#f7c948';
  if (t === 'meat') return '#b8533b';
  if (t === 'lettuce') return '#4aa35a';
  return '#2e8540';
}

export class GameRenderer {
  render(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { transform, layout, juice, snapshot } = state;

    ctx.save();
    ctx.setTransform(transform.dpr, 0, 0, transform.dpr, 0, 0);

    // Letterbox backdrop matching Qilou dark jade
    ctx.fillStyle = '#18241e';
    ctx.fillRect(0, 0, transform.cssWidth, transform.cssHeight);

    // Enter logical 450x800 stage
    ctx.translate(transform.offsetX, transform.offsetY);
    ctx.scale(transform.scale, transform.scale);

    // Clip to logical stage
    ctx.beginPath();
    ctx.rect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.clip();

    // Apply visual-only screen shake
    const shake = juice.getShakeOffset();
    ctx.save();
    ctx.translate(STAGE_WIDTH * 0.5 + shake.x, STAGE_HEIGHT * 0.5 + shake.y);
    if (Math.abs(shake.rot) > 0.0001) {
      ctx.rotate(shake.rot);
    }
    ctx.translate(-STAGE_WIDTH * 0.5, -STAGE_HEIGHT * 0.5);

    this.drawBackdrop(ctx, layout);
    this.drawHud(ctx, state);
    this.drawAwning(ctx, layout.awningRect);
    this.drawCustomers(ctx, state);
    this.drawCounterBar(ctx, layout.counterRect);
    this.drawCustomerBarks(ctx, state);
    this.drawMiddleBench(ctx, state);
    this.drawCockroach(ctx, state);
    this.drawBottomTray(ctx, state);
    this.drawParticles(ctx, juice);
    this.drawDragPreview(ctx, state);
    this.drawFlyingCoins(ctx, juice);
    this.drawPopups(ctx, juice);

    // Hint strip when active during play
    if ((snapshot.phase === 'PLAYING' || snapshot.phase === 'DAY_DRAINING') && snapshot.statusHint) {
      this.drawStatusHint(ctx, snapshot.statusHint, state.debugOpen);
    }

    ctx.restore(); // end shake

    // Non-blocking overlays
    if (snapshot.phase === 'TITLE') {
      this.drawTitleOverlay(ctx, state);
    } else if (snapshot.phase === 'SETTLEMENT') {
      this.drawSettlementOverlay(ctx, state);
    }

    if (state.debugOpen) {
      this.drawDebugPanel(ctx, layout);
    }

    if (state.toastAlpha > 0.01 && state.toastText) {
      this.drawToast(ctx, state.toastText, state.toastAlpha, snapshot.phase, state.debugOpen);
    }

    if (snapshot.paused && (snapshot.phase === 'PLAYING' || snapshot.phase === 'DAY_DRAINING')) {
      this.drawPausedOverlay(ctx);
    }

    ctx.restore();
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D, layout: GameLayout): void {
    // Upper arcade street wall (warm vintage cream + gentle sunlit gradient)
    const wallGrad = ctx.createLinearGradient(0, 0, 0, layout.counterRect.y);
    wallGrad.addColorStop(0, '#f3e3bf');
    wallGrad.addColorStop(0.55, '#f8eed4');
    wallGrad.addColorStop(1, '#e8d7b3');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, STAGE_WIDTH, layout.counterRect.y);

    // Subtle vintage Manchurian window arch motifs in background
    ctx.fillStyle = 'rgba(30, 107, 82, 0.08)';
    for (let i = 0; i < 3; i += 1) {
      const wx = 26 + i * 144;
      const wy = layout.awningRect.y + 26;
      drawRoundRect(ctx, wx, wy, 108, 128, 14);
      ctx.fill();
      ctx.strokeStyle = 'rgba(30, 107, 82, 0.12)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Stainless kitchen worktop zone
    const benchGrad = ctx.createLinearGradient(0, 280, 0, 562);
    benchGrad.addColorStop(0, '#d5d9dc');
    benchGrad.addColorStop(0.5, '#c4cacf');
    benchGrad.addColorStop(1, '#aeb6bc');
    ctx.fillStyle = benchGrad;
    ctx.fillRect(0, 280, STAGE_WIDTH, 282);

    // Subtle ceramic tile strip behind bottom tray
    ctx.fillStyle = '#244d3e';
    ctx.fillRect(0, 560, STAGE_WIDTH, STAGE_HEIGHT - 560);
    ctx.fillStyle = '#1b3d31';
    for (let x = 0; x < STAGE_WIDTH; x += 36) {
      ctx.fillRect(x, 560, 2, STAGE_HEIGHT - 560);
    }
    ctx.fillStyle = '#d4a64a';
    ctx.fillRect(0, 558, STAGE_WIDTH, 4);
  }

  private drawHud(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { layout, snapshot, muted } = state;

    // Top bar backing (covers dynamic notch inset cleanly)
    const barGrad = ctx.createLinearGradient(0, 0, 0, layout.hudBar.y + layout.hudBar.h + 4);
    barGrad.addColorStop(0, '#164636');
    barGrad.addColorStop(1, '#1e6b52');
    ctx.fillStyle = barGrad;
    ctx.fillRect(0, 0, STAGE_WIDTH, layout.hudBar.y + layout.hudBar.h + 4);

    // Day hotspot badge (3-tap debug trigger)
    drawRoundRect(ctx, layout.dayHotspot.x, layout.dayHotspot.y, layout.dayHotspot.w, layout.dayHotspot.h, 10);
    ctx.fillStyle = '#f8efd9';
    ctx.fill();
    ctx.strokeStyle = '#143d30';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#1b5a45';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    setFont(ctx, 15, '800');
    ctx.fillText(`第 ${snapshot.day} 天`, layout.dayHotspot.x + layout.dayHotspot.w * 0.5, layout.dayHotspot.y + layout.dayHotspot.h * 0.5 + 1);

    // Timer pill
    const isDraining = snapshot.phase === 'DAY_DRAINING';
    const lowTime = snapshot.timeLeft <= 15 && snapshot.phase === 'PLAYING';
    drawRoundRect(ctx, layout.timerRect.x, layout.timerRect.y, layout.timerRect.w, layout.timerRect.h, 10);
    ctx.fillStyle = isDraining ? '#c93b2b' : lowTime ? '#e65a28' : '#263830';
    ctx.fill();
    ctx.strokeStyle = '#e5c171';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#fffaf0';
    setFont(ctx, isDraining ? 13 : 16, '800');
    const timerText = isDraining ? '收尾中' : `${Math.ceil(snapshot.timeLeft)}s`;
    ctx.fillText(timerText, layout.timerRect.x + layout.timerRect.w * 0.5, layout.timerRect.y + layout.timerRect.h * 0.5 + 1);

    // Coins & daily target pill
    const cRect = layout.coinsRect;
    drawRoundRect(ctx, cRect.x, cRect.y, cRect.w, cRect.h, 10);
    ctx.fillStyle = '#263830';
    ctx.fill();
    ctx.strokeStyle = '#e5c171';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Small gold coin icon
    const coinX = cRect.x + 20;
    const coinY = cRect.y + cRect.h * 0.5;
    ctx.beginPath();
    ctx.arc(coinX, coinY, 10, 0, Math.PI * 2);
    ctx.fillStyle = '#f5bf3d';
    ctx.fill();
    ctx.strokeStyle = '#9f6a0c';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#9f6a0c';
    setFont(ctx, 11, '900');
    ctx.fillText('¥', coinX, coinY + 1);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffe596';
    setFont(ctx, 15, '800');
    ctx.fillText(`${snapshot.coins}`, coinX + 16, coinY + 1);

    ctx.textAlign = 'right';
    const targetMet = snapshot.dayRevenue >= snapshot.dayTarget;
    ctx.fillStyle = targetMet ? '#7be69b' : '#d5e5dc';
    setFont(ctx, 12, '700');
    ctx.fillText(`营业 ${snapshot.dayRevenue}/${snapshot.dayTarget}`, cRect.x + cRect.w - 10, coinY + 1);

    // Mute toggle button
    const mRect = layout.muteRect;
    drawRoundRect(ctx, mRect.x, mRect.y, mRect.w, mRect.h, 10);
    ctx.fillStyle = muted ? '#5c3c38' : '#2a7d60';
    ctx.fill();
    ctx.strokeStyle = '#f3e3bf';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Draw clean speaker vector icon
    const mx = mRect.x + mRect.w * 0.5;
    const my = mRect.y + mRect.h * 0.5;
    ctx.fillStyle = '#fffaf0';
    ctx.beginPath();
    ctx.moveTo(mx - 9, my - 4);
    ctx.lineTo(mx - 4, my - 4);
    ctx.lineTo(mx + 2, my - 9);
    ctx.lineTo(mx + 2, my + 9);
    ctx.lineTo(mx - 4, my + 4);
    ctx.lineTo(mx - 9, my + 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = muted ? '#ff9d92' : '#fffaf0';
    ctx.lineWidth = 2;
    if (muted) {
      ctx.beginPath();
      ctx.moveTo(mx + 6, my - 5);
      ctx.lineTo(mx + 12, my + 5);
      ctx.moveTo(mx + 12, my - 5);
      ctx.lineTo(mx + 6, my + 5);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(mx + 4, my, 4.5, -0.7, 0.7);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(mx + 4, my, 8.5, -0.65, 0.65);
      ctx.stroke();
    }
  }

  private drawAwning(ctx: CanvasRenderingContext2D, rect: Rect): void {
    const stripeW = 25;
    const count = Math.ceil(rect.w / stripeW);
    for (let i = 0; i < count; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#1e6b52' : '#f9f1dc';
      ctx.fillRect(i * stripeW, rect.y, stripeW, rect.h - 4);
      ctx.beginPath();
      ctx.arc(i * stripeW + stripeW * 0.5, rect.y + rect.h - 4, stripeW * 0.5, 0, Math.PI);
      ctx.fill();
    }
    // Bottom trim line
    ctx.strokeStyle = 'rgba(20, 61, 48, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, rect.y + rect.h - 4);
    ctx.lineTo(rect.w, rect.y + rect.h - 4);
    ctx.stroke();
  }

  private drawCounterBar(ctx: CanvasRenderingContext2D, rect: Rect): void {
    const grad = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h);
    grad.addColorStop(0, '#c89b63');
    grad.addColorStop(0.3, '#a97740');
    grad.addColorStop(1, '#754e24');
    ctx.fillStyle = grad;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

    ctx.fillStyle = 'rgba(255, 240, 200, 0.35)';
    ctx.fillRect(rect.x, rect.y, rect.w, 3);
    ctx.fillStyle = 'rgba(44, 36, 30, 0.4)';
    ctx.fillRect(rect.x, rect.y + rect.h - 3, rect.w, 3);
  }

  private drawCustomers(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { snapshot, layout, timeNow } = state;

    // Pass 1: empty stools and waiting customers
    for (let i = 0; i < 3; i += 1) {
      const slotLayout = layout.customers[i];
      const customer = snapshot.customers[i];
      if (!customer) {
        ctx.fillStyle = 'rgba(92, 77, 65, 0.14)';
        drawRoundRect(
          ctx,
          slotLayout.avatarRect.x + 14,
          layout.counterRect.y - 20,
          slotLayout.avatarRect.w - 28,
          20,
          6
        );
        ctx.fill();
        continue;
      }

      if (customer.state !== 'FLEEING') {
        this.drawWaitingCustomer(ctx, slotLayout, customer, timeNow, snapshot.selectedPlate !== null);
      }
    }

    // Pass 2: fleeing runner uncle on top z-layer so adjacent order bubbles never clip him
    for (let i = 0; i < 3; i += 1) {
      const slotLayout = layout.customers[i];
      const customer = snapshot.customers[i];
      if (customer && customer.state === 'FLEEING') {
        this.drawFleeingRunner(ctx, slotLayout, customer, timeNow);
      }
    }
  }

  private drawWaitingCustomer(
    ctx: CanvasRenderingContext2D,
    slotLayout: CustomerSlotLayout,
    customer: CustomerEntity,
    timeNow: number,
    highlightServeTarget: boolean
  ): void {
    const ratio = customer.maxPatience > 0 ? Math.max(0, Math.min(1, customer.patience / customer.maxPatience)) : 0;
    const isUrgent = ratio < 0.25;
    const jitterX = isUrgent ? Math.sin(timeNow * 42 + customer.slot * 2) * 3 : 0;

    // Order bubble
    const br = slotLayout.bubbleRect;
    drawRoundRect(ctx, br.x + jitterX, br.y, br.w, br.h, 10);
    ctx.fillStyle = highlightServeTarget ? '#fff9e0' : '#fffdf7';
    ctx.fill();
    ctx.strokeStyle = highlightServeTarget
      ? '#e5a93c'
      : customer.order.noScallion
        ? '#c93b2b'
        : '#3d332a';
    ctx.lineWidth = highlightServeTarget ? 3 : 2;
    ctx.stroke();

    // Pointer tail
    const tailX = br.x + br.w * 0.5 + jitterX;
    ctx.fillStyle = highlightServeTarget ? '#fff9e0' : '#fffdf7';
    ctx.beginPath();
    ctx.moveTo(tailX - 6, br.y + br.h - 1);
    ctx.lineTo(tailX + 6, br.y + br.h - 1);
    ctx.lineTo(tailX, br.y + br.h + 7);
    ctx.closePath();
    ctx.fill();

    // Order name row
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    setFont(ctx, 11, '800');
    ctx.fillStyle = '#2c241e';
    ctx.fillText(customer.order.label, br.x + br.w * 0.5 + jitterX, br.y + 13);

    // Topping badges inside bubble
    const main = customer.order.mainToppings;
    const badges: ToppingType[] = customer.order.noScallion ? [...main] : [...main, 'scallion'];
    const badgeSize = 20;
    const badgeGap = 4;
    const totalW = badges.length * badgeSize + (badges.length - 1) * badgeGap;
    let bx = br.x + (br.w - totalW) * 0.5 + jitterX;
    const by = br.y + 23;
    for (let i = 0; i < badges.length; i += 1) {
      const t = badges[i];
      drawRoundRect(ctx, bx, by, badgeSize, badgeSize, 5);
      ctx.fillStyle = getToppingColor(t);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = t === 'egg' ? '#4a3200' : '#ffffff';
      setFont(ctx, 11, '800');
      ctx.fillText(getToppingLabel(t), bx + badgeSize * 0.5, by + badgeSize * 0.5 + 1);
      bx += badgeSize + badgeGap;
    }

    // High-contrast RED 走青 tag OR green 加葱 note
    if (customer.order.noScallion) {
      drawRoundRect(ctx, br.x + 12 + jitterX, br.y + br.h - 18, br.w - 24, 15, 5);
      ctx.fillStyle = '#c93b2b';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      setFont(ctx, 10, '900');
      ctx.fillText('走青 · 不要葱', br.x + br.w * 0.5 + jitterX, br.y + br.h - 10);
    } else {
      ctx.fillStyle = '#2e8540';
      setFont(ctx, 10, '700');
      ctx.fillText('加葱 · 要豉油', br.x + br.w * 0.5 + jitterX, br.y + br.h - 10);
    }

    // Patience bar
    const pr = slotLayout.patienceRect;
    drawRoundRect(ctx, pr.x + jitterX, pr.y, pr.w, pr.h, 4);
    ctx.fillStyle = '#3b332c';
    ctx.fill();
    if (ratio > 0.01) {
      drawRoundRect(ctx, pr.x + 1 + jitterX, pr.y + 1, Math.max(4, (pr.w - 2) * ratio), pr.h - 2, 3);
      ctx.fillStyle = ratio > 0.5 ? '#35b462' : ratio > 0.25 ? '#f2bd36' : '#e03e2d';
      ctx.fill();
    }

    // Character avatar bust
    const ar = slotLayout.avatarRect;
    const cx = ar.x + ar.w * 0.5 + jitterX;
    const bob = Math.sin(timeNow * 4 + customer.slot * 1.9) * 1.8;
    const headY = ar.y + 18 + bob;
    const shirtColors: Record<CustomerEntity['archetype'], string> = {
      office: '#39608c',
      auntie: '#9c4c68',
      student: '#3c8566',
      runner: '#d15d2c',
    };

    // Shoulders
    ctx.fillStyle = shirtColors[customer.archetype];
    drawRoundRect(ctx, cx - 24, headY + 14, 48, Math.max(18, ar.y + ar.h - (headY + 12)), 14);
    ctx.fill();
    ctx.strokeStyle = '#2c241e';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Head
    ctx.beginPath();
    ctx.arc(cx, headY, 17, 0, Math.PI * 2);
    ctx.fillStyle = customer.mood === 'angry' ? '#d47e6e' : '#f7d2b2';
    ctx.fill();
    ctx.strokeStyle = '#2c241e';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Hair / cap
    ctx.fillStyle = customer.archetype === 'auntie' ? '#4a3531' : '#26211e';
    ctx.beginPath();
    ctx.arc(cx, headY - 3, 17, Math.PI, Math.PI * 2);
    ctx.fill();

    // Runner subtle sunglasses cue before fleeing
    if (customer.isRunner) {
      ctx.fillStyle = '#1d1d1f';
      ctx.fillRect(cx - 11, headY - 3, 9, 5);
      ctx.fillRect(cx + 2, headY - 3, 9, 5);
      ctx.fillRect(cx - 2, headY - 2, 4, 2);
    } else {
      // Eyes
      ctx.fillStyle = '#2c241e';
      ctx.beginPath();
      ctx.arc(cx - 6, headY, 2, 0, Math.PI * 2);
      ctx.arc(cx + 6, headY, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mouth based on mood
    ctx.strokeStyle = '#5c2d23';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (customer.mood === 'angry' || isUrgent) {
      ctx.arc(cx, headY + 10, 5, Math.PI * 1.15, Math.PI * 1.85);
    } else if (customer.mood === 'happy') {
      ctx.arc(cx, headY + 5, 5, 0.15, Math.PI - 0.15);
    } else {
      ctx.moveTo(cx - 4, headY + 8);
      ctx.lineTo(cx + 4, headY + 8);
    }
    ctx.stroke();
  }

  private drawCustomerBarks(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { snapshot, layout, timeNow } = state;
    for (let i = 0; i < 3; i += 1) {
      const customer = snapshot.customers[i];
      if (!customer || customer.state === 'FLEEING' || !customer.bubbleText || customer.bubbleTimer <= 0) {
        continue;
      }
      const slotLayout = layout.customers[i];
      const ratio = customer.maxPatience > 0 ? Math.max(0, Math.min(1, customer.patience / customer.maxPatience)) : 0;
      const jitterX = ratio < 0.25 ? Math.sin(timeNow * 42 + customer.slot * 2) * 3 : 0;
      const cx = slotLayout.avatarRect.x + slotLayout.avatarRect.w * 0.5 + jitterX;
      const bw = Math.min(138, slotLayout.areaRect.w + 4);
      const bx = Math.max(6, Math.min(STAGE_WIDTH - bw - 6, cx - bw * 0.5));
      const by = layout.counterRect.y + 1;
      drawRoundRect(ctx, bx, by, bw, 18, 6);
      ctx.fillStyle = customer.mood === 'angry' ? '#c93b2b' : 'rgba(38, 30, 24, 0.94)';
      ctx.fill();
      ctx.strokeStyle = customer.mood === 'angry' ? '#ffd2c8' : 'rgba(245, 214, 140, 0.75)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.fillStyle = '#fffaf0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      setFont(ctx, 10, '700');
      ctx.fillText(customer.bubbleText.slice(0, 11), bx + bw * 0.5, by + 9.5);
    }
  }

  private drawFleeingRunner(
    ctx: CanvasRenderingContext2D,
    slotLayout: CustomerSlotLayout,
    customer: CustomerEntity,
    timeNow: number
  ): void {
    const visual = getCustomerVisualRect(slotLayout, customer);
    const cx = visual.x + visual.w * 0.5;
    const headY = visual.y + 18;
    const pulse = 0.5 + 0.5 * Math.sin(timeNow * 16);

    // Urgent tapping halo
    ctx.beginPath();
    ctx.arc(cx, headY + 8, 34 + pulse * 6, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(235, 64, 52, ${0.18 + pulse * 0.18})`;
    ctx.fill();
    ctx.strokeStyle = '#e53935';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Jacket
    drawRoundRect(ctx, cx - 24, headY + 14, 48, 30, 12);
    ctx.fillStyle = '#c84b28';
    ctx.fill();
    ctx.strokeStyle = '#2c241e';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Head
    ctx.beginPath();
    ctx.arc(cx, headY, 18, 0, Math.PI * 2);
    ctx.fillStyle = '#f2c49b';
    ctx.fill();
    ctx.stroke();

    // Slick hair + sunglasses + mustache
    ctx.fillStyle = '#1f1b18';
    ctx.beginPath();
    ctx.arc(cx, headY - 4, 18, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111111';
    ctx.fillRect(cx - 12, headY - 4, 10, 6);
    ctx.fillRect(cx + 2, headY - 4, 10, 6);
    ctx.fillRect(cx - 2, headY - 2, 4, 2);
    // Mustache
    ctx.fillStyle = '#2b2420';
    ctx.fillRect(cx - 7, headY + 6, 14, 3);

    // Shout bubble (compact, clamped inside stage, drawn cleanly on top z-layer)
    const bw = 164;
    const bh = 40;
    const bx = Math.max(8, Math.min(STAGE_WIDTH - bw - 8, cx - bw * 0.5));
    const by = slotLayout.bubbleRect.y + 4;
    drawRoundRect(ctx, bx, by, bw, bh, 10);
    ctx.fillStyle = '#ffe66d';
    ctx.fill();
    ctx.strokeStyle = '#c93b2b';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#9b1c1c';
    setFont(ctx, 11, '900');
    ctx.fillText('「几千万生意啊，稳阵啦！」', bx + bw * 0.5, by + 13);
    ctx.fillStyle = '#b91c1c';
    setFont(ctx, 10, '800');
    ctx.fillText('点佢捉住 · 双倍赔钱!', bx + bw * 0.5, by + 28);

    // Countdown bar clamped inside stage
    const ratio = customer.fleeDuration > 0 ? Math.max(0, customer.fleeTimer / customer.fleeDuration) : 0;
    const barW = 74;
    const barX = Math.max(8, Math.min(STAGE_WIDTH - barW - 8, cx - barW * 0.5));
    drawRoundRect(ctx, barX, slotLayout.patienceRect.y, barW, 9, 4);
    ctx.fillStyle = '#2c241e';
    ctx.fill();
    drawRoundRect(ctx, barX + 1, slotLayout.patienceRect.y + 1, Math.max(2, (barW - 2) * ratio), 7, 3);
    ctx.fillStyle = '#ff4b3a';
    ctx.fill();
  }

  private drawMiddleBench(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { layout, snapshot } = state;

    // Steamer stainless steel chassis
    const ch = layout.steamerChassis;
    drawRoundRect(ctx, ch.x, ch.y, ch.w, ch.h, 14);
    const steelGrad = ctx.createLinearGradient(ch.x, ch.y, ch.x + ch.w, ch.y + ch.h);
    steelGrad.addColorStop(0, '#8d969d');
    steelGrad.addColorStop(0.35, '#a8b0b6');
    steelGrad.addColorStop(0.7, '#757f87');
    steelGrad.addColorStop(1, '#58626a');
    ctx.fillStyle = steelGrad;
    ctx.fill();
    ctx.strokeStyle = '#363d42';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Specular bars on steamer cabinet
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(ch.x + 8, ch.y + 3, ch.w - 16, 4);

    // Draw both steamer drawers
    for (let i = 0; i < 2; i += 1) {
      const idx = i as 0 | 1;
      this.drawDrawer(ctx, state, snapshot.drawers[idx], idx);
    }

    // Plating zone panel
    const pz = layout.platingZone;
    drawRoundRect(ctx, pz.x, pz.y, pz.w, pz.h, 14);
    ctx.fillStyle = '#eae2d0';
    ctx.fill();
    ctx.strokeStyle = '#5c4d41';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Plating header tag
    const ph = layout.platingHeader;
    drawRoundRect(ctx, ph.x, ph.y, ph.w, ph.h, 8);
    ctx.fillStyle = '#1e6b52';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fffaf0';
    setFont(ctx, 12, '800');
    ctx.fillText('青花瓷出餐碟', ph.x + ph.w * 0.5, ph.y + ph.h * 0.5 + 1);

    // Draw plates
    for (let i = 0; i < 2; i += 1) {
      const idx = i as 0 | 1;
      const isDragged = state.drag !== null && state.drag.kind === 'plate' && state.drag.sourceIndex === idx;
      this.drawPlate(ctx, state, snapshot.plates[idx], idx, isDragged);
    }
  }

  private drawDrawer(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    drawer: DrawerState,
    idx: 0 | 1
  ): void {
    const { layout, snapshot, timeNow } = state;
    const dLayout = layout.drawers[idx];
    const isActive = snapshot.activeDrawer === idx;
    const pullFactor = state.drawerPullAnim[idx];

    // Recessed steaming cavity
    drawRoundRect(ctx, dLayout.slotRect.x, dLayout.slotRect.y, dLayout.slotRect.w, dLayout.slotRect.h, 10);
    ctx.fillStyle = drawer.status === 'STEAMING' ? '#2c2926' : '#3d454b';
    ctx.fill();

    // Animated pull-out horizontal offset
    const shiftX = pullFactor * 14;
    const dr: Rect = {
      x: dLayout.baseRect.x + shiftX,
      y: dLayout.baseRect.y,
      w: dLayout.baseRect.w,
      h: dLayout.baseRect.h,
    };

    // Active drawer glow ring
    if (isActive) {
      drawRoundRect(ctx, dr.x - 3, dr.y - 3, dr.w + 6, dr.h + 6, 12);
      ctx.strokeStyle = '#ffd15c';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Drawer tray body
    drawRoundRect(ctx, dr.x, dr.y, dr.w, dr.h, 9);
    if (!drawer.isPulledOut && drawer.status === 'STEAMING') {
      // Closed stainless steel door while steaming
      const doorGrad = ctx.createLinearGradient(dr.x, dr.y, dr.x, dr.y + dr.h);
      doorGrad.addColorStop(0, '#c8d0d6');
      doorGrad.addColorStop(0.5, '#99a3ab');
      doorGrad.addColorStop(1, '#758088');
      ctx.fillStyle = doorGrad;
    } else if (drawer.status === 'BURNT_OUT') {
      ctx.fillStyle = '#3d2f2b';
    } else {
      ctx.fillStyle = snapshot.upgrades.copper_tray ? '#dfbe99' : '#e4eaee';
    }
    ctx.fill();
    ctx.strokeStyle = drawer.status === 'READY_TO_SCRAPE'
      ? drawer.quality === 'OVERCOOKED' ? '#e68b2e' : '#2ecc71'
      : drawer.status === 'BURNT_OUT'
        ? '#e03e2d'
        : '#495259';
    ctx.lineWidth = drawer.status === 'READY_TO_SCRAPE' || drawer.status === 'BURNT_OUT' ? 3 : 2;
    ctx.stroke();

    // Inner tray content
    const cx = dr.x + dr.w * 0.5;
    const cy = dr.y + dr.h * 0.44;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (drawer.status === 'STEAMING') {
      // Heat glow + progress gauge
      const th = snapshot.steamThresholds;
      const ratio = Math.min(1, drawer.steamTime / th.overcookedEnd);
      const isPerfectZone = drawer.steamTime >= th.rawEnd && drawer.steamTime < th.perfectEnd;
      const isOverZone = drawer.steamTime >= th.perfectEnd;

      ctx.fillStyle = isOverZone ? '#ff7638' : isPerfectZone ? '#59e083' : '#f7d06b';
      setFont(ctx, 14, '900');
      const statusText = isOverZone ? '偏老！快拉出' : isPerfectZone ? '刚刚好！拉出' : '猛火蒸制中…';
      ctx.fillText(statusText, cx, dr.y + 26);

      // Multi-zone progress bar
      const gx = dr.x + 18;
      const gy = dr.y + 44;
      const gw = dr.w - 36;
      const gh = 16;
      drawRoundRect(ctx, gx, gy, gw, gh, 8);
      ctx.fillStyle = '#2b3033';
      ctx.fill();

      const rawFrac = th.rawEnd / th.overcookedEnd;
      const perfFrac = th.perfectEnd / th.overcookedEnd;
      ctx.fillStyle = 'rgba(247, 208, 107, 0.32)';
      ctx.fillRect(gx + 2, gy + 2, (gw - 4) * rawFrac, gh - 4);
      ctx.fillStyle = 'rgba(46, 204, 113, 0.42)';
      ctx.fillRect(gx + 2 + (gw - 4) * rawFrac, gy + 2, (gw - 4) * (perfFrac - rawFrac), gh - 4);
      ctx.fillStyle = 'rgba(231, 76, 60, 0.42)';
      ctx.fillRect(gx + 2 + (gw - 4) * perfFrac, gy + 2, (gw - 4) * (1 - perfFrac), gh - 4);

      drawRoundRect(ctx, gx + 1, gy + 1, Math.max(6, (gw - 2) * ratio), gh - 2, 7);
      ctx.fillStyle = isOverZone ? '#e74c3c' : isPerfectZone ? '#2ecc71' : '#f5c242';
      ctx.fill();

      // Tiny toppings badge row
      this.drawMiniToppingsRow(ctx, drawer.toppings, cx, dr.y + 74);
    } else if (drawer.status === 'EMPTY') {
      ctx.fillStyle = '#5a656e';
      setFont(ctx, 13, '800');
      ctx.fillText(drawer.isPulledOut ? '空抽屉 · 点米浆' : '已合上 · 点开', cx, cy);
    } else if (drawer.status === 'POURING') {
      const p = drawer.pourDuration > 0 ? Math.min(1, drawer.pourTimer / drawer.pourDuration) : 1;
      drawRoundRect(ctx, dr.x + 16, dr.y + 12, (dr.w - 32) * (0.3 + p * 0.7), dr.h - 42, 16);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.fill();
      ctx.fillStyle = '#256651';
      setFont(ctx, 13, '800');
      ctx.fillText('灌米浆中…', cx, cy);
    } else if (drawer.status === 'BATTER_READY' || drawer.status === 'UNDERCOOKED_OUT') {
      // Glossy rice batter sheet
      drawRoundRect(ctx, dr.x + 14, dr.y + 10, dr.w - 28, dr.h - 38, 12);
      ctx.fillStyle = '#fffdf7';
      ctx.fill();
      ctx.strokeStyle = 'rgba(180, 190, 198, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      this.drawToppingScatter(ctx, drawer.toppings, dr.x + 22, dr.y + 16, dr.w - 44, dr.h - 50);

      ctx.fillStyle = drawer.status === 'UNDERCOOKED_OUT' ? '#c96f1b' : '#2b5e4b';
      setFont(ctx, 11, '800');
      const tip =
        drawer.status === 'UNDERCOOKED_OUT'
          ? '未熟！推回继续蒸'
          : drawer.toppings.length === 0
            ? '米浆就绪 · 加配料'
            : '点拉手推入开蒸';
      ctx.fillText(tip, cx, dr.y + dr.h - 33);
    } else if (drawer.status === 'READY_TO_SCRAPE') {
      this.drawScrapeableSheet(ctx, dr, drawer, timeNow);
    } else if (drawer.status === 'BURNT_OUT') {
      // Charred black rice sheet
      drawRoundRect(ctx, dr.x + 14, dr.y + 10, dr.w - 28, dr.h - 38, 12);
      ctx.fillStyle = '#1f1916';
      ctx.fill();
      ctx.fillStyle = '#ff6b57';
      setFont(ctx, 15, '900');
      ctx.fillText('糊咗！拖/点垃圾桶', cx, cy);
    }

    // Top-left drawer label
    ctx.fillStyle = drawer.status === 'BURNT_OUT' ? '#ff9d92' : '#3a4247';
    setFont(ctx, 10, '800');
    ctx.textAlign = 'left';
    ctx.fillText(`${idx + 1}号`, dr.x + 8, dr.y + 12);

    // Metallic handle bar at bottom edge
    const hr = getDrawerHandleRect(dLayout, drawer.isPulledOut);
    drawRoundRect(ctx, hr.x, hr.y, hr.w, hr.h, 6);
    ctx.fillStyle = drawer.status === 'READY_TO_SCRAPE' ? '#258c55' : '#434c54';
    ctx.fill();
    ctx.strokeStyle = '#d4dde3';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    setFont(ctx, 10, '800');
    ctx.fillText(drawer.isPulledOut ? '推入' : '拉出', hr.x + hr.w * 0.5, hr.y + hr.h * 0.5 + 1);
  }

  private drawScrapeableSheet(
    ctx: CanvasRenderingContext2D,
    dr: Rect,
    drawer: DrawerState,
    timeNow: number
  ): void {
    const p = Math.max(0, Math.min(1, drawer.scrapeProgress));
    const sheetLeft = dr.x + 14;
    const sheetTop = dr.y + 10;
    const fullW = dr.w - 28;
    const sheetH = dr.h - 40;
    const compressStart = sheetLeft + p * (fullW * 0.62);
    const remainW = Math.max(24, sheetLeft + fullW - compressStart);

    // Remaining unfolded sheet
    drawRoundRect(ctx, compressStart, sheetTop, remainW, sheetH, 10);
    ctx.fillStyle = drawer.quality === 'OVERCOOKED' ? '#f5dca8' : '#fffdf4';
    ctx.fill();
    ctx.strokeStyle = 'rgba(150, 140, 120, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Toppings visible on remaining sheet
    this.drawToppingScatter(ctx, drawer.toppings, compressStart + 4, sheetTop + 6, Math.max(12, remainW - 8), sheetH - 12);

    // Pleated folded rolls accumulating behind the scraper blade
    const rollCount = Math.min(4, Math.max(1, Math.ceil(p * 4)));
    if (p > 0.03) {
      for (let r = 0; r < rollCount; r += 1) {
        const rx = compressStart - 8 - r * 7;
        if (rx < sheetLeft - 4) break;
        drawRoundRect(ctx, rx, sheetTop + 4, 12, sheetH - 8, 6);
        ctx.fillStyle = drawer.quality === 'OVERCOOKED' ? '#e7c17c' : '#f7f1de';
        ctx.fill();
        ctx.strokeStyle = 'rgba(130, 118, 98, 0.6)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    // Moving stainless steel scraper blade
    const bladeX = compressStart;
    ctx.fillStyle = '#5c6670';
    drawRoundRect(ctx, bladeX - 4, sheetTop - 4, 8, sheetH + 8, 3);
    ctx.fill();
    ctx.fillStyle = '#d8e0e6';
    ctx.fillRect(bladeX - 1, sheetTop - 2, 3, sheetH + 4);

    // Animated swipe-right cue arrow
    const pulseX = Math.sin(timeNow * 8) * 5;
    ctx.textAlign = 'center';
    ctx.fillStyle = drawer.quality === 'OVERCOOKED' ? '#9a4f00' : '#0f6b3a';
    setFont(ctx, 13, '900');
    ctx.fillText(
      p > 0.05 ? `刮肠 ${Math.round(p * 100)}% →` : '向右刮 →',
      dr.x + dr.w * 0.5 + pulseX,
      dr.y + dr.h - 33
    );
  }

  private drawToppingScatter(
    ctx: CanvasRenderingContext2D,
    toppings: ToppingType[],
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    for (let i = 0; i < toppings.length; i += 1) {
      const t = toppings[i];
      ctx.fillStyle = getToppingColor(t);
      const count = t === 'scallion' ? 6 : 4;
      for (let j = 0; j < count; j += 1) {
        const fx = ((i * 37 + j * 53 + 17) % 100) / 100;
        const fy = ((i * 29 + j * 61 + 23) % 100) / 100;
        const px = x + 6 + fx * Math.max(4, w - 12);
        const py = y + 6 + fy * Math.max(4, h - 12);
        ctx.beginPath();
        if (t === 'scallion') {
          ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        } else if (t === 'egg') {
          ctx.ellipse(px, py, 7, 4.5, 0.2 * j, 0, Math.PI * 2);
        } else if (t === 'meat') {
          ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        } else {
          ctx.ellipse(px, py, 8, 4, -0.3 * j, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    }
  }

  private drawMiniToppingsRow(ctx: CanvasRenderingContext2D, toppings: ToppingType[], cx: number, cy: number): void {
    if (toppings.length === 0) return;
    const size = 18;
    const gap = 4;
    const total = toppings.length * size + (toppings.length - 1) * gap;
    let x = cx - total * 0.5;
    for (let i = 0; i < toppings.length; i += 1) {
      const t = toppings[i];
      drawRoundRect(ctx, x, cy - size * 0.5, size, size, 4);
      ctx.fillStyle = getToppingColor(t);
      ctx.fill();
      ctx.fillStyle = t === 'egg' ? '#4a3200' : '#ffffff';
      setFont(ctx, 10, '800');
      ctx.textAlign = 'center';
      ctx.fillText(getToppingLabel(t), x + size * 0.5, cy + 1);
      x += size + gap;
    }
  }

  private drawPlate(
    ctx: CanvasRenderingContext2D,
    state: RenderContextState,
    plate: PlateState,
    idx: 0 | 1,
    dimmed: boolean
  ): void {
    const pLayout = state.layout.plates[idx];
    const isSelected = state.snapshot.selectedPlate === idx;
    const { cx, cy, radius } = pLayout;

    ctx.save();
    if (dimmed) ctx.globalAlpha = 0.32;

    // Selection halo
    if (isSelected) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 7, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(245, 191, 61, 0.35)';
      ctx.fill();
      ctx.strokeStyle = '#e5a93c';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Drop shadow
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, radius, radius * 0.92, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(44, 36, 30, 0.16)';
    ctx.fill();

    // Blue-and-white porcelain rim
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#fcfcfa';
    ctx.fill();
    ctx.strokeStyle = '#255299';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Decorative blue dashes around rim
    ctx.save();
    ctx.strokeStyle = 'rgba(37, 82, 153, 0.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Inner recessed dish
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 11, 0, Math.PI * 2);
    ctx.fillStyle = '#f2f5f8';
    ctx.fill();

    if (plate.status === 'EMPTY') {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#8b99ad';
      setFont(ctx, 11, '700');
      ctx.fillText(`空碟 ${idx + 1}`, cx, cy);
    } else {
      this.drawPlatedRollGraphic(ctx, cx, cy, plate);
      // Status badge below plate
      const badgeText = plate.hasSauce ? '已淋豉油 · 可上菜' : '待淋豉油';
      const badgeBg = plate.hasSauce ? '#9c430e' : '#c93b2b';
      drawRoundRect(ctx, cx - 50, cy + radius - 16, 100, 18, 6);
      ctx.fillStyle = badgeBg;
      ctx.fill();
      ctx.fillStyle = '#fffaf0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      setFont(ctx, 10, '800');
      ctx.fillText(badgeText, cx, cy + radius - 7);
    }

    ctx.restore();
  }

  private drawPlatedRollGraphic(ctx: CanvasRenderingContext2D, cx: number, cy: number, plate: PlateState): void {
    const rollColor = plate.quality === 'OVERCOOKED' ? '#e7c687' : '#fffdf4';
    const rollStroke = plate.quality === 'OVERCOOKED' ? '#c29246' : '#c8c3b2';

    // 3 plump glossy rice noodle rolls
    for (let i = -1; i <= 1; i += 1) {
      drawRoundRect(ctx, cx - 31, cy - 18 + i * 14, 62, 13, 6);
      ctx.fillStyle = rollColor;
      ctx.fill();
      ctx.strokeStyle = rollStroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Glossy highlight strip
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(cx - 24, cy - 15 + i * 14, 48, 3);
    }

    // Sweet soy sauce amber glaze sheen when SAUCED
    if (plate.hasSauce) {
      ctx.fillStyle = 'rgba(138, 55, 10, 0.56)';
      drawRoundRect(ctx, cx - 28, cy - 20, 56, 40, 14);
      ctx.fill();
      ctx.fillStyle = 'rgba(242, 174, 61, 0.45)';
      ctx.fillRect(cx - 20, cy - 10, 38, 3);
      ctx.fillRect(cx - 16, cy + 4, 34, 3);
    }

    // Visible mini topping badges at top edge
    this.drawMiniToppingsRow(ctx, plate.toppings, cx, cy - 28);
  }

  private drawCockroach(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const c = state.snapshot.cockroach;
    if (!c.active) return;

    const pos = getCockroachPosition(c);
    const facing = c.vx >= 0 ? 0 : Math.PI;
    const wiggle = Math.sin(c.wigglePhase) * 4;

    ctx.save();
    ctx.translate(pos.x, pos.y);

    // Urgent warning ring
    const pulse = 0.5 + 0.5 * Math.sin(state.timeNow * 14);
    ctx.beginPath();
    ctx.arc(0, 0, 26 + pulse * 5, 0, Math.PI * 2);
    ctx.strokeStyle = state.snapshot.slapMode ? '#ffeb3b' : 'rgba(229, 57, 53, 0.75)';
    ctx.lineWidth = state.snapshot.slapMode ? 3.5 : 2;
    ctx.stroke();

    ctx.rotate(facing);

    // Twitching legs
    ctx.strokeStyle = '#3b1e0e';
    ctx.lineWidth = 2.2;
    for (let i = -1; i <= 1; i += 1) {
      const lx = i * 9;
      const swing = (i % 2 === 0 ? 1 : -1) * wiggle * 0.6;
      ctx.beginPath();
      ctx.moveTo(lx, -6);
      ctx.lineTo(lx - 4 + swing, -17);
      ctx.moveTo(lx, 6);
      ctx.lineTo(lx - 4 - swing, 17);
      ctx.stroke();
    }

    // Iconic "twin ponytail" antennae!
    ctx.strokeStyle = '#2d1407';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(15, -4);
    ctx.quadraticCurveTo(28, -16 + wiggle, 38, -22 + wiggle);
    ctx.moveTo(15, 4);
    ctx.quadraticCurveTo(28, 16 - wiggle, 38, 22 - wiggle);
    ctx.stroke();

    // Glossy brown body carapace
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 10, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#5c2a12';
    ctx.fill();
    ctx.strokeStyle = '#291106';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 220, 180, 0.32)';
    ctx.beginPath();
    ctx.ellipse(-2, -3, 10, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Label tag above roach
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fffaf0';
    drawRoundRect(ctx, pos.x - 30, pos.y - 38, 60, 16, 5);
    ctx.fillStyle = state.snapshot.slapMode ? '#c93b2b' : 'rgba(44,36,30,0.8)';
    ctx.fill();
    ctx.fillStyle = '#fffaf0';
    setFont(ctx, 10, '800');
    ctx.fillText(state.snapshot.slapMode ? '拍佢!!' : '双马尾', pos.x, pos.y - 30);
  }

  private drawBottomTray(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { layout, juice, snapshot } = state;

    for (let i = 0; i < layout.tools.length; i += 1) {
      const btn = layout.tools[i];
      const scale = juice.getBounceScale(`tool_${btn.id}`);
      const isSlapActive = btn.id === 'slipper' && snapshot.slapMode;
      const isRoachAlert = btn.id === 'slipper' && snapshot.cockroach.active && !snapshot.slapMode;
      const pulse = isRoachAlert ? 0.5 + 0.5 * Math.sin(state.timeNow * 14) : 0;

      ctx.save();
      const cx = btn.rect.x + btn.rect.w * 0.5;
      const cy = btn.rect.y + btn.rect.h * 0.5;
      ctx.translate(cx, cy);
      ctx.scale(scale.sx, scale.sy);
      ctx.translate(-cx, -cy);

      // Button bevel shadow
      drawRoundRect(ctx, btn.rect.x, btn.rect.y + 4, btn.rect.w, btn.rect.h, 14);
      ctx.fillStyle = '#0e241d';
      ctx.fill();

      // Main card face
      drawRoundRect(ctx, btn.rect.x, btn.rect.y, btn.rect.w, btn.rect.h, 14);
      ctx.fillStyle = isSlapActive
        ? '#ffe875'
        : isRoachAlert
          ? '#ffd4cf'
          : btn.id === 'trash'
            ? '#495259'
            : '#fff9ec';
      ctx.fill();
      ctx.strokeStyle = isSlapActive
        ? '#e03e2d'
        : isRoachAlert
          ? `rgba(229, 57, 53, ${0.55 + pulse * 0.45})`
          : '#2c241e';
      ctx.lineWidth = isSlapActive || isRoachAlert ? 3.5 : 2;
      ctx.stroke();

      // Draw crisp vector icon
      this.drawToolIcon(ctx, btn, cx, cy - 12);

      // Tool name label
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = btn.id === 'trash' ? '#f5f7f8' : '#2c241e';
      setFont(ctx, 13, '800');
      ctx.fillText(btn.shortLabel, cx, btn.rect.y + btn.rect.h - 20);

      // Mini sublabel for clarity
      ctx.fillStyle = btn.id === 'trash' ? '#cdd5db' : '#736557';
      setFont(ctx, 9, '700');
      const sub = btn.id === 'batter' && snapshot.upgrades.stone_mill
        ? '自动灌浆'
        : btn.id === 'sauce' && snapshot.upgrades.head_soy
          ? '头抽+3'
          : btn.id === 'slipper'
            ? isSlapActive ? '点蟑螂拍!' : '拍双马尾'
            : btn.label;
      ctx.fillText(sub.slice(0, 6), cx, btn.rect.y + btn.rect.h - 8);

      ctx.restore();
    }
  }

  private drawToolIcon(ctx: CanvasRenderingContext2D, btn: ToolButtonLayout, cx: number, cy: number): void {
    const id: ToolId = btn.id;
    ctx.save();
    ctx.translate(cx, cy);

    if (id === 'batter') {
      // Wooden bucket with white rice batter
      ctx.fillStyle = '#c48f5a';
      drawRoundRect(ctx, -20, -10, 40, 28, 6);
      ctx.fill();
      ctx.strokeStyle = '#5e3d1e';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, -10, 20, 7, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#fffdf8';
      ctx.fill();
      ctx.stroke();
    } else if (id === 'egg') {
      ctx.beginPath();
      ctx.ellipse(-6, 4, 12, 15, -0.2, 0, Math.PI * 2);
      ctx.fillStyle = '#f2d3a8';
      ctx.fill();
      ctx.strokeStyle = '#73502b';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(10, 2, 11, 14, 0.25, 0, Math.PI * 2);
      ctx.fillStyle = '#ffeec9';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(8, 1, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#f7a928';
      ctx.fill();
    } else if (id === 'meat') {
      // Steel bowl of minced pork
      ctx.beginPath();
      ctx.arc(0, 4, 20, 0, Math.PI);
      ctx.fillStyle = '#9aa3aa';
      ctx.fill();
      ctx.strokeStyle = '#3f474d';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 2, 19, 10, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#b8533b';
      ctx.fill();
      ctx.fillStyle = '#d9816b';
      for (let i = -2; i <= 2; i += 1) {
        ctx.beginPath();
        ctx.arc(i * 6, (i % 2) * 3, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (id === 'lettuce') {
      ctx.fillStyle = '#3b944f';
      for (let i = -1; i <= 1; i += 1) {
        ctx.beginPath();
        ctx.ellipse(i * 10, 2 - Math.abs(i) * 2, 13, 15, i * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#78cc6b';
      ctx.beginPath();
      ctx.ellipse(0, 5, 11, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'scallion') {
      ctx.beginPath();
      ctx.arc(0, 4, 19, 0, Math.PI);
      ctx.fillStyle = '#e8ecf0';
      ctx.fill();
      ctx.strokeStyle = '#4e5961';
      ctx.lineWidth = 2;
      ctx.stroke();
      for (let i = 0; i < 9; i += 1) {
        const ax = -11 + (i % 3) * 11 + ((i > 4 ? 1 : -1) * 2);
        const ay = -2 + Math.floor(i / 3) * 6;
        ctx.beginPath();
        ctx.arc(ax, ay, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = i % 2 === 0 ? '#2e8540' : '#58b863';
        ctx.fill();
      }
    } else if (id === 'sauce') {
      // Classic Cantonese sweet soy teapot
      drawRoundRect(ctx, -14, -6, 28, 26, 10);
      ctx.fillStyle = '#733012';
      ctx.fill();
      ctx.strokeStyle = '#3b1505';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Spout
      ctx.strokeStyle = '#733012';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(10, 4);
      ctx.lineTo(22, -8);
      ctx.stroke();
      // Label diamond
      ctx.fillStyle = '#f2bf49';
      drawRoundRect(ctx, -9, 1, 18, 12, 3);
      ctx.fill();
      ctx.fillStyle = '#6e2307';
      setFont(ctx, 8, '900');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('豉油', 0, 7);
    } else if (id === 'slipper') {
      this.drawFlipFlop(ctx, 0, 0, 0.9, -0.35);
    } else if (id === 'trash') {
      drawRoundRect(ctx, -14, -8, 28, 28, 4);
      ctx.fillStyle = '#7b8790';
      ctx.fill();
      ctx.strokeStyle = '#2d353b';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#5c6670';
      drawRoundRect(ctx, -18, -14, 36, 7, 3);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#cbd2d6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6, -1);
      ctx.lineTo(-6, 13);
      ctx.moveTo(0, -1);
      ctx.lineTo(0, 13);
      ctx.moveTo(6, -1);
      ctx.lineTo(6, 13);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawFlipFlop(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, rot: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);

    // Red-white-blue Guangdong classic flip-flop sole
    ctx.beginPath();
    ctx.ellipse(0, 0, 13, 21, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#2b5bb5';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -2, 10, 16, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#c93b2b';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Red Y-strap
    ctx.strokeStyle = '#d93829';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(-9, 6);
    ctx.moveTo(0, -11);
    ctx.lineTo(9, 6);
    ctx.stroke();

    ctx.restore();
  }

  private drawDragPreview(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { drag, snapshot, pointer } = state;

    if (drag && drag.kind === 'sauce') {
      ctx.save();
      ctx.translate(drag.pointer.x, drag.pointer.y);
      ctx.rotate(-0.45);
      drawRoundRect(ctx, -16, -10, 32, 28, 10);
      ctx.fillStyle = '#733012';
      ctx.fill();
      ctx.strokeStyle = '#f5c242';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    } else if (drag && drag.kind === 'plate') {
      const plate = snapshot.plates[drag.sourceIndex];
      if (plate.status !== 'EMPTY') {
        ctx.save();
        ctx.translate(drag.pointer.x, drag.pointer.y);
        ctx.globalAlpha = 0.92;
        ctx.beginPath();
        ctx.arc(0, 0, 38, 0, Math.PI * 2);
        ctx.fillStyle = '#fcfcfa';
        ctx.fill();
        ctx.strokeStyle = '#255299';
        ctx.lineWidth = 3.5;
        ctx.stroke();
        this.drawPlatedRollGraphic(ctx, 0, 0, plate);
        ctx.restore();
      }
    }

    if (snapshot.slapMode && pointer) {
      this.drawFlipFlop(ctx, pointer.x + 8, pointer.y - 4, 1.05, -0.45);
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, juice: JuiceManager): void {
    for (let i = 0; i < juice.particles.length; i += 1) {
      const p = juice.particles[i];
      const frac = Math.max(0, Math.min(1, p.life / p.maxLife));
      const r = p.size + (p.maxSize - p.size) * frac;
      ctx.save();
      ctx.globalAlpha = p.alpha * (1 - frac);
      if (p.kind === 'ripple') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3 * (1 - frac);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, r), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawFlyingCoins(ctx: CanvasRenderingContext2D, juice: JuiceManager): void {
    for (let i = 0; i < juice.coins.length; i += 1) {
      const c = juice.coins[i];
      if (c.t < 0) continue;
      const t = Math.min(1, c.t);
      const omt = 1 - t;
      const x = omt * omt * c.startX + 2 * omt * t * c.controlX + t * t * c.targetX;
      const y = omt * omt * c.startY + 2 * omt * t * c.controlY + t * t * c.targetY;

      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#f7c948';
      ctx.fill();
      ctx.strokeStyle = '#9f6a0c';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  private drawPopups(ctx: CanvasRenderingContext2D, juice: JuiceManager): void {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < juice.popups.length; i += 1) {
      const pop = juice.popups[i];
      const frac = pop.life / pop.maxLife;
      const popScale = frac < 0.14 ? 0.65 + (frac / 0.14) * 0.5 : frac < 0.25 ? 1.15 - ((frac - 0.14) / 0.11) * 0.15 : 1.0;
      const alpha = frac > 0.65 ? Math.max(0, (1 - frac) / 0.35) : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(pop.x, pop.y);
      ctx.scale(popScale, popScale);
      setFont(ctx, pop.fontSize, '900');
      ctx.strokeStyle = pop.strokeColor;
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeText(pop.text, 0, 0);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, 0, 0);
      ctx.restore();
    }
  }

  private drawStatusHint(ctx: CanvasRenderingContext2D, hint: string, debugOpen: boolean): void {
    const w = Math.min(340, Math.max(160, hint.length * 14 + 34));
    const x = (STAGE_WIDTH - w) * 0.5;
    const y = debugOpen ? 448 : 532;
    drawRoundRect(ctx, x, y, w, 24, 12);
    ctx.fillStyle = 'rgba(44, 36, 30, 0.9)';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe596';
    setFont(ctx, 12, '800');
    ctx.fillText(hint, STAGE_WIDTH * 0.5, y + 12);
  }

  private drawTitleOverlay(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { layout, snapshot } = state;

    ctx.fillStyle = 'rgba(22, 34, 28, 0.72)';
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    const card = layout.titleCard;
    drawRoundRect(ctx, card.x, card.y, card.w, card.h, 20);
    ctx.fillStyle = '#fff9ec';
    ctx.fill();
    ctx.strokeStyle = '#1e6b52';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Red vintage stamp badge
    drawRoundRect(ctx, card.x + card.w * 0.5 - 66, card.y + 24, 132, 26, 13);
    ctx.fillStyle = '#c93b2b';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fffaf0';
    setFont(ctx, 13, '800');
    ctx.fillText('广州西关老字号', card.x + card.w * 0.5, card.y + 37);

    // Game title
    ctx.fillStyle = '#1e6b52';
    setFont(ctx, 42, '900');
    ctx.fillText('骑楼拉肠档', card.x + card.w * 0.5, card.y + 92);

    ctx.fillStyle = '#6b5642';
    setFont(ctx, 14, '700');
    ctx.fillText('热辣辣蒸一屉 · 记住睇实「走青」!', card.x + card.w * 0.5, card.y + 132);

    // Short rules box
    const rx = card.x + 22;
    const ry = card.y + 158;
    const rw = card.w - 44;
    const rh = 196;
    drawRoundRect(ctx, rx, ry, rw, rh, 14);
    ctx.fillStyle = '#f5ead2';
    ctx.fill();
    ctx.strokeStyle = '#d4bc8c';
    ctx.lineWidth = 2;
    ctx.stroke();

    const rules = [
      '1. 点【米浆】灌浆 → 加蛋/肉/菜/葱',
      '2. 推入抽屉开蒸，绿色【刚刚好】拉出',
      '3. 在抽屉上 向右刮 → 卷成滑嫩肠粉',
      '4. 淋【甜豉油】后递给客人（红字走青莫放葱）',
      '5. 双马尾用【人字拖】拍，走数大叔直接点捉!',
    ];
    ctx.textAlign = 'left';
    ctx.fillStyle = '#3b2e22';
    setFont(ctx, 13, '700');
    for (let i = 0; i < rules.length; i += 1) {
      ctx.fillText(rules[i], rx + 16, ry + 32 + i * 33);
    }

    // Current save summary if returning player
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8a621c';
    setFont(ctx, 13, '800');
    ctx.fillText(`当前：第 ${snapshot.day} 天  ·  金币 ${snapshot.coins}`, card.x + card.w * 0.5, card.y + 372);

    // Start CTA button
    const btn = layout.titleStartBtn;
    drawRoundRect(ctx, btn.x, btn.y + 5, btn.w, btn.h, 16);
    ctx.fillStyle = '#124232';
    ctx.fill();
    drawRoundRect(ctx, btn.x, btn.y, btn.w, btn.h, 16);
    ctx.fillStyle = '#1e6b52';
    ctx.fill();
    ctx.strokeStyle = '#f5d07a';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#fffaf0';
    setFont(ctx, 24, '900');
    ctx.fillText('开始营业', btn.x + btn.w * 0.5, btn.y + btn.h * 0.5 + 1);
  }

  private drawSettlementOverlay(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { layout, snapshot } = state;
    const sum: SettlementSummary | null = snapshot.settlement;
    if (!sum) return;

    ctx.fillStyle = 'rgba(20, 30, 24, 0.8)';
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    const card = layout.settlementCard;
    drawRoundRect(ctx, card.x, card.y, card.w, card.h, 20);
    ctx.fillStyle = '#fff9ec';
    ctx.fill();
    ctx.strokeStyle = '#1e6b52';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Header
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1e6b52';
    setFont(ctx, 24, '900');
    ctx.fillText(`第 ${sum.day} 天收档结算`, card.x + card.w * 0.5, card.y + 34);

    // Summary stats box
    const sr = layout.settlementSummaryRect;
    drawRoundRect(ctx, sr.x, sr.y, sr.w, sr.h, 14);
    ctx.fillStyle = '#f5ead2';
    ctx.fill();
    ctx.strokeStyle = '#d4bc8c';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Rating stamp
    drawRoundRect(ctx, sr.x + sr.w - 68, sr.y + 12, 54, 54, 12);
    ctx.fillStyle = sum.rating === 'S' ? '#d98a1c' : sum.rating === 'A' ? '#1e6b52' : '#8a5a3c';
    ctx.fill();
    ctx.fillStyle = '#fffaf0';
    setFont(ctx, 30, '900');
    ctx.fillText(sum.rating, sr.x + sr.w - 41, sr.y + 40);

    const rows = [
      `营业收入：+${sum.revenue}  小费：+${sum.tips}`,
      `损耗成本：-${sum.wasteCost}  净赚：${sum.netIncome >= 0 ? '+' : ''}${sum.netIncome}`,
      `完美率：${Math.round(sum.perfectRate * 100)}% (${sum.perfectCount}/${sum.servedCount})`,
      `拍蟑螂：${sum.cockroachesSlapped}  捉走数：${sum.runnersCaught}  逃走：${sum.runnersEscaped}`,
      `当前持有金币：${snapshot.coins}（目标 ${sum.targetCoins}${sum.targetMet ? ' 已达标' : ''}）`,
    ];
    ctx.textAlign = 'left';
    ctx.fillStyle = '#3b2e22';
    setFont(ctx, 13, '700');
    for (let i = 0; i < rows.length; i += 1) {
      ctx.fillText(rows[i], sr.x + 14, sr.y + 24 + i * 26);
    }

    // Upgrade section label
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6e4e18';
    setFont(ctx, 13, '800');
    ctx.fillText('— 升级档口神器 —', card.x + card.w * 0.5, sr.y + sr.h + 13);

    // 4 upgrade cards
    for (let i = 0; i < layout.settlementUpgrades.length; i += 1) {
      const ul = layout.settlementUpgrades[i];
      const def = GAME_CONFIG.upgrades.find((u) => u.id === ul.id) || GAME_CONFIG.upgrades[0];
      const owned = snapshot.upgrades[ul.id];
      const canAfford = !owned && snapshot.coins >= def.cost;

      drawRoundRect(ctx, ul.cardRect.x, ul.cardRect.y, ul.cardRect.w, ul.cardRect.h, 12);
      ctx.fillStyle = owned ? '#e3f2e8' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = owned ? '#2b8a57' : canAfford ? '#e5a93c' : '#cfc5b4';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#1f4d3d';
      setFont(ctx, 15, '800');
      ctx.fillText(def.name, ul.cardRect.x + 12, ul.cardRect.y + 23);

      ctx.fillStyle = '#695b4e';
      setFont(ctx, 12, '600');
      ctx.fillText(def.shortDesc, ul.cardRect.x + 12, ul.cardRect.y + 45);

      // Buy button
      const br = ul.buyBtnRect;
      drawRoundRect(ctx, br.x, br.y, br.w, br.h, 10);
      ctx.fillStyle = owned ? '#2b8a57' : canAfford ? '#d98a1c' : '#b8b0a4';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fffaf0';
      setFont(ctx, 13, '800');
      ctx.fillText(owned ? '已拥有' : `${def.cost}金`, br.x + br.w * 0.5, br.y + br.h * 0.5 + 1);
    }

    // Next day button
    const nb = layout.settlementNextBtn;
    drawRoundRect(ctx, nb.x, nb.y + 4, nb.w, nb.h, 14);
    ctx.fillStyle = '#124232';
    ctx.fill();
    drawRoundRect(ctx, nb.x, nb.y, nb.w, nb.h, 14);
    ctx.fillStyle = '#1e6b52';
    ctx.fill();
    ctx.strokeStyle = '#f5d07a';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#fffaf0';
    setFont(ctx, 19, '900');
    ctx.fillText(`开始第 ${sum.day + 1} 天`, nb.x + nb.w * 0.5, nb.y + nb.h * 0.5 + 1);
  }

  private drawDebugPanel(ctx: CanvasRenderingContext2D, layout: GameLayout): void {
    const dp = layout.debugPanel;
    drawRoundRect(ctx, dp.x, dp.y, dp.w, dp.h, 12);
    ctx.fillStyle = 'rgba(22, 24, 28, 0.92)';
    ctx.fill();
    ctx.strokeStyle = '#f2bd36';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    setFont(ctx, 12, '800');
    for (let i = 0; i < layout.debugButtons.length; i += 1) {
      const b = layout.debugButtons[i];
      drawRoundRect(ctx, b.rect.x, b.rect.y, b.rect.w, b.rect.h, 8);
      ctx.fillStyle = b.id === 'close' ? '#6b332f' : '#2e5746';
      ctx.fill();
      ctx.fillStyle = '#fffaf0';
      ctx.fillText(b.label, b.rect.x + b.rect.w * 0.5, b.rect.y + b.rect.h * 0.5 + 1);
    }
  }

  private drawToast(
    ctx: CanvasRenderingContext2D,
    text: string,
    alpha: number,
    phase: EngineSnapshot['phase'],
    debugOpen: boolean
  ): void {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    const w = Math.min(380, Math.max(180, text.length * 13 + 36));
    const x = (STAGE_WIDTH - w) * 0.5;
    const y =
      phase === 'SETTLEMENT' || phase === 'TITLE'
        ? STAGE_HEIGHT - 44
        : debugOpen
          ? 478
          : 526;
    drawRoundRect(ctx, x, y, w, 28, 14);
    ctx.fillStyle = 'rgba(28, 30, 32, 0.92)';
    ctx.fill();
    ctx.strokeStyle = '#e5a93c';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fffaf0';
    setFont(ctx, 12, '700');
    ctx.fillText(text, STAGE_WIDTH * 0.5, y + 14.5);
    ctx.restore();
  }

  private drawPausedOverlay(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fffaf0';
    setFont(ctx, 26, '900');
    ctx.fillText('暂停中', STAGE_WIDTH * 0.5, STAGE_HEIGHT * 0.5);
  }
}
