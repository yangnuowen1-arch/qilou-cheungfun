import { GAME_CONFIG } from '../config/gameConfig';
import type {
  CockroachEvent,
  CustomerEntity,
  DrawerState,
  EngineSnapshot,
  PlateState,
  SettlementSummary,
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
import { drawSpriteFit, type SpriteAtlas, type SpriteKey } from './spriteAtlas';

export interface SlapFxState {
  x: number;
  y: number;
  timer: number;
  maxTimer: number;
}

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
  sprites: SpriteAtlas;
  muted: boolean;
  debugOpen: boolean;
  drag: ActiveDragState | null;
  pointer: Point | null;
  toastText: string;
  toastAlpha: number;
  timeNow: number;
  drawerPullAnim: [number, number];
  chefProud: boolean;
  slapFx: SlapFxState | null;
}

const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
const INK = '#231b15';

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
    x: Math.max(68, Math.min(STAGE_WIDTH - base.w - 8, base.x + shift)),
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

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

function drawHeart(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, fill: string): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.48);
  ctx.bezierCurveTo(-size * 0.95, -size * 0.08, -size * 0.72, -size * 0.92, 0, -size * 0.34);
  ctx.bezierCurveTo(size * 0.72, -size * 0.92, size * 0.95, -size * 0.08, 0, size * 0.48);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Glossy heart highlight
  ctx.fillStyle = 'rgba(255,255,255,0.58)';
  ctx.beginPath();
  ctx.ellipse(-size * 0.28, -size * 0.28, size * 0.16, size * 0.09, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCoinIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 1, cx, cy, r);
  g.addColorStop(0, '#fff08a');
  g.addColorStop(0.55, '#f5bd32');
  g.addColorStop(1, '#c47c08');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.68, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(130, 74, 0, 0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#8a4c00';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  setFont(ctx, Math.max(8, Math.round(r * 1.05)), '900');
  ctx.fillText('¥', cx, cy + 0.5);
}

function drawOutlinedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fill: string,
  stroke = INK,
  lineWidth = 3.5
): void {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

export class GameRenderer {
  render(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { transform, layout, juice, snapshot } = state;

    ctx.save();
    ctx.setTransform(transform.dpr, 0, 0, transform.dpr, 0, 0);

    // Letterbox backdrop matching warm vintage espresso wood
    ctx.fillStyle = '#201812';
    ctx.fillRect(0, 0, transform.cssWidth, transform.cssHeight);

    // Enter logical 450x800 stage
    ctx.translate(transform.offsetX, transform.offsetY);
    ctx.scale(transform.scale, transform.scale);

    ctx.beginPath();
    ctx.rect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.clip();

    // Visual-only trauma screen shake
    const shake = juice.getShakeOffset();
    ctx.save();
    ctx.translate(STAGE_WIDTH * 0.5 + shake.x, STAGE_HEIGHT * 0.5 + shake.y);
    if (Math.abs(shake.rot) > 0.0001) {
      ctx.rotate(shake.rot);
    }
    ctx.translate(-STAGE_WIDTH * 0.5, -STAGE_HEIGHT * 0.5);

    this.drawBackdrop(ctx, layout);
    this.drawLeftPillarAndBoss(ctx, state);
    this.drawCustomers(ctx, state);
    this.drawCounterBar(ctx, layout.counterRect);
    this.drawCustomerBarks(ctx, state);
    this.drawHud(ctx, state);
    this.drawMiddleBench(ctx, state);
    this.drawCockroach(ctx, state);
    this.drawSlapFx(ctx, state);
    this.drawBottomTray(ctx, state);
    this.drawParticles(ctx, juice);
    this.drawDragPreview(ctx, state);
    this.drawFlyingCoins(ctx, juice);
    this.drawPopups(ctx, juice);

    // Deduplicate cockroach spawn text: popup already shows 「哇！双马尾来啦！」
    const hideDuplicateRoachHint =
      snapshot.cockroach.active && snapshot.statusHint.indexOf('双马尾') >= 0;
    if (
      (snapshot.phase === 'PLAYING' || snapshot.phase === 'DAY_DRAINING') &&
      snapshot.statusHint &&
      !hideDuplicateRoachHint
    ) {
      this.drawStatusHint(ctx, snapshot.statusHint, state.debugOpen);
    }

    ctx.restore(); // end shake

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
    // 1. Shawarma-style diagonal diamond-tile warm taupe stall wall
    const wallH = layout.counterRect.y;
    const wallGrad = ctx.createLinearGradient(0, 0, 0, wallH);
    wallGrad.addColorStop(0, '#6e5f51');
    wallGrad.addColorStop(0.5, '#857566');
    wallGrad.addColorStop(1, '#706052');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, STAGE_WIDTH, wallH);

    // Diagonal diamond tile grout lines
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, STAGE_WIDTH, wallH);
    ctx.clip();
    ctx.strokeStyle = 'rgba(68, 56, 46, 0.45)';
    ctx.lineWidth = 2;
    const step = 34;
    for (let x = -wallH; x < STAGE_WIDTH + wallH; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + wallH, wallH);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x + wallH, 0);
      ctx.lineTo(x, wallH);
      ctx.stroke();
    }
    // Subtle top warm highlight diagonal facet accents
    ctx.strokeStyle = 'rgba(255, 240, 210, 0.07)';
    ctx.lineWidth = 1;
    for (let x = -wallH; x < STAGE_WIDTH + wallH; x += step) {
      ctx.beginPath();
      ctx.moveTo(x + 2, 0);
      ctx.lineTo(x + wallH + 2, wallH);
      ctx.stroke();
    }
    ctx.restore();

    // Warm overhead stall spotlight vignette
    const spot = ctx.createRadialGradient(STAGE_WIDTH * 0.56, 70, 20, STAGE_WIDTH * 0.5, 110, 290);
    spot.addColorStop(0, 'rgba(255, 232, 185, 0.16)');
    spot.addColorStop(1, 'rgba(20, 14, 10, 0.28)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, STAGE_WIDTH, wallH);

    // Slim Qilou jade-and-gold top cornice strip
    const trimH = Math.max(8, layout.awningRect.h * 0.45);
    ctx.fillStyle = '#1b5a44';
    ctx.fillRect(0, 0, STAGE_WIDTH, trimH);
    ctx.fillStyle = '#d4a64a';
    ctx.fillRect(0, trimH, STAGE_WIDTH, 2.5);

    // 2. Seamless 2.5D brushed stainless steel kitchen counter (y: 280..758)
    const benchGrad = ctx.createLinearGradient(0, 280, 0, 758);
    benchGrad.addColorStop(0, '#cfd6dc');
    benchGrad.addColorStop(0.28, '#dce2e7');
    benchGrad.addColorStop(0.62, '#c5cdd4');
    benchGrad.addColorStop(1, '#adb7c0');
    ctx.fillStyle = benchGrad;
    ctx.fillRect(0, 280, STAGE_WIDTH, 478);

    // Subtle brushed metal horizontal hairline grain
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1;
    for (let y = 290; y < 754; y += 9) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(STAGE_WIDTH, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(70, 82, 92, 0.12)';
    for (let y = 294; y < 754; y += 13) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(STAGE_WIDTH, y);
      ctx.stroke();
    }

    // Subtle vertical welded seam dividing steamer & plating area
    ctx.strokeStyle = 'rgba(75, 86, 96, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 558);
    ctx.lineTo(STAGE_WIDTH, 558);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.moveTo(0, 559.5);
    ctx.lineTo(STAGE_WIDTH, 559.5);
    ctx.stroke();

    // Soft cast shadow under the wooden counter overhang
    const lipShadow = ctx.createLinearGradient(0, 282, 0, 298);
    lipShadow.addColorStop(0, 'rgba(30, 20, 12, 0.32)');
    lipShadow.addColorStop(1, 'rgba(30, 20, 12, 0)');
    ctx.fillStyle = lipShadow;
    ctx.fillRect(0, 282, STAGE_WIDTH, 16);

    // 3. Chunky rounded metallic bullnose front lip (y: 758..778)
    const noseGrad = ctx.createLinearGradient(0, 758, 0, 778);
    noseGrad.addColorStop(0, '#eef3f6');
    noseGrad.addColorStop(0.28, '#c7d0d7');
    noseGrad.addColorStop(0.75, '#7c8791');
    noseGrad.addColorStop(1, '#4a535b');
    ctx.fillStyle = noseGrad;
    ctx.fillRect(0, 758, STAGE_WIDTH, 20);
    ctx.fillStyle = INK;
    ctx.fillRect(0, 757, STAGE_WIDTH, 2);
    ctx.fillRect(0, 777, STAGE_WIDTH, 2);

    // 4. Warm perspective wooden floorboards peeking below counter (y: 779..800)
    const floorGrad = ctx.createLinearGradient(0, 779, 0, STAGE_HEIGHT);
    floorGrad.addColorStop(0, '#6e492c');
    floorGrad.addColorStop(1, '#9c6e44');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, 779, STAGE_WIDTH, STAGE_HEIGHT - 779);

    ctx.strokeStyle = 'rgba(42, 24, 12, 0.5)';
    ctx.lineWidth = 2;
    for (let i = -1; i <= 7; i += 1) {
      const topX = i * 68;
      const botX = (topX - STAGE_WIDTH * 0.5) * 1.24 + STAGE_WIDTH * 0.5;
      ctx.beginPath();
      ctx.moveTo(topX, 779);
      ctx.lineTo(botX, STAGE_HEIGHT);
      ctx.stroke();
    }
  }

  private pickChefSpriteKey(snapshot: EngineSnapshot, chefProud: boolean): SpriteKey {
    if (snapshot.cockroach.active) return 'chef_sweat';
    for (let i = 0; i < 3; i += 1) {
      const c = snapshot.customers[i];
      if (c && c.state !== 'FLEEING' && c.maxPatience > 0 && c.patience / c.maxPatience < 0.25) {
        return 'chef_sweat';
      }
    }
    if (chefProud) return 'chef_proud';
    if (
      snapshot.drawers[0].status === 'STEAMING' ||
      snapshot.drawers[1].status === 'STEAMING' ||
      snapshot.drawers[0].status === 'READY_TO_SCRAPE' ||
      snapshot.drawers[1].status === 'READY_TO_SCRAPE'
    ) {
      return 'chef_cook';
    }
    return 'chef_idle';
  }

  private pickCustomerSpriteKey(customer: CustomerEntity): SpriteKey {
    if (customer.state === 'FLEEING' || customer.isRunner) return 'cust_runner';
    if (customer.archetype === 'office') {
      return customer.id % 2 === 0 ? 'cust_office' : 'cust_grandpa';
    }
    if (customer.archetype === 'auntie') {
      return customer.id % 2 === 0 ? 'cust_auntie' : 'cust_landlady';
    }
    return customer.id % 2 === 0 ? 'cust_student' : 'cust_girl';
  }

  private pickPlateSpriteKey(plate: PlateState): SpriteKey {
    if (plate.status === 'EMPTY') return 'plate_empty';
    if (!plate.hasSauce) return 'plate_plain';
    const hasEgg = plate.toppings.indexOf('egg') >= 0;
    const hasMeat = plate.toppings.indexOf('meat') >= 0;
    const hasLettuce = plate.toppings.indexOf('lettuce') >= 0;
    const hasScallion = plate.toppings.indexOf('scallion') >= 0;
    if (!hasScallion) return 'plate_sauced_nosc';
    if (hasEgg && hasMeat) return 'plate_egg_meat';
    if (hasMeat && hasLettuce) return 'plate_meat_lettuce';
    return 'plate_sauced_scallion';
  }

  private drawLeftPillarAndBoss(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const pillarBottom = state.layout.counterRect.y + 4;
    const bob = Math.sin(state.timeNow * 2.6) * 2.2;
    const chefImg = state.sprites.get(this.pickChefSpriteKey(state.snapshot, state.chefProud));

    if (!chefImg) {
      // Vector fallback boss mascot behind pillar edge
      const bx = 30;
      const by = 186 + bob;
      ctx.save();
      drawRoundRect(ctx, bx - 12, by + 22, 34, 46, 12);
      ctx.fillStyle = '#fff9ec';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.fillStyle = '#c93b2b';
      ctx.beginPath();
      ctx.moveTo(bx - 6, by + 24);
      ctx.lineTo(bx + 12, by + 24);
      ctx.lineTo(bx + 20, by + 64);
      ctx.lineTo(bx - 10, by + 64);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f5c242';
      ctx.beginPath();
      ctx.arc(bx + 10, by + 38, 2.5, 0, Math.PI * 2);
      ctx.arc(bx + 10, by + 50, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx + 6, by + 6, 16, 0, Math.PI * 2);
      ctx.fillStyle = '#f5c79e';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fffaf0';
      ctx.beginPath();
      ctx.arc(bx + 6, by + 1, 16, Math.PI * 1.05, Math.PI * 1.95);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(bx + 12, by + 6, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#33241a';
      ctx.beginPath();
      ctx.ellipse(bx + 14, by + 12, 7, 3, 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6e2d1e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(bx + 11, by + 14, 4, 0.2, Math.PI * 0.85);
      ctx.stroke();
      ctx.restore();
    }

    // Curved stone-brick arcade pillar down the left wall (x: 0..32)
    const pGrad = ctx.createLinearGradient(0, 0, 34, 0);
    pGrad.addColorStop(0, '#6e4028');
    pGrad.addColorStop(0.55, '#a66845');
    pGrad.addColorStop(1, '#7d4a2d');
    ctx.fillStyle = pGrad;
    ctx.fillRect(0, 0, 30, pillarBottom);

    // Brick courses
    ctx.strokeStyle = 'rgba(42, 22, 12, 0.55)';
    ctx.lineWidth = 1.5;
    for (let y = 14; y < pillarBottom; y += 22) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(30, y);
      ctx.stroke();
      const offset = (Math.floor(y / 22) % 2) * 14;
      ctx.beginPath();
      ctx.moveTo(8 + offset, y);
      ctx.lineTo(8 + offset, Math.min(pillarBottom, y + 22));
      ctx.stroke();
    }

    // Thick comic right border on brick pillar
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(30, 0);
    ctx.lineTo(30, pillarBottom);
    ctx.stroke();

    // Reactive hand-drawn boss mascot peeking cleanly above Slot 1's heart tube
    if (chefImg) {
      const chefBottomY = Math.min(162, state.layout.customers[0].patienceRect.y - 6);
      ctx.save();
      drawSpriteFit(ctx, chefImg, 29, chefBottomY + bob, 54, 68, 1);
      ctx.restore();
    }
  }

  private drawHud(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { layout, snapshot, muted, timeNow } = state;

    // 1. Top-Left Hanging Tear-Off DAY Calendar (3-tap debug hotspot)
    const cal = layout.dayHotspot;
    const calImg = state.sprites.get('hud_calendar');
    ctx.save();
    ctx.translate(cal.x + cal.w * 0.5, cal.y + 4);
    ctx.rotate(-0.085); // ~ -5 deg playful tilt

    if (calImg) {
      drawSpriteFit(ctx, calImg, 0, 26, 62, 62, 0.5);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#261d17';
      setFont(ctx, 25, '900');
      ctx.fillText(`${snapshot.day}`, 0, 34);
    } else {
      // Hanging wire & nail fallback
      ctx.strokeStyle = '#332b24';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-14, 2);
      ctx.lineTo(0, -10);
      ctx.lineTo(14, 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -10, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#d4a64a';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      drawRoundRect(ctx, -26, 4, 52, 50, 7);
      ctx.fillStyle = 'rgba(20, 12, 8, 0.35)';
      ctx.fill();
      drawRoundRect(ctx, -26, 1, 52, 49, 7);
      ctx.fillStyle = '#fffdf7';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      drawRoundRect(ctx, -26, 1, 52, 16, 6);
      ctx.fillStyle = '#d93829';
      ctx.fill();
      ctx.fillRect(-25, 11, 50, 6);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fffaf0';
      setFont(ctx, 10, '900');
      ctx.fillText('DAY', 0, 9.5);
      ctx.fillStyle = '#261d17';
      setFont(ctx, 24, '900');
      ctx.fillText(`${snapshot.day}`, 0, 33);
    }
    ctx.restore();

    // 2. Tilted Wooden Retro LED Timer Clock (1:30)
    const tm = layout.timerRect;
    const isDraining = snapshot.phase === 'DAY_DRAINING';
    const lowTime = snapshot.timeLeft <= 15 && snapshot.phase === 'PLAYING';
    const pulse = lowTime ? 0.5 + 0.5 * Math.sin(timeNow * 14) : 0;

    ctx.save();
    ctx.translate(tm.x + tm.w * 0.5, tm.y + 4);
    ctx.rotate(-0.07); // ~ -4 deg tilt

    // Hanging wire
    ctx.strokeStyle = '#332b24';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-18, 2);
    ctx.lineTo(0, -10);
    ctx.lineTo(18, 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -10, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#c89b63';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Wooden clock frame shadow
    drawRoundRect(ctx, -37, 3, 74, 42, 9);
    ctx.fillStyle = 'rgba(20, 12, 8, 0.36)';
    ctx.fill();

    // Chunky beveled wooden frame
    drawRoundRect(ctx, -37, 0, 74, 40, 9);
    const wGrad = ctx.createLinearGradient(0, 0, 0, 40);
    wGrad.addColorStop(0, '#c68c4c');
    wGrad.addColorStop(1, '#784a20');
    ctx.fillStyle = wGrad;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Recessed dark LED screen
    drawRoundRect(ctx, -30, 6, 60, 28, 5);
    ctx.fillStyle = isDraining ? '#521512' : '#1b1d1c';
    ctx.fill();
    ctx.strokeStyle = '#3b2512';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const timerText = isDraining ? '收尾中' : formatClock(snapshot.timeLeft);
    setFont(ctx, isDraining ? 13 : 19, '900');
    ctx.fillStyle = isDraining
      ? '#ff8575'
      : lowTime
        ? pulse > 0.5 ? '#ff5c42' : '#ffab40'
        : '#6df59b';
    ctx.fillText(timerText, 0, 20.5);
    ctx.restore();

    // 3. Top-Right Translucent Pill Counters (Revenue/Target + Coins)
    const targetMet = snapshot.dayRevenue >= snapshot.dayTarget;
    const rr = layout.revenueRect;
    drawRoundRect(ctx, rr.x, rr.y, rr.w, rr.h, 14);
    ctx.fillStyle = 'rgba(35, 28, 22, 0.56)';
    ctx.fill();
    ctx.strokeStyle = targetMet ? '#72ed98' : '#fff8e8';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Mini steamed roll icon
    const rx = rr.x + 17;
    const ry = rr.y + rr.h * 0.5;
    drawRoundRect(ctx, rx - 9, ry - 5, 18, 10, 5);
    ctx.fillStyle = '#fff9eb';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#9c430e';
    ctx.fillRect(rx - 5, ry - 2, 10, 3);

    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    setFont(ctx, 14, '900');
    drawOutlinedText(
      ctx,
      `${snapshot.dayRevenue}/${snapshot.dayTarget}`,
      rr.x + rr.w - 11,
      ry + 0.5,
      targetMet ? '#8affab' : '#fffdf5',
      INK,
      3
    );

    const cr = layout.coinsRect;
    drawRoundRect(ctx, cr.x, cr.y, cr.w, cr.h, 14);
    ctx.fillStyle = 'rgba(35, 28, 22, 0.56)';
    ctx.fill();
    ctx.strokeStyle = '#fff8e8';
    ctx.lineWidth = 2;
    ctx.stroke();

    drawCoinIcon(ctx, cr.x + 16, cr.y + cr.h * 0.5, 10);
    ctx.textAlign = 'right';
    setFont(ctx, 15, '900');
    drawOutlinedText(ctx, `${snapshot.coins}`, cr.x + cr.w - 11, cr.y + cr.h * 0.5 + 0.5, '#ffe87a', INK, 3);

    // 4. Circular translucent mute button
    const mr = layout.muteRect;
    const mx = mr.x + mr.w * 0.5;
    const my = mr.y + mr.h * 0.5;
    ctx.beginPath();
    ctx.arc(mx, my, 20, 0, Math.PI * 2);
    ctx.fillStyle = muted ? 'rgba(130, 42, 34, 0.72)' : 'rgba(35, 28, 22, 0.56)';
    ctx.fill();
    ctx.strokeStyle = '#fff8e8';
    ctx.lineWidth = 2.2;
    ctx.stroke();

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

  private drawCounterBar(ctx: CanvasRenderingContext2D, rect: Rect): void {
    // Thick beveled warm light-oak Shawarma counter rail
    const grad = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h);
    grad.addColorStop(0, '#f2d39b');
    grad.addColorStop(0.28, '#ddb06b');
    grad.addColorStop(0.76, '#b88240');
    grad.addColorStop(1, '#855622');
    ctx.fillStyle = grad;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

    // Subtle woodgrain lines
    ctx.strokeStyle = 'rgba(110, 68, 24, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, rect.y + 7);
    ctx.lineTo(rect.w, rect.y + 7);
    ctx.moveTo(0, rect.y + 14);
    ctx.lineTo(rect.w, rect.y + 14);
    ctx.stroke();

    // Comic ink outline top & bottom edges
    ctx.fillStyle = INK;
    ctx.fillRect(rect.x, rect.y, rect.w, 2.2);
    ctx.fillRect(rect.x, rect.y + rect.h - 2.2, rect.w, 2.2);
  }

  private drawCustomers(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { snapshot, layout, timeNow } = state;

    // Pass 1: waiting customers (behind rail & runner layer)
    for (let i = 0; i < 3; i += 1) {
      const slotLayout = layout.customers[i];
      const customer = snapshot.customers[i];
      if (!customer) continue;
      if (customer.state !== 'FLEEING') {
        this.drawWaitingCustomer(ctx, state.sprites, slotLayout, customer, timeNow, snapshot.selectedPlate !== null);
      }
    }

    // Pass 2: fleeing runner uncle on highest customer z-layer
    for (let i = 0; i < 3; i += 1) {
      const slotLayout = layout.customers[i];
      const customer = snapshot.customers[i];
      if (customer && customer.state === 'FLEEING') {
        this.drawFleeingRunner(ctx, state.sprites, slotLayout, customer, timeNow);
      }
    }
  }

  private drawWaitingCustomer(
    ctx: CanvasRenderingContext2D,
    sprites: SpriteAtlas,
    slotLayout: CustomerSlotLayout,
    customer: CustomerEntity,
    timeNow: number,
    highlightServeTarget: boolean
  ): void {
    const ratio = customer.maxPatience > 0 ? Math.max(0, Math.min(1, customer.patience / customer.maxPatience)) : 0;
    const isUrgent = ratio < 0.25;
    const jitterX = isUrgent ? Math.sin(timeNow * 42 + customer.slot * 2) * 2.5 : 0;

    // 1. Hand-drawn Cantonese customer sprite (with comic vector fallback)
    const ar = slotLayout.avatarRect;
    const cx = ar.x + ar.w * 0.5 + jitterX;
    const bob = Math.sin(timeNow * 3.6 + customer.slot * 1.9) * 1.8;
    const custImg = sprites.get(this.pickCustomerSpriteKey(customer));

    if (custImg) {
      ctx.save();
      if (customer.mood === 'angry') {
        ctx.translate(cx, ar.y + ar.h + 4);
        ctx.rotate(Math.sin(timeNow * 24) * 0.04);
        drawSpriteFit(ctx, custImg, 0, bob, 78, ar.h + 6, 1);
      } else {
        drawSpriteFit(ctx, custImg, cx, ar.y + ar.h + 4 + bob, 78, ar.h + 6, 1);
      }
      ctx.restore();
    } else {
      const headY = ar.y + 24 + bob;
      const shirtColors: Record<CustomerEntity['archetype'], string> = {
        office: '#366294',
        auntie: '#b04868',
        student: '#3a8c67',
        runner: '#d15a28',
      };
      ctx.save();
      drawRoundRect(ctx, cx - 25, headY + 18, 50, Math.max(28, ar.y + ar.h - (headY + 16) + 4), 16);
      ctx.fillStyle = shirtColors[customer.archetype];
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, headY, 19, 20, 0, 0, Math.PI * 2);
      ctx.fillStyle = customer.mood === 'angry' ? '#de8676' : '#f7d2b2';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(cx - 6, headY - 1, 2.5, 0, Math.PI * 2);
      ctx.arc(cx + 6, headY - 1, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Vertical Heart-Tube Patience Meter (on customer's LEFT side)
    const pr = slotLayout.patienceRect;
    const tubeFillColor = ratio > 0.5 ? '#35c46a' : ratio > 0.25 ? '#f5bc2e' : '#eb3b2d';
    drawRoundRect(ctx, pr.x + jitterX, pr.y, pr.w, pr.h, 6);
    ctx.fillStyle = 'rgba(30, 24, 20, 0.66)';
    ctx.fill();
    ctx.strokeStyle = '#2d2622';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    if (ratio > 0.01) {
      const innerMaxH = pr.h - 4;
      const fillH = Math.max(4, innerMaxH * ratio);
      const fillY = pr.y + pr.h - 2 - fillH;
      drawRoundRect(ctx, pr.x + 2 + jitterX, fillY, pr.w - 4, fillH, 4);
      ctx.fillStyle = tubeFillColor;
      ctx.fill();
    }
    // Glass sheen highlight
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillRect(pr.x + 2.5 + jitterX, pr.y + 4, 2, pr.h - 10);

    // Glossy red heart anchored below tube
    const heartPulse = isUrgent ? 1 + Math.sin(timeNow * 16) * 0.14 : 1;
    drawHeart(ctx, slotLayout.heartCenter.x + jitterX, slotLayout.heartCenter.y, 9 * heartPulse, '#e6392e');

    // 3. Frosted Translucent Order Bubble (upper-RIGHT side)
    const br = slotLayout.bubbleRect;
    ctx.save();
    drawRoundRect(ctx, br.x + 2 + jitterX, br.y + 3, br.w, br.h, 14);
    ctx.fillStyle = 'rgba(20, 14, 10, 0.2)';
    ctx.fill();

    drawRoundRect(ctx, br.x + jitterX, br.y, br.w, br.h, 14);
    ctx.fillStyle = highlightServeTarget ? 'rgba(255, 248, 208, 0.9)' : 'rgba(255, 255, 255, 0.76)';
    ctx.fill();
    ctx.strokeStyle = highlightServeTarget
      ? '#e5a93c'
      : customer.order.noScallion
        ? '#d93829'
        : '#ffffff';
    ctx.lineWidth = highlightServeTarget ? 2.8 : 2;
    ctx.stroke();

    // Mini frosted tail pointing toward customer
    ctx.fillStyle = highlightServeTarget ? 'rgba(255, 248, 208, 0.9)' : 'rgba(255, 255, 255, 0.76)';
    ctx.beginPath();
    ctx.moveTo(br.x + 2 + jitterX, br.y + br.h - 18);
    ctx.lineTo(br.x - 6 + jitterX, br.y + br.h - 12);
    ctx.lineTo(br.x + 2 + jitterX, br.y + br.h - 8);
    ctx.closePath();
    ctx.fill();

    const bcx = br.x + br.w * 0.5 + jitterX;
    // Mini rolled cheung-fun icon at top of bubble
    drawRoundRect(ctx, bcx - 16, br.y + 7, 32, 12, 5);
    ctx.fillStyle = '#fffaf0';
    ctx.fill();
    ctx.strokeStyle = '#998b78';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#a64d14';
    ctx.fillRect(bcx - 11, br.y + 11, 22, 3);

    // Recipe compact label
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = INK;
    setFont(ctx, 10, '900');
    ctx.fillText(customer.order.label, bcx, br.y + 27);

    // Mini ingredient icon badges
    const main = customer.order.mainToppings;
    const badgeSize = 18;
    const badgeGap = 3;
    const totalW = main.length * badgeSize + (main.length - 1) * badgeGap;
    let bx = bcx - totalW * 0.5;
    const by = br.y + 36;
    for (let i = 0; i < main.length; i += 1) {
      const t = main[i];
      drawRoundRect(ctx, bx, by, badgeSize, badgeSize, 5);
      ctx.fillStyle = getToppingColor(t);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = t === 'egg' ? '#4a3200' : '#ffffff';
      setFont(ctx, 10, '900');
      ctx.fillText(getToppingLabel(t), bx + badgeSize * 0.5, by + badgeSize * 0.5 + 0.5);
      bx += badgeSize + badgeGap;
    }

    // Bottom Scallion indicator: Shawarma-style bold RED ❌ cross for 走青!
    const scallY = br.y + br.h - 14;
    if (customer.order.noScallion) {
      // Red 走青 mini pill
      drawRoundRect(ctx, br.x + 5 + jitterX, scallY - 9, br.w - 10, 18, 6);
      ctx.fillStyle = '#d93829';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Tiny green scallion ring crossed by bold red/white X
      const sx = br.x + 15 + jitterX;
      ctx.beginPath();
      ctx.arc(sx, scallY, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#47b85c';
      ctx.fill();
      ctx.strokeStyle = '#fffaf0';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(sx - 4, scallY - 4);
      ctx.lineTo(sx + 4, scallY + 4);
      ctx.moveTo(sx + 4, scallY - 4);
      ctx.lineTo(sx - 4, scallY + 4);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      setFont(ctx, 10, '900');
      ctx.fillText('走青', bcx + 8, scallY + 0.5);
    } else {
      ctx.fillStyle = '#1d6b38';
      setFont(ctx, 9, '800');
      ctx.fillText('+葱 +豉油', bcx, scallY);
    }
    ctx.restore();
  }

  // Always called AFTER drawCounterBar so Cantonese barks pop clearly on the oak rail
  private drawCustomerBarks(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { snapshot, layout, timeNow } = state;
    for (let i = 0; i < 3; i += 1) {
      const customer = snapshot.customers[i];
      if (!customer || customer.state === 'FLEEING' || !customer.bubbleText || customer.bubbleTimer <= 0) {
        continue;
      }
      const slotLayout = layout.customers[i];
      const ratio = customer.maxPatience > 0 ? Math.max(0, Math.min(1, customer.patience / customer.maxPatience)) : 0;
      const jitterX = ratio < 0.25 ? Math.sin(timeNow * 42 + customer.slot * 2) * 2.5 : 0;
      const cx = slotLayout.avatarRect.x + slotLayout.avatarRect.w * 0.5 + jitterX;
      const text = customer.bubbleText;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      setFont(ctx, 10, '700');
      const bw = Math.min(168, Math.max(88, Math.ceil(ctx.measureText(text).width) + 18));
      const bx = Math.max(6, Math.min(STAGE_WIDTH - bw - 6, cx - bw * 0.5));
      const by = layout.counterRect.y + 2;
      drawRoundRect(ctx, bx, by, bw, 18, 6);
      ctx.fillStyle = customer.mood === 'angry' ? '#c93b2b' : 'rgba(35, 27, 21, 0.94)';
      ctx.fill();
      ctx.strokeStyle = customer.mood === 'angry' ? '#ffd2c8' : 'rgba(245, 214, 140, 0.8)';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.fillStyle = '#fffaf0';
      ctx.fillText(text, bx + bw * 0.5, by + 9.5, bw - 10);
    }
  }

  private drawFleeingRunner(
    ctx: CanvasRenderingContext2D,
    sprites: SpriteAtlas,
    slotLayout: CustomerSlotLayout,
    customer: CustomerEntity,
    timeNow: number
  ): void {
    const visual = getCustomerVisualRect(slotLayout, customer);
    const cx = visual.x + visual.w * 0.5;
    const headY = visual.y + 22;
    const pulse = 0.5 + 0.5 * Math.sin(timeNow * 16);
    const dir = customer.slot === 2 ? 1 : customer.slot === 0 ? -1 : 1;

    ctx.beginPath();
    ctx.arc(cx, headY + 12, 34 + pulse * 6, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(235, 64, 52, ${0.2 + pulse * 0.18})`;
    ctx.fill();
    ctx.strokeStyle = '#e53935';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    const runnerImg = sprites.get('cust_runner');
    if (runnerImg) {
      ctx.save();
      ctx.translate(cx, visual.y + visual.h + 4);
      if (dir < 0) ctx.scale(-1, 1);
      drawSpriteFit(ctx, runnerImg, 0, 0, 80, visual.h + 12, 1);
      ctx.restore();
    } else {
      drawRoundRect(ctx, cx - 24, headY + 16, 48, 32, 12);
      ctx.fillStyle = '#c84b28';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, headY, 18, 0, Math.PI * 2);
      ctx.fillStyle = '#f2c49b';
      ctx.fill();
      ctx.stroke();
    }

    const bw = 166;
    const bh = 40;
    const bx = Math.max(8, Math.min(STAGE_WIDTH - bw - 8, cx - bw * 0.5));
    const by = slotLayout.bubbleRect.y + 4;
    drawRoundRect(ctx, bx, by, bw, bh, 10);
    ctx.fillStyle = '#ffe66d';
    ctx.fill();
    ctx.strokeStyle = '#c93b2b';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#9b1c1c';
    setFont(ctx, 11, '900');
    ctx.fillText('「几千万生意啊，稳阵啦！」', bx + bw * 0.5, by + 13);
    ctx.fillStyle = '#b91c1c';
    setFont(ctx, 10, '800');
    ctx.fillText('点佢捉住 · 双倍赔钱!', bx + bw * 0.5, by + 28);

    const ratio = customer.fleeDuration > 0 ? Math.max(0, customer.fleeTimer / customer.fleeDuration) : 0;
    const barW = 74;
    const barX = Math.max(8, Math.min(STAGE_WIDTH - barW - 8, cx - barW * 0.5));
    drawRoundRect(ctx, barX, headY - 28, barW, 9, 4);
    ctx.fillStyle = INK;
    ctx.fill();
    drawRoundRect(ctx, barX + 1, headY - 27, Math.max(2, (barW - 2) * ratio), 7, 3);
    ctx.fillStyle = '#ff4b3a';
    ctx.fill();
  }

  private drawMiddleBench(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { layout, snapshot, timeNow } = state;

    // 1. Left 58%: Comic-outlined brushed steel Cantonese steamer cabinet
    const ch = layout.steamerChassis;
    // Soft cast shadow on countertop
    drawRoundRect(ctx, ch.x + 3, ch.y + 5, ch.w, ch.h, 14);
    ctx.fillStyle = 'rgba(30, 26, 22, 0.24)';
    ctx.fill();

    drawRoundRect(ctx, ch.x, ch.y, ch.w, ch.h, 14);
    const steelGrad = ctx.createLinearGradient(ch.x, ch.y, ch.x + ch.w, ch.y + ch.h);
    steelGrad.addColorStop(0, '#96a0a8');
    steelGrad.addColorStop(0.35, '#b6bec4');
    steelGrad.addColorStop(0.7, '#7c868e');
    steelGrad.addColorStop(1, '#586169');
    ctx.fillStyle = steelGrad;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Glowing warm amber/orange firebox side vent slits (Shawarma rotisserie warmth!)
    const heating = snapshot.drawers[0].status === 'STEAMING' || snapshot.drawers[1].status === 'STEAMING';
    const glowAlpha = heating ? 0.72 + Math.sin(timeNow * 10) * 0.2 : 0.35;
    for (let v = 0; v < 5; v += 1) {
      const vy = ch.y + 34 + v * 38;
      drawRoundRect(ctx, ch.x + 4, vy, 7, 24, 3);
      ctx.fillStyle = `rgba(255, 130, 32, ${glowAlpha})`;
      ctx.fill();
      ctx.strokeStyle = '#3b1e0a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Specular trim + corner rivets
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(ch.x + 12, ch.y + 3, ch.w - 24, 4);
    ctx.fillStyle = '#474f57';
    const rivetPts = [
      [ch.x + 8, ch.y + 8],
      [ch.x + ch.w - 8, ch.y + 8],
      [ch.x + 8, ch.y + ch.h - 8],
      [ch.x + ch.w - 8, ch.y + ch.h - 8],
    ];
    for (let i = 0; i < rivetPts.length; i += 1) {
      ctx.beginPath();
      ctx.arc(rivetPts[i][0], rivetPts[i][1], 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < 2; i += 1) {
      const idx = i as 0 | 1;
      this.drawDrawer(ctx, state, snapshot.drawers[idx], idx);
    }

    // 2. Right 42%: Ornate porcelain plates resting DIRECTLY on the stainless steel countertop (no beige box!)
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

    // Dark recessed steamer cavity
    drawRoundRect(ctx, dLayout.slotRect.x, dLayout.slotRect.y, dLayout.slotRect.w, dLayout.slotRect.h, 10);
    ctx.fillStyle = drawer.status === 'STEAMING' ? '#2c1f16' : '#323a40';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Animated pull-out horizontal offset
    const shiftX = pullFactor * 14;
    const dr: Rect = {
      x: dLayout.baseRect.x + shiftX,
      y: dLayout.baseRect.y,
      w: dLayout.baseRect.w,
      h: dLayout.baseRect.h,
    };

    if (isActive) {
      drawRoundRect(ctx, dr.x - 3, dr.y - 3, dr.w + 6, dr.h + 6, 12);
      ctx.strokeStyle = '#ffd15c';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    drawRoundRect(ctx, dr.x, dr.y, dr.w, dr.h, 9);
    if (!drawer.isPulledOut && drawer.status === 'STEAMING') {
      const doorGrad = ctx.createLinearGradient(dr.x, dr.y, dr.x, dr.y + dr.h);
      doorGrad.addColorStop(0, '#cfd6dc');
      doorGrad.addColorStop(0.5, '#99a3ab');
      doorGrad.addColorStop(1, '#758088');
      ctx.fillStyle = doorGrad;
    } else if (drawer.status === 'BURNT_OUT') {
      ctx.fillStyle = '#3d2a24';
    } else {
      ctx.fillStyle = snapshot.upgrades.copper_tray ? '#dfbe99' : '#e6ecf0';
    }
    ctx.fill();
    ctx.strokeStyle =
      drawer.status === 'READY_TO_SCRAPE'
        ? drawer.quality === 'OVERCOOKED' ? '#e68b2e' : '#25b864'
        : drawer.status === 'BURNT_OUT'
          ? '#e03e2d'
          : INK;
    ctx.lineWidth = drawer.status === 'READY_TO_SCRAPE' || drawer.status === 'BURNT_OUT' ? 3 : 2.2;
    ctx.stroke();

    const cx = dr.x + dr.w * 0.5;
    const cy = dr.y + dr.h * 0.44;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (drawer.status === 'STEAMING') {
      const th = snapshot.steamThresholds;
      const ratio = Math.min(1, drawer.steamTime / th.overcookedEnd);
      const isPerfectZone = drawer.steamTime >= th.rawEnd && drawer.steamTime < th.perfectEnd;
      const isOverZone = drawer.steamTime >= th.perfectEnd;

      setFont(ctx, 14, '900');
      drawOutlinedText(
        ctx,
        isOverZone ? '偏老！快拉出' : isPerfectZone ? '刚刚好！拉出' : '猛火蒸制中…',
        cx,
        dr.y + 26,
        isOverZone ? '#ff7d52' : isPerfectZone ? '#6df59b' : '#ffe27a',
        INK,
        3
      );

      const gx = dr.x + 16;
      const gy = dr.y + 44;
      const gw = dr.w - 32;
      const gh = 16;
      drawRoundRect(ctx, gx, gy, gw, gh, 8);
      ctx.fillStyle = '#24292d';
      ctx.fill();

      const rawFrac = th.rawEnd / th.overcookedEnd;
      const perfFrac = th.perfectEnd / th.overcookedEnd;
      ctx.fillStyle = 'rgba(247, 208, 107, 0.34)';
      ctx.fillRect(gx + 2, gy + 2, (gw - 4) * rawFrac, gh - 4);
      ctx.fillStyle = 'rgba(46, 204, 113, 0.45)';
      ctx.fillRect(gx + 2 + (gw - 4) * rawFrac, gy + 2, (gw - 4) * (perfFrac - rawFrac), gh - 4);
      ctx.fillStyle = 'rgba(231, 76, 60, 0.45)';
      ctx.fillRect(gx + 2 + (gw - 4) * perfFrac, gy + 2, (gw - 4) * (1 - perfFrac), gh - 4);

      drawRoundRect(ctx, gx + 1, gy + 1, Math.max(6, (gw - 2) * ratio), gh - 2, 7);
      ctx.fillStyle = isOverZone ? '#e74c3c' : isPerfectZone ? '#2ecc71' : '#f5c242';
      ctx.fill();

      this.drawMiniToppingsRow(ctx, drawer.toppings, cx, dr.y + 73);
    } else if (drawer.status === 'EMPTY') {
      const trayEmpty = state.sprites.get('tray_empty');
      if (trayEmpty && drawer.isPulledOut) {
        drawSpriteFit(ctx, trayEmpty, cx, cy + 4, dr.w - 30, dr.h - 32, 0.5);
      }
      const labelText = drawer.isPulledOut ? '空抽屉 · 点米浆' : '已合上 · 点开';
      setFont(ctx, 11, '900');
      const lw = Math.ceil(ctx.measureText(labelText).width) + 18;
      const ly = dr.y + dr.h - 41;
      drawRoundRect(ctx, cx - lw * 0.5, ly, lw, 18, 7);
      ctx.fillStyle = 'rgba(38, 30, 24, 0.8)';
      ctx.fill();
      ctx.fillStyle = '#fffaf0';
      ctx.fillText(labelText, cx, ly + 9.5);
    } else if (drawer.status === 'POURING') {
      const trayPour = state.sprites.get('tray_pouring');
      if (trayPour) {
        drawSpriteFit(ctx, trayPour, cx, cy - 2, dr.w - 28, dr.h - 24, 0.5);
      } else {
        const p = drawer.pourDuration > 0 ? Math.min(1, drawer.pourTimer / drawer.pourDuration) : 1;
        drawRoundRect(ctx, dr.x + 14, dr.y + 12, (dr.w - 28) * (0.3 + p * 0.7), dr.h - 42, 16);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
        ctx.fill();
      }
      ctx.fillStyle = '#1f5e48';
      setFont(ctx, 12, '900');
      ctx.fillText('灌米浆中…', cx, dr.y + dr.h - 31);
    } else if (drawer.status === 'BATTER_READY' || drawer.status === 'UNDERCOOKED_OUT') {
      const trayBatter = state.sprites.get('tray_batter');
      if (trayBatter) {
        drawSpriteFit(ctx, trayBatter, cx, cy + 2, dr.w - 24, dr.h - 28, 0.5);
      } else {
        drawRoundRect(ctx, dr.x + 12, dr.y + 10, dr.w - 24, dr.h - 38, 12);
        ctx.fillStyle = '#fffdf7';
        ctx.fill();
        ctx.strokeStyle = 'rgba(160, 172, 180, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      this.drawToppingScatter(ctx, drawer.toppings, dr.x + 28, dr.y + 20, dr.w - 56, dr.h - 54);

      ctx.fillStyle = drawer.status === 'UNDERCOOKED_OUT' ? '#c96f1b' : '#1f5e48';
      setFont(ctx, 11, '900');
      const tip =
        drawer.status === 'UNDERCOOKED_OUT'
          ? '未熟！推回继续蒸'
          : drawer.toppings.length === 0
            ? '米浆就绪 · 加配料'
            : '点拉手推入开蒸';
      ctx.fillText(tip, cx, dr.y + dr.h - 32);
    } else if (drawer.status === 'READY_TO_SCRAPE') {
      this.drawScrapeableSheet(ctx, state.sprites, dr, drawer, timeNow);
    } else if (drawer.status === 'BURNT_OUT') {
      const trayBurnt = state.sprites.get('tray_burnt');
      if (trayBurnt) {
        drawSpriteFit(ctx, trayBurnt, cx, cy, dr.w - 18, dr.h - 24, 0.5);
      } else {
        drawRoundRect(ctx, dr.x + 12, dr.y + 10, dr.w - 24, dr.h - 38, 12);
        ctx.fillStyle = '#1f1916';
        ctx.fill();
      }
      setFont(ctx, 13, '900');
      drawOutlinedText(ctx, '糊咗！点垃圾桶', cx, dr.y + dr.h - 32, '#ff7d6b', INK, 3);
    }

    // Drawer number tag
    ctx.fillStyle = drawer.status === 'BURNT_OUT' ? '#ff9d92' : '#333b42';
    setFont(ctx, 10, '900');
    ctx.textAlign = 'left';
    ctx.fillText(`${idx + 1}号`, dr.x + 8, dr.y + 12);

    // Warm wood-grip drawer handle
    const hr = getDrawerHandleRect(dLayout, drawer.isPulledOut);
    drawRoundRect(ctx, hr.x, hr.y, hr.w, hr.h, 6);
    const hg = ctx.createLinearGradient(0, hr.y, 0, hr.y + hr.h);
    if (drawer.status === 'READY_TO_SCRAPE') {
      hg.addColorStop(0, '#32ba6c');
      hg.addColorStop(1, '#1a7a44');
    } else {
      hg.addColorStop(0, '#b57b3c');
      hg.addColorStop(1, '#6e4318');
    }
    ctx.fillStyle = hg;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fffaf0';
    setFont(ctx, 10, '900');
    ctx.fillText(drawer.isPulledOut ? '推入' : '拉出', hr.x + hr.w * 0.5, hr.y + hr.h * 0.5 + 0.5);
  }

  private drawScrapeableSheet(
    ctx: CanvasRenderingContext2D,
    sprites: SpriteAtlas,
    dr: Rect,
    drawer: DrawerState,
    timeNow: number
  ): void {
    const p = Math.max(0, Math.min(1, drawer.scrapeProgress));
    const sheetLeft = dr.x + 12;
    const sheetTop = dr.y + 10;
    const fullW = dr.w - 24;
    const sheetH = dr.h - 40;
    const compressStart = sheetLeft + p * (fullW * 0.62);
    const remainW = Math.max(24, sheetLeft + fullW - compressStart);

    drawRoundRect(ctx, compressStart, sheetTop, remainW, sheetH, 10);
    ctx.fillStyle = drawer.quality === 'OVERCOOKED' ? '#f5dca8' : '#fffdf4';
    ctx.fill();
    ctx.strokeStyle = 'rgba(140, 128, 108, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    this.drawToppingScatter(ctx, drawer.toppings, compressStart + 4, sheetTop + 6, Math.max(12, remainW - 8), sheetH - 12);

    const rollCount = Math.min(4, Math.max(1, Math.ceil(p * 4)));
    if (p > 0.03) {
      for (let r = 0; r < rollCount; r += 1) {
        const rx = compressStart - 8 - r * 7;
        if (rx < sheetLeft - 4) break;
        drawRoundRect(ctx, rx, sheetTop + 4, 12, sheetH - 8, 6);
        ctx.fillStyle = drawer.quality === 'OVERCOOKED' ? '#e7c17c' : '#f7f1de';
        ctx.fill();
        ctx.strokeStyle = 'rgba(110, 96, 76, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    // Hand-drawn metal scraper blade gliding across the tray (vector fallback)
    const bladeX = compressStart;
    const scraperImg = sprites.get('tool_scraper');
    if (scraperImg) {
      drawSpriteFit(ctx, scraperImg, bladeX + 4, sheetTop + sheetH * 0.5 - 6, 44, sheetH + 14, 0.5);
    } else {
      drawRoundRect(ctx, bladeX - 4, sheetTop - 3, 8, sheetH + 6, 3);
      ctx.fillStyle = '#6c7782';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#e6edf2';
      ctx.fillRect(bladeX - 1, sheetTop - 1, 3, sheetH + 2);
      drawRoundRect(ctx, bladeX - 8, sheetTop - 8, 16, 7, 3);
      ctx.fillStyle = '#a86c34';
      ctx.fill();
      ctx.stroke();
    }

    const pulseX = Math.sin(timeNow * 8) * 5;
    ctx.textAlign = 'center';
    ctx.fillStyle = drawer.quality === 'OVERCOOKED' ? '#9a4f00' : '#0f6b3a';
    setFont(ctx, 13, '900');
    ctx.fillText(
      p > 0.05 ? `刮肠 ${Math.round(p * 100)}% →` : '向右刮 →',
      dr.x + dr.w * 0.5 + pulseX,
      dr.y + dr.h - 32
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
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = t === 'egg' ? '#4a3200' : '#ffffff';
      setFont(ctx, 10, '900');
      ctx.textAlign = 'center';
      ctx.fillText(getToppingLabel(t), x + size * 0.5, cy + 0.5);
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
    if (dimmed) ctx.globalAlpha = 0.3;

    const plateImg = state.sprites.get(this.pickPlateSpriteKey(plate));
    if (plateImg) {
      if (isSelected) {
        ctx.beginPath();
        ctx.ellipse(cx, cy + 2, radius + 11, radius * 0.78 + 8, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(245, 191, 61, 0.36)';
        ctx.fill();
        ctx.strokeStyle = '#ffd15c';
        ctx.lineWidth = 3.2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(cx + 2, cy + 16, radius + 2, 16, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(30, 36, 42, 0.24)';
      ctx.fill();
      drawSpriteFit(ctx, plateImg, cx, cy, 126, 86, 0.5);
      if (plate.status === 'EMPTY') {
        const plateLabel = `青花碟 ${idx + 1}`;
        setFont(ctx, 10, '800');
        const pw = Math.ceil(ctx.measureText(plateLabel).width) + 16;
        drawRoundRect(ctx, cx - pw * 0.5, cy + 27, pw, 18, 8);
        ctx.fillStyle = 'rgba(38, 30, 24, 0.78)';
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fffaf0';
        ctx.fillText(plateLabel, cx, cy + 36.5);
      } else {
        this.drawMiniToppingsRow(ctx, plate.toppings, cx, cy - 34);
        const badgeText = plate.hasSauce ? '已淋豉油 · 上菜' : '待淋豉油';
        const badgeBg = plate.hasSauce ? '#9c430e' : '#c93b2b';
        drawRoundRect(ctx, cx - 48, cy + 24, 96, 18, 8);
        ctx.fillStyle = badgeBg;
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#fffaf0';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        setFont(ctx, 10, '900');
        ctx.fillText(badgeText, cx, cy + 33.5);
      }
      ctx.restore();
      return;
    }

    if (isSelected) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 7, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(245, 191, 61, 0.36)';
      ctx.fill();
      ctx.strokeStyle = '#ffd15c';
      ctx.lineWidth = 3.2;
      ctx.stroke();
    }

    // Realistic countertop drop shadow ellipse
    ctx.beginPath();
    ctx.ellipse(cx + 2, cy + 6, radius + 2, radius * 0.94, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30, 36, 42, 0.28)';
    ctx.fill();

    // Ornate blue-and-white porcelain plate
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#fcfcf9';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius - 3, 0, Math.PI * 2);
    ctx.strokeStyle = '#255299';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.save();
    ctx.strokeStyle = 'rgba(37, 82, 153, 0.5)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, radius - 13, 0, Math.PI * 2);
    const dishGrad = ctx.createRadialGradient(cx - 8, cy - 8, 2, cx, cy, radius - 13);
    dishGrad.addColorStop(0, '#ffffff');
    dishGrad.addColorStop(1, '#e6ecf2');
    ctx.fillStyle = dishGrad;
    ctx.fill();

    if (plate.status === 'EMPTY') {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#73859e';
      setFont(ctx, 11, '800');
      ctx.fillText(`青花碟 ${idx + 1}`, cx, cy);
    } else {
      this.drawPlatedRollGraphic(ctx, cx, cy, plate);
      const badgeText = plate.hasSauce ? '已淋豉油 · 上菜' : '待淋豉油';
      const badgeBg = plate.hasSauce ? '#9c430e' : '#c93b2b';
      drawRoundRect(ctx, cx - 48, cy + radius - 15, 96, 18, 8);
      ctx.fillStyle = badgeBg;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#fffaf0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      setFont(ctx, 10, '900');
      ctx.fillText(badgeText, cx, cy + radius - 6);
    }

    ctx.restore();
  }

  private drawPlatedRollGraphic(ctx: CanvasRenderingContext2D, cx: number, cy: number, plate: PlateState): void {
    const rollColor = plate.quality === 'OVERCOOKED' ? '#e7c687' : '#fffdf4';
    const rollStroke = plate.quality === 'OVERCOOKED' ? '#a67632' : '#bfb9a8';

    for (let i = -1; i <= 1; i += 1) {
      drawRoundRect(ctx, cx - 31, cy - 18 + i * 14, 62, 13, 6);
      ctx.fillStyle = rollColor;
      ctx.fill();
      ctx.strokeStyle = rollStroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.fillRect(cx - 24, cy - 15 + i * 14, 48, 3);
    }

    if (plate.hasSauce) {
      ctx.fillStyle = 'rgba(138, 55, 10, 0.56)';
      drawRoundRect(ctx, cx - 28, cy - 20, 56, 40, 14);
      ctx.fill();
      ctx.fillStyle = 'rgba(242, 174, 61, 0.48)';
      ctx.fillRect(cx - 20, cy - 10, 38, 3);
      ctx.fillRect(cx - 16, cy + 4, 34, 3);
    }

    this.drawMiniToppingsRow(ctx, plate.toppings, cx, cy - 28);
  }

  private drawCockroach(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const c = state.snapshot.cockroach;
    if (!c.active) return;

    const pos = getCockroachPosition(c);
    const facing = c.vx >= 0 ? 1 : -1;
    const wiggle = Math.sin(c.wigglePhase) * 4;
    const roachImg = state.sprites.get(Math.sin(c.wigglePhase * 0.8) > 0.45 ? 'event_roach_fly' : 'event_roach_crawl');

    ctx.save();
    ctx.translate(pos.x, pos.y);

    const pulse = 0.5 + 0.5 * Math.sin(state.timeNow * 14);
    ctx.beginPath();
    ctx.arc(0, 0, 28 + pulse * 5, 0, Math.PI * 2);
    ctx.strokeStyle = state.snapshot.slapMode ? '#ffeb3b' : 'rgba(229, 57, 53, 0.78)';
    ctx.lineWidth = state.snapshot.slapMode ? 3.5 : 2.2;
    ctx.stroke();

    if (roachImg) {
      ctx.scale(facing, 1);
      ctx.rotate(Math.sin(c.wigglePhase) * 0.14);
      drawSpriteFit(ctx, roachImg, 0, 0, 62, 62, 0.5);
      ctx.restore();
    } else {
      ctx.rotate(facing > 0 ? 0 : Math.PI);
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
      ctx.strokeStyle = '#2d1407';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(15, -4);
      ctx.quadraticCurveTo(28, -16 + wiggle, 38, -22 + wiggle);
      ctx.moveTo(15, 4);
      ctx.quadraticCurveTo(28, 16 - wiggle, 38, 22 - wiggle);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, 17, 10, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#5c2a12';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 220, 180, 0.34)';
      ctx.beginPath();
      ctx.ellipse(-2, -3, 10, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.textAlign = 'center';
    drawRoundRect(ctx, pos.x - 30, pos.y - 42, 60, 16, 6);
    ctx.fillStyle = state.snapshot.slapMode ? '#c93b2b' : 'rgba(35, 27, 21, 0.86)';
    ctx.fill();
    ctx.fillStyle = '#fffaf0';
    setFont(ctx, 10, '900');
    ctx.fillText(state.snapshot.slapMode ? '拍佢!!' : '双马尾', pos.x, pos.y - 34);
  }

  private drawSlapFx(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const fx = state.slapFx;
    if (!fx) return;
    const img = state.sprites.get('fx_slap_burst');
    if (!img) return;
    const p = Math.min(1, fx.timer / fx.maxTimer);
    const scale = p < 0.2 ? 0.65 + (p / 0.2) * 0.65 : 1.3 - (p - 0.2) * 0.25;
    const alpha = p > 0.6 ? Math.max(0, (1 - p) / 0.4) : 1;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(fx.x, fx.y);
    ctx.scale(scale, scale);
    drawSpriteFit(ctx, img, 0, 0, 74, 68, 0.5);
    ctx.restore();
  }

  // Diegetic countertop kitchenware stations (NO flat white card buttons!)
  private drawBottomTray(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { layout, juice, snapshot } = state;

    for (let i = 0; i < layout.tools.length; i += 1) {
      const btn = layout.tools[i];
      const scale = juice.getBounceScale(`tool_${btn.id}`);
      const cx = btn.rect.x + btn.rect.w * 0.5;
      const cy = btn.rect.y + btn.rect.h * 0.5;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale.sx, scale.sy);
      ctx.translate(-cx, -cy);

      const toolSpriteKey = `tool_${btn.id}` as SpriteKey;
      const toolImg = state.sprites.get(toolSpriteKey);
      if (toolImg) {
        if (btn.id === 'slipper' && (snapshot.slapMode || snapshot.cockroach.active)) {
          const pulse = 0.5 + 0.5 * Math.sin(state.timeNow * 14);
          ctx.beginPath();
          ctx.ellipse(cx, cy - 4, 38 + pulse * 4, 28 + pulse * 4, 0, 0, Math.PI * 2);
          ctx.fillStyle = snapshot.slapMode
            ? 'rgba(255, 224, 92, 0.48)'
            : `rgba(235, 58, 48, ${0.22 + pulse * 0.25})`;
          ctx.fill();
          ctx.strokeStyle = snapshot.slapMode ? '#e5a93c' : '#e03e2d';
          ctx.lineWidth = 2.6;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.ellipse(cx + 1, btn.rect.y + btn.rect.h - 21, 34, 8, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(30, 36, 42, 0.26)';
        ctx.fill();
        drawSpriteFit(ctx, toolImg, cx, btn.rect.y + btn.rect.h - 20, btn.rect.w - 8, btn.rect.h - 16, 1);

        let plateLabel = btn.shortLabel;
        let plateBg = '#2b2420';
        if (btn.id === 'batter' && snapshot.upgrades.stone_mill) {
          plateLabel = '米浆·自动';
          plateBg = '#1e6b52';
        } else if (btn.id === 'sauce' && snapshot.upgrades.head_soy) {
          plateLabel = '甜豉油+3';
          plateBg = '#8c3b0e';
        } else if (btn.id === 'slipper' && (snapshot.slapMode || snapshot.cockroach.active)) {
          plateLabel = snapshot.slapMode ? '拍蟑螂中!' : '快拿起!';
          plateBg = '#c93b2b';
        } else if (btn.id === 'trash') {
          plateBg = '#3b444c';
        }
        this.drawNameplate(ctx, cx, btn.rect.y + btn.rect.h - 19, plateLabel, plateBg);
      } else if (btn.id === 'batter') {
        this.drawBatterStation(ctx, btn, snapshot.upgrades.stone_mill);
      } else if (btn.id === 'egg' || btn.id === 'meat' || btn.id === 'lettuce' || btn.id === 'scallion') {
        this.drawGastronormPan(ctx, btn);
      } else if (btn.id === 'sauce') {
        this.drawSauceStation(ctx, btn, snapshot.upgrades.head_soy);
      } else if (btn.id === 'slipper') {
        this.drawSlipperStation(ctx, btn, snapshot.slapMode, snapshot.cockroach.active, state.timeNow);
      } else if (btn.id === 'trash') {
        this.drawTrashChute(ctx, btn);
      }

      ctx.restore();
    }
  }

  private drawNameplate(ctx: CanvasRenderingContext2D, cx: number, y: number, text: string, bg = '#2b2420'): void {
    const w = Math.max(46, text.length * 12 + 14);
    drawRoundRect(ctx, cx - w * 0.5, y, w, 17, 6);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 244, 214, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fffaf0';
    setFont(ctx, 10, '900');
    ctx.fillText(text, cx, y + 9);
  }

  private drawBatterStation(ctx: CanvasRenderingContext2D, btn: ToolButtonLayout, autoMill: boolean): void {
    const r = btn.rect;
    const cx = r.x + r.w * 0.5;
    const cy = r.y + r.h * 0.44;

    // Counter shadow
    ctx.beginPath();
    ctx.ellipse(cx + 2, cy + 20, 38, 12, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30, 36, 42, 0.28)';
    ctx.fill();

    // Wooden/stone rice-batter vat body
    drawRoundRect(ctx, cx - 34, cy - 16, 68, 38, 10);
    const wood = ctx.createLinearGradient(cx - 34, 0, cx + 34, 0);
    wood.addColorStop(0, '#7a4f28');
    wood.addColorStop(0.45, '#bf8952');
    wood.addColorStop(1, '#6e4520');
    ctx.fillStyle = wood;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Iron barrel hoop
    ctx.fillStyle = '#474f57';
    ctx.fillRect(cx - 33, cy + 6, 66, 5);

    // Vat rim & creamy white rice milk surface
    ctx.beginPath();
    ctx.ellipse(cx, cy - 14, 34, 12, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#a87442';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy - 14, 28, 8.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#fffdf8';
    ctx.fill();

    // Resting stainless steel ladle across the vat rim
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 2, cy - 14);
    ctx.lineTo(cx + 30, cy - 30);
    ctx.stroke();
    ctx.strokeStyle = '#dde5eb';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(cx - 2, cy - 14);
    ctx.lineTo(cx + 30, cy - 30);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - 4, cy - 13, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = '#cfd8df';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    this.drawNameplate(ctx, cx, r.y + r.h - 19, autoMill ? '米浆·自动' : '米浆', autoMill ? '#1e6b52' : '#2b2420');
  }

  private drawGastronormPan(ctx: CanvasRenderingContext2D, btn: ToolButtonLayout): void {
    const r = btn.rect;
    const cx = r.x + r.w * 0.5;
    const px = r.x + 3;
    const py = r.y + 4;
    const pw = r.w - 6;
    const ph = r.h - 24;

    // Outer recessed stainless steel pan flange
    drawRoundRect(ctx, px, py, pw, ph, 10);
    const rim = ctx.createLinearGradient(px, py, px, py + ph);
    rim.addColorStop(0, '#eef3f6');
    rim.addColorStop(1, '#7c8791');
    ctx.fillStyle = rim;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Inner dark recessed cavity
    drawRoundRect(ctx, px + 6, py + 6, pw - 12, ph - 12, 6);
    ctx.fillStyle = '#40484f';
    ctx.fill();
    ctx.strokeStyle = '#252a2e';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Brimming detailed comic food pile inside the steel pan
    const fcx = px + pw * 0.5;
    const fcy = py + ph * 0.5;
    if (btn.id === 'egg') {
      const eggs = [
        [-14, -4, -0.35],
        [14, -5, 0.3],
        [0, 6, 0.08],
      ];
      for (let i = 0; i < eggs.length; i += 1) {
        ctx.save();
        ctx.translate(fcx + eggs[i][0], fcy + eggs[i][1]);
        ctx.rotate(eggs[i][2]);
        ctx.beginPath();
        ctx.ellipse(0, 0, 12, 15, 0, 0, Math.PI * 2);
        ctx.fillStyle = i === 2 ? '#ffecc2' : '#ebc691';
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();
      }
      // Glossy golden yolk peeking
      ctx.beginPath();
      ctx.arc(fcx + 2, fcy + 5, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = '#f7a928';
      ctx.fill();
      ctx.strokeStyle = '#b56700';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    } else if (btn.id === 'meat') {
      ctx.fillStyle = '#8f3828';
      ctx.beginPath();
      ctx.ellipse(fcx, fcy + 2, 31, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 14; i += 1) {
        const mx = fcx + (((i * 29) % 44) - 22);
        const my = fcy + (((i * 19) % 24) - 12);
        ctx.beginPath();
        ctx.arc(mx, my, 4.5 + (i % 2) * 1.5, 0, Math.PI * 2);
        ctx.fillStyle = i % 3 === 0 ? '#d9816b' : i % 2 === 0 ? '#b8533b' : '#9c3e2c';
        ctx.fill();
      }
    } else if (btn.id === 'lettuce') {
      for (let i = -2; i <= 2; i += 1) {
        ctx.beginPath();
        ctx.ellipse(fcx + i * 10, fcy + (Math.abs(i) % 2) * 3, 14, 16, i * 0.25, 0, Math.PI * 2);
        ctx.fillStyle = i % 2 === 0 ? '#39964c' : '#63bf62';
        ctx.fill();
        ctx.strokeStyle = '#1f5e2c';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(fcx, fcy + 4, 12, 10, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#8ede73';
      ctx.fill();
    } else if (btn.id === 'scallion') {
      for (let i = 0; i < 16; i += 1) {
        const sx = fcx + (((i * 23) % 46) - 23);
        const sy = fcy + (((i * 17) % 24) - 12);
        ctx.beginPath();
        ctx.arc(sx, sy, 5, 0, Math.PI * 2);
        ctx.fillStyle = i % 2 === 0 ? '#2b8a3e' : '#51bd60';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(sx, sy, 2, 0, Math.PI * 2);
        ctx.fillStyle = '#c5f2b3';
        ctx.fill();
      }
    }

    this.drawNameplate(ctx, cx, r.y + r.h - 19, btn.shortLabel);
  }

  private drawSauceStation(ctx: CanvasRenderingContext2D, btn: ToolButtonLayout, headSoy: boolean): void {
    const r = btn.rect;
    const cx = r.x + r.w * 0.5;
    const cy = r.y + r.h * 0.44;

    ctx.beginPath();
    ctx.ellipse(cx + 2, cy + 20, 28, 10, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30, 36, 42, 0.28)';
    ctx.fill();

    // Retro teapot spout
    ctx.strokeStyle = INK;
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + 12, cy + 4);
    ctx.lineTo(cx + 28, cy - 14);
    ctx.stroke();
    ctx.strokeStyle = '#733012';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(cx + 12, cy + 4);
    ctx.lineTo(cx + 28, cy - 14);
    ctx.stroke();

    // Glossy ceramic soy teapot body
    drawRoundRect(ctx, cx - 22, cy - 14, 44, 34, 14);
    const sg = ctx.createLinearGradient(cx - 22, 0, cx + 22, 0);
    sg.addColorStop(0, '#4f1e09');
    sg.addColorStop(0.4, '#8f3f19');
    sg.addColorStop(1, '#542009');
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Lid knob
    ctx.beginPath();
    ctx.ellipse(cx, cy - 14, 12, 5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#c93b2b';
    ctx.fill();
    ctx.stroke();

    // Red-and-gold Cantonese 头抽 label
    drawRoundRect(ctx, cx - 14, cy - 4, 28, 16, 4);
    ctx.fillStyle = '#f5c242';
    ctx.fill();
    ctx.strokeStyle = '#8c1f14';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#7a190e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    setFont(ctx, 10, '900');
    ctx.fillText('头抽', cx, cy + 4.5);

    this.drawNameplate(ctx, cx, r.y + r.h - 19, headSoy ? '甜豉油+3' : '甜豉油', headSoy ? '#8c3b0e' : '#2b2420');
  }

  private drawSlipperStation(
    ctx: CanvasRenderingContext2D,
    btn: ToolButtonLayout,
    slapMode: boolean,
    roachActive: boolean,
    timeNow: number
  ): void {
    const r = btn.rect;
    const cx = r.x + r.w * 0.5;
    const cy = r.y + r.h * 0.42;

    if (slapMode || roachActive) {
      const pulse = 0.5 + 0.5 * Math.sin(timeNow * 14);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 38 + pulse * 4, 28 + pulse * 4, 0, 0, Math.PI * 2);
      ctx.fillStyle = slapMode ? 'rgba(255, 224, 92, 0.48)' : `rgba(235, 58, 48, ${0.22 + pulse * 0.25})`;
      ctx.fill();
      ctx.strokeStyle = slapMode ? '#e5a93c' : '#e03e2d';
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }

    // Subtle counter shadow
    ctx.beginPath();
    ctx.ellipse(cx + 2, cy + 16, 26, 9, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30, 36, 42, 0.25)';
    ctx.fill();

    this.drawFlipFlop(ctx, cx, cy, 1.12, -0.4);
    this.drawNameplate(
      ctx,
      cx,
      r.y + r.h - 19,
      slapMode ? '拍蟑螂中!' : roachActive ? '快拿起!' : '人字拖',
      slapMode || roachActive ? '#c93b2b' : '#2b2420'
    );
  }

  private drawTrashChute(ctx: CanvasRenderingContext2D, btn: ToolButtonLayout): void {
    const r = btn.rect;
    const cx = r.x + r.w * 0.5;
    const px = r.x + 8;
    const py = r.y + 6;
    const pw = r.w - 16;
    const ph = r.h - 26;

    // Integrated brushed stainless counter trash chute
    drawRoundRect(ctx, px, py, pw, ph, 10);
    const rim = ctx.createLinearGradient(px, py, px, py + ph);
    rim.addColorStop(0, '#cfd8df');
    rim.addColorStop(1, '#58636d');
    ctx.fillStyle = rim;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Dark recessed angled opening
    drawRoundRect(ctx, px + 8, py + 8, pw - 16, ph - 16, 7);
    ctx.fillStyle = '#1b1f24';
    ctx.fill();
    ctx.strokeStyle = '#3b434b';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Subtle slanted steel flap reflection
    ctx.fillStyle = 'rgba(180, 194, 206, 0.16)';
    ctx.fillRect(px + 11, py + 11, pw - 22, 8);

    this.drawNameplate(ctx, cx, r.y + r.h - 19, '垃圾桶', '#3b444c');
  }

  private drawFlipFlop(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, rot: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.ellipse(0, 0, 13, 21, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#2b5bb5';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(0, -2, 10, 16, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#c93b2b';
    ctx.lineWidth = 2.2;
    ctx.stroke();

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
      const sauceImg = state.sprites.get('tool_sauce');
      ctx.save();
      ctx.translate(drag.pointer.x, drag.pointer.y);
      ctx.rotate(-0.3);
      if (sauceImg) {
        drawSpriteFit(ctx, sauceImg, 0, 0, 62, 62, 0.5);
      } else {
        drawRoundRect(ctx, -16, -10, 32, 28, 10);
        ctx.fillStyle = '#733012';
        ctx.fill();
        ctx.strokeStyle = '#f5c242';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      ctx.restore();
    } else if (drag && drag.kind === 'plate') {
      const plate = snapshot.plates[drag.sourceIndex];
      if (plate.status !== 'EMPTY') {
        const pImg = state.sprites.get(this.pickPlateSpriteKey(plate));
        ctx.save();
        ctx.translate(drag.pointer.x, drag.pointer.y);
        ctx.globalAlpha = 0.94;
        if (pImg) {
          drawSpriteFit(ctx, pImg, 0, 0, 96, 68, 0.5);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, 38, 0, Math.PI * 2);
          ctx.fillStyle = '#fcfcfa';
          ctx.fill();
          ctx.strokeStyle = '#255299';
          ctx.lineWidth = 3.5;
          ctx.stroke();
          this.drawPlatedRollGraphic(ctx, 0, 0, plate);
        }
        ctx.restore();
      }
    }

    if (snapshot.slapMode && pointer) {
      const slipImg = state.sprites.get('tool_slipper');
      if (slipImg) {
        ctx.save();
        ctx.translate(pointer.x + 8, pointer.y - 4);
        ctx.rotate(-0.35);
        drawSpriteFit(ctx, slipImg, 0, 0, 58, 48, 0.5);
        ctx.restore();
      } else {
        this.drawFlipFlop(ctx, pointer.x + 8, pointer.y - 4, 1.05, -0.45);
      }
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
      drawCoinIcon(ctx, x, y, 9);
    }
  }

  private drawPopups(ctx: CanvasRenderingContext2D, juice: JuiceManager): void {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < juice.popups.length; i += 1) {
      const pop = juice.popups[i];
      const frac = pop.life / pop.maxLife;
      const popScale =
        frac < 0.14 ? 0.65 + (frac / 0.14) * 0.5 : frac < 0.25 ? 1.15 - ((frac - 0.14) / 0.11) * 0.15 : 1.0;
      const alpha = frac > 0.65 ? Math.max(0, (1 - frac) / 0.35) : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(pop.x, pop.y);
      ctx.scale(popScale, popScale);
      setFont(ctx, pop.fontSize, '900');
      drawOutlinedText(ctx, pop.text, 0, 0, pop.color, pop.strokeColor, 4);
      ctx.restore();
    }
  }

  private drawStatusHint(ctx: CanvasRenderingContext2D, hint: string, debugOpen: boolean): void {
    const w = Math.min(340, Math.max(160, hint.length * 14 + 34));
    const x = (STAGE_WIDTH - w) * 0.5;
    const y = debugOpen ? 448 : 532;
    drawRoundRect(ctx, x, y, w, 24, 12);
    ctx.fillStyle = 'rgba(35, 27, 21, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 214, 140, 0.72)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe596';
    setFont(ctx, 12, '800');
    ctx.fillText(hint, STAGE_WIDTH * 0.5, y + 12.5);
  }

  private drawTitleOverlay(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { layout, snapshot } = state;

    ctx.fillStyle = 'rgba(24, 16, 12, 0.68)';
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    // Warm wood/brick arcade signboard frame
    const card = layout.titleCard;
    drawRoundRect(ctx, card.x, card.y + 6, card.w, card.h, 22);
    ctx.fillStyle = 'rgba(18, 12, 8, 0.45)';
    ctx.fill();

    drawRoundRect(ctx, card.x, card.y, card.w, card.h, 22);
    const frameGrad = ctx.createLinearGradient(0, card.y, 0, card.y + card.h);
    frameGrad.addColorStop(0, '#c68c4c');
    frameGrad.addColorStop(1, '#784a20');
    ctx.fillStyle = frameGrad;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.stroke();

    // Inner cream signboard panel
    drawRoundRect(ctx, card.x + 12, card.y + 12, card.w - 24, card.h - 24, 16);
    ctx.fillStyle = '#fff8e7';
    ctx.fill();
    ctx.strokeStyle = '#5c3614';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Hand-drawn wooden signboard decor (fallback to red-gold stamp)
    const signImg = state.sprites.get('decor_signboard');
    if (signImg) {
      drawSpriteFit(ctx, signImg, card.x + card.w * 0.5, card.y + 42, 166, 62, 0.5);
    } else {
      drawRoundRect(ctx, card.x + card.w * 0.5 - 74, card.y + 28, 148, 28, 14);
      ctx.fillStyle = '#c93b2b';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffe596';
      setFont(ctx, 13, '900');
      ctx.fillText('广州西关老字号', card.x + card.w * 0.5, card.y + 42.5);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Bold comic title
    setFont(ctx, 42, '900');
    drawOutlinedText(ctx, '骑楼拉肠档', card.x + card.w * 0.5, card.y + 98, '#1e6b52', '#fff8e7', 2);

    ctx.fillStyle = '#6b4d32';
    setFont(ctx, 14, '800');
    ctx.fillText('热辣辣蒸一屉 · 睇实红叉「走青」!', card.x + card.w * 0.5, card.y + 138);

    // Rules panel
    const rx = card.x + 26;
    const ry = card.y + 162;
    const rw = card.w - 52;
    const rh = 196;
    drawRoundRect(ctx, rx, ry, rw, rh, 14);
    ctx.fillStyle = '#f2e4c4';
    ctx.fill();
    ctx.strokeStyle = '#c9a975';
    ctx.lineWidth = 2;
    ctx.stroke();

    const rules = [
      '1. 点【米浆】灌浆 → 加蛋/肉/菜/葱',
      '2. 推入抽屉开蒸，绿色【刚刚好】拉出',
      '3. 在抽屉上 向右刮 → 卷成滑嫩肠粉',
      '4. 淋【甜豉油】递给客人（红叉走青莫放葱）',
      '5. 双马尾用【人字拖】拍，走数大叔直接捉!',
    ];
    ctx.textAlign = 'left';
    ctx.fillStyle = '#362619';
    setFont(ctx, 12.5, '700');
    for (let i = 0; i < rules.length; i += 1) {
      ctx.fillText(rules[i], rx + 14, ry + 32 + i * 33);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#8a5612';
    setFont(ctx, 13, '900');
    ctx.fillText(`当前：第 ${snapshot.day} 天  ·  金币 ${snapshot.coins}`, card.x + card.w * 0.5, card.y + 379);

    const btn = layout.titleStartBtn;
    drawRoundRect(ctx, btn.x, btn.y + 5, btn.w, btn.h, 16);
    ctx.fillStyle = '#124232';
    ctx.fill();
    drawRoundRect(ctx, btn.x, btn.y, btn.w, btn.h, 16);
    ctx.fillStyle = '#1e7355';
    ctx.fill();
    ctx.strokeStyle = '#f7d06b';
    ctx.lineWidth = 3;
    ctx.stroke();
    setFont(ctx, 24, '900');
    drawOutlinedText(ctx, '开始营业', btn.x + btn.w * 0.5, btn.y + btn.h * 0.5 + 1, '#fffaf0', INK, 3);
  }

  private drawSettlementOverlay(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const { layout, snapshot } = state;
    const sum: SettlementSummary | null = snapshot.settlement;
    if (!sum) return;

    ctx.fillStyle = 'rgba(22, 16, 12, 0.78)';
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    const card = layout.settlementCard;
    drawRoundRect(ctx, card.x, card.y, card.w, card.h, 22);
    const frameGrad = ctx.createLinearGradient(0, card.y, 0, card.y + card.h);
    frameGrad.addColorStop(0, '#c68c4c');
    frameGrad.addColorStop(1, '#784a20');
    ctx.fillStyle = frameGrad;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.stroke();

    drawRoundRect(ctx, card.x + 10, card.y + 10, card.w - 20, card.h - 20, 16);
    ctx.fillStyle = '#fff8e7';
    ctx.fill();
    ctx.strokeStyle = '#5c3614';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1e6b52';
    setFont(ctx, 23, '900');
    ctx.fillText(`第 ${sum.day} 天收档结算`, card.x + card.w * 0.5, card.y + 36);

    const sr = layout.settlementSummaryRect;
    drawRoundRect(ctx, sr.x, sr.y, sr.w, sr.h, 14);
    ctx.fillStyle = '#f2e4c4';
    ctx.fill();
    ctx.strokeStyle = '#c9a975';
    ctx.lineWidth = 2;
    ctx.stroke();

    drawRoundRect(ctx, sr.x + sr.w - 68, sr.y + 12, 54, 54, 12);
    ctx.fillStyle = sum.rating === 'S' ? '#d98a1c' : sum.rating === 'A' ? '#1e6b52' : '#8a5a3c';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();
    setFont(ctx, 30, '900');
    drawOutlinedText(ctx, sum.rating, sr.x + sr.w - 41, sr.y + 40, '#fffaf0', INK, 3);

    const rows = [
      `营业收入：+${sum.revenue}  小费：+${sum.tips}`,
      `损耗成本：-${sum.wasteCost}  净赚：${sum.netIncome >= 0 ? '+' : ''}${sum.netIncome}`,
      `完美率：${Math.round(sum.perfectRate * 100)}% (${sum.perfectCount}/${sum.servedCount})`,
      `拍蟑螂：${sum.cockroachesSlapped}  捉走数：${sum.runnersCaught}  逃走：${sum.runnersEscaped}`,
      `当前持有金币：${snapshot.coins}（目标 ${sum.targetCoins}${sum.targetMet ? ' 已达标' : ''}）`,
    ];
    ctx.textAlign = 'left';
    ctx.fillStyle = '#362619';
    setFont(ctx, 13, '700');
    for (let i = 0; i < rows.length; i += 1) {
      ctx.fillText(rows[i], sr.x + 14, sr.y + 24 + i * 26);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#7a4f16';
    setFont(ctx, 13, '900');
    ctx.fillText('— 升级档口神器 —', card.x + card.w * 0.5, sr.y + sr.h + 13);

    for (let i = 0; i < layout.settlementUpgrades.length; i += 1) {
      const ul = layout.settlementUpgrades[i];
      const def = GAME_CONFIG.upgrades.find((u) => u.id === ul.id) || GAME_CONFIG.upgrades[0];
      const owned = snapshot.upgrades[ul.id];
      const canAfford = !owned && snapshot.coins >= def.cost;

      drawRoundRect(ctx, ul.cardRect.x, ul.cardRect.y, ul.cardRect.w, ul.cardRect.h, 12);
      ctx.fillStyle = owned ? '#e3f2e8' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = owned ? '#2b8a57' : canAfford ? '#d99824' : '#cfc2ae';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      const upgImg = state.sprites.get(`upgrade_${ul.id}` as SpriteKey);
      let textLeft = ul.cardRect.x + 12;
      if (upgImg) {
        drawSpriteFit(ctx, upgImg, ul.cardRect.x + 32, ul.cardRect.y + ul.cardRect.h * 0.5, 48, 52, 0.5);
        textLeft = ul.cardRect.x + 62;
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = '#1f4d3d';
      setFont(ctx, 15, '800');
      ctx.fillText(def.name, textLeft, ul.cardRect.y + 23);

      ctx.fillStyle = '#695848';
      setFont(ctx, 11.5, '600');
      ctx.fillText(def.shortDesc, textLeft, ul.cardRect.y + 45);

      const br = ul.buyBtnRect;
      drawRoundRect(ctx, br.x, br.y, br.w, br.h, 10);
      ctx.fillStyle = owned ? '#2b8a57' : canAfford ? '#d98a1c' : '#b8b0a4';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fffaf0';
      setFont(ctx, 13, '900');
      ctx.fillText(owned ? '已拥有' : `${def.cost}金`, br.x + br.w * 0.5, br.y + br.h * 0.5 + 1);
    }

    const nb = layout.settlementNextBtn;
    drawRoundRect(ctx, nb.x, nb.y + 4, nb.w, nb.h, 14);
    ctx.fillStyle = '#124232';
    ctx.fill();
    drawRoundRect(ctx, nb.x, nb.y, nb.w, nb.h, 14);
    ctx.fillStyle = '#1e7355';
    ctx.fill();
    ctx.strokeStyle = '#f5d07a';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    setFont(ctx, 19, '900');
    drawOutlinedText(ctx, `开始第 ${sum.day + 1} 天`, nb.x + nb.w * 0.5, nb.y + nb.h * 0.5 + 1, '#fffaf0', INK, 3);
  }

  private drawDebugPanel(ctx: CanvasRenderingContext2D, layout: GameLayout): void {
    const dp = layout.debugPanel;
    drawRoundRect(ctx, dp.x, dp.y, dp.w, dp.h, 12);
    ctx.fillStyle = 'rgba(26, 22, 18, 0.92)';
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
    ctx.fillStyle = 'rgba(28, 24, 20, 0.94)';
    ctx.fill();
    ctx.strokeStyle = '#e5a93c';
    ctx.lineWidth = 1.6;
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
    setFont(ctx, 26, '900');
    drawOutlinedText(ctx, '暂停中', STAGE_WIDTH * 0.5, STAGE_HEIGHT * 0.5, '#fffaf0', INK, 4);
  }
}
