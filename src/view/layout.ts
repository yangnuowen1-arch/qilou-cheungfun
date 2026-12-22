import type { ToolId, UpgradeId } from '../config/types';
import type { WindowInsets } from '../platform/xhsBridge';

export const STAGE_WIDTH = 450;
export const STAGE_HEIGHT = 800;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface StageTransform {
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

export interface ToolButtonLayout {
  id: ToolId;
  label: string;
  shortLabel: string;
  rect: Rect;
}

export interface CustomerSlotLayout {
  slot: 0 | 1 | 2;
  areaRect: Rect;
  avatarRect: Rect;
  bubbleRect: Rect;
  patienceRect: Rect;
  heartCenter: Point;
  coinOrigin: Point;
}

export interface DrawerLayout {
  index: 0 | 1;
  slotRect: Rect;
  baseRect: Rect;
  handleOffsetX: number;
  handleOffsetY: number;
  handleW: number;
  handleH: number;
}

export interface PlateLayout {
  index: 0 | 1;
  rect: Rect;
  cx: number;
  cy: number;
  radius: number;
}

export interface UpgradeCardLayout {
  id: UpgradeId;
  cardRect: Rect;
  buyBtnRect: Rect;
}

export interface DebugButtonLayout {
  id: 'cockroach' | 'runner' | 'settlement' | 'coins' | 'close';
  label: string;
  rect: Rect;
}

export interface GameLayout {
  topInset: number;
  bottomInset: number;
  hudBar: Rect;
  dayHotspot: Rect;
  timerRect: Rect;
  revenueRect: Rect;
  coinsRect: Rect;
  coinsTarget: Point;
  muteRect: Rect;
  awningRect: Rect;
  counterRect: Rect;
  customerZone: Rect;
  customers: [CustomerSlotLayout, CustomerSlotLayout, CustomerSlotLayout];
  middleZone: Rect;
  steamerChassis: Rect;
  drawers: [DrawerLayout, DrawerLayout];
  platingZone: Rect;
  platingHeader: Rect;
  plates: [PlateLayout, PlateLayout];
  bottomZone: Rect;
  tools: ToolButtonLayout[];
  toolById: Record<ToolId, ToolButtonLayout>;
  titleCard: Rect;
  titleStartBtn: Rect;
  settlementCard: Rect;
  settlementSummaryRect: Rect;
  settlementUpgrades: UpgradeCardLayout[];
  settlementNextBtn: Rect;
  debugPanel: Rect;
  debugButtons: DebugButtonLayout[];
}

export const TOOL_ORDER: ReadonlyArray<{ id: ToolId; label: string; shortLabel: string }> = [
  { id: 'batter', label: '石磨米浆桶', shortLabel: '米浆' },
  { id: 'egg', label: '鸡蛋盒', shortLabel: '鸡蛋' },
  { id: 'meat', label: '肉碎盆', shortLabel: '肉碎' },
  { id: 'lettuce', label: '生菜盆', shortLabel: '生菜' },
  { id: 'scallion', label: '葱花盆', shortLabel: '葱花' },
  { id: 'sauce', label: '秘制甜豉油', shortLabel: '甜豉油' },
  { id: 'slipper', label: '红白蓝人字拖', shortLabel: '人字拖' },
  { id: 'trash', label: '垃圾桶', shortLabel: '垃圾桶' },
];

export function computeStageTransform(viewportW: number, viewportH: number): StageTransform {
  const safeW = Math.max(1, viewportW);
  const safeH = Math.max(1, viewportH);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = Math.min(safeW / STAGE_WIDTH, safeH / STAGE_HEIGHT);
  const offsetX = (safeW - STAGE_WIDTH * scale) * 0.5;
  const offsetY = (safeH - STAGE_HEIGHT * scale) * 0.5;

  return {
    cssWidth: safeW,
    cssHeight: safeH,
    dpr,
    scale,
    offsetX,
    offsetY,
  };
}

export function clientToLogical(
  clientX: number,
  clientY: number,
  canvasRect: { left: number; top: number },
  transform: StageTransform
): Point {
  const x = (clientX - canvasRect.left - transform.offsetX) / transform.scale;
  const y = (clientY - canvasRect.top - transform.offsetY) / transform.scale;
  return { x, y };
}

export function pointInRect(px: number, py: number, rect: Rect): boolean {
  return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function createLayout(insets?: WindowInsets, stageScale = 1): GameLayout {
  const invScale = stageScale > 0 ? 1 / stageScale : 1;
  const rawTop = insets ? Math.max(0, insets.top) * invScale : 0;
  const rawBottom = insets ? Math.max(0, insets.bottom) * invScale : 0;
  const topInset = Math.min(48, Math.round(rawTop));
  const bottomInset = Math.min(18, Math.round(rawBottom));

  // Diegetic hanging top HUD
  const hudY = topInset + 6;
  const hudBar: Rect = { x: 0, y: 0, w: STAGE_WIDTH, h: hudY + 62 };
  // Top-left hanging tear-off DAY calendar (3-tap debug hotspot)
  const dayHotspot: Rect = { x: 10, y: hudY + 2, w: 62, h: 60 };
  // Tilted wooden retro LED timer clock beside calendar
  const timerRect: Rect = { x: 80, y: hudY + 6, w: 78, h: 48 };
  // Top-right translucent pill stack (revenue/target + coins) + circular mute button
  const revenueRect: Rect = { x: 248, y: hudY + 4, w: 140, h: 28 };
  const coinsRect: Rect = { x: 274, y: hudY + 36, w: 114, h: 28 };
  const coinsTarget: Point = { x: coinsRect.x + 16, y: coinsRect.y + coinsRect.h * 0.5 };
  const muteRect: Rect = { x: 396, y: hudY + 12, w: 42, h: 42 };

  // Subtle top scalloped trim strip above hanging wall
  const awningRect: Rect = { x: 0, y: 0, w: STAGE_WIDTH, h: Math.max(10, topInset + 6) };

  // Thick beveled warm oak counter rail separating customers from workbench
  const counterY = 260;
  const counterH = 22;
  const counterRect: Rect = { x: 0, y: counterY, w: STAGE_WIDTH, h: counterH };

  const customerZoneY = hudY + 66;
  const customerZoneH = Math.max(116, counterY - customerZoneY);
  const customerZone: Rect = { x: 0, y: customerZoneY, w: STAGE_WIDTH, h: customerZoneH };

  // 3 horizontal customer slots shifted right slightly past the left brick pillar
  const slotPadLeft = 36;
  const slotPadRight = 8;
  const slotGap = 6;
  const slotW = (STAGE_WIDTH - slotPadLeft - slotPadRight - slotGap * 2) / 3;
  const customers = [0, 1, 2].map((idx) => {
    const slot = idx as 0 | 1 | 2;
    const x = slotPadLeft + idx * (slotW + slotGap);

    // Vertical heart-tube patience meter on the customer's LEFT
    const tubeH = Math.min(72, Math.max(54, customerZoneH * 0.54));
    const tubeY = counterY - tubeH - 22;
    const patienceRect: Rect = { x: x + 2, y: tubeY, w: 11, h: tubeH };
    const heartCenter: Point = { x: patienceRect.x + patienceRect.w * 0.5, y: tubeY + tubeH + 8 };

    // Expressive comic character behind the counter
    const avatarH = Math.max(72, Math.min(104, customerZoneH - 20));
    const avatarRect: Rect = {
      x: x + 10,
      y: counterY - avatarH,
      w: 66,
      h: avatarH,
    };

    // Frosted translucent order bubble on customer's upper-RIGHT
    const bubbleW = 68;
    const bubbleH = Math.min(82, Math.max(66, customerZoneH * 0.66));
    const bubbleRect: Rect = {
      x: x + slotW - bubbleW + 2,
      y: customerZoneY + 4,
      w: bubbleW,
      h: bubbleH,
    };

    return {
      slot,
      areaRect: { x, y: customerZoneY, w: slotW, h: customerZoneH },
      bubbleRect,
      patienceRect,
      heartCenter,
      avatarRect,
      coinOrigin: { x: avatarRect.x + avatarRect.w * 0.5, y: avatarRect.y + 18 },
    };
  }) as [CustomerSlotLayout, CustomerSlotLayout, CustomerSlotLayout];

  // Seamless 2.5D stainless steel workbench (y: 282..758, bullnose 758..778, wood floor 778..800)
  const middleY = 282;
  const middleH = 276;
  const middleZone: Rect = { x: 0, y: middleY, w: STAGE_WIDTH, h: middleH };

  // Left 58%: dual-drawer stainless steel steamer with warm amber firebox side vents
  const steamerChassis: Rect = { x: 14, y: 294, w: 248, h: 256 };
  const drawer0Base: Rect = { x: 30, y: 306, w: 214, h: 110 };
  const drawer1Base: Rect = { x: 30, y: 428, w: 214, h: 110 };
  const drawers: [DrawerLayout, DrawerLayout] = [
    {
      index: 0,
      slotRect: { x: 26, y: 302, w: 226, h: 118 },
      baseRect: drawer0Base,
      handleOffsetX: 44,
      handleOffsetY: drawer0Base.h - 22,
      handleW: drawer0Base.w - 88,
      handleH: 18,
    },
    {
      index: 1,
      slotRect: { x: 26, y: 424, w: 226, h: 118 },
      baseRect: drawer1Base,
      handleOffsetX: 44,
      handleOffsetY: drawer1Base.h - 22,
      handleW: drawer1Base.w - 88,
      handleH: 18,
    },
  ];

  // Right 42%: porcelain plates resting directly on brushed stainless steel countertop
  const platingZone: Rect = { x: 270, y: 294, w: 168, h: 256 };
  const platingHeader: Rect = { x: 278, y: 296, w: 152, h: 22 };
  const plateCx = 354;
  const plateRadius = 47;
  const plates: [PlateLayout, PlateLayout] = [
    {
      index: 0,
      cx: plateCx,
      cy: 376,
      radius: plateRadius,
      rect: { x: plateCx - 68, y: 324, w: 136, h: 104 },
    },
    {
      index: 1,
      cx: plateCx,
      cy: 492,
      radius: plateRadius,
      rect: { x: plateCx - 68, y: 440, w: 136, h: 104 },
    },
  ];

  // Bottom 2x4 countertop kitchenware deck (leaves stainless bullnose + wood floor visible at y: 758..800)
  const bottomY = 562;
  const deckBottom = 754 - Math.max(0, bottomInset - 8);
  const bottomH = deckBottom - bottomY;
  const bottomZone: Rect = { x: 0, y: bottomY, w: STAGE_WIDTH, h: bottomH };

  const padX = 12;
  const padY = 6;
  const gapX = 10;
  const gapY = 10;
  const cols = 4;
  const rows = 2;
  const btnW = (STAGE_WIDTH - padX * 2 - gapX * (cols - 1)) / cols;
  const btnH = Math.min(86, (bottomH - padY * 2 - gapY * (rows - 1)) / rows);

  const tools: ToolButtonLayout[] = [];
  const toolById = {} as Record<ToolId, ToolButtonLayout>;
  for (let i = 0; i < TOOL_ORDER.length; i += 1) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const entry = TOOL_ORDER[i];
    const layout: ToolButtonLayout = {
      id: entry.id,
      label: entry.label,
      shortLabel: entry.shortLabel,
      rect: {
        x: padX + col * (btnW + gapX),
        y: bottomY + padY + row * (btnH + gapY),
        w: btnW,
        h: btnH,
      },
    };
    tools.push(layout);
    toolById[entry.id] = layout;
  }

  // Title overlay
  const titleCard: Rect = { x: 34, y: 148, w: STAGE_WIDTH - 68, h: 500 };
  const titleStartBtn: Rect = { x: 96, y: 552, w: STAGE_WIDTH - 192, h: 64 };

  // Settlement overlay
  const settlementCard: Rect = {
    x: 24,
    y: Math.max(24, topInset + 14),
    w: STAGE_WIDTH - 48,
    h: 720 - Math.max(0, topInset - 8),
  };
  const sumY = settlementCard.y + 62;
  const settlementSummaryRect: Rect = {
    x: settlementCard.x + 16,
    y: sumY,
    w: settlementCard.w - 32,
    h: 154,
  };
  const upgStartY = sumY + 178;
  const upgGap = 8;
  const upgH = 68;
  const upgIds: UpgradeId[] = ['arcade_fan', 'copper_tray', 'head_soy', 'stone_mill'];
  const settlementUpgrades: UpgradeCardLayout[] = [];
  for (let i = 0; i < upgIds.length; i += 1) {
    const cardRect: Rect = {
      x: settlementCard.x + 16,
      y: upgStartY + i * (upgH + upgGap),
      w: settlementCard.w - 32,
      h: upgH,
    };
    const buyBtnRect: Rect = {
      x: cardRect.x + cardRect.w - 92,
      y: cardRect.y + 15,
      w: 80,
      h: 38,
    };
    settlementUpgrades.push({
      id: upgIds[i],
      cardRect,
      buyBtnRect,
    });
  }
  const settlementNextBtn: Rect = {
    x: settlementCard.x + 44,
    y: settlementCard.y + settlementCard.h - 76,
    w: settlementCard.w - 88,
    h: 56,
  };

  // Mobile debug floating bar (above bottom tool deck so customers/bubbles stay 100% clear)
  const debugPanel: Rect = { x: 10, y: 514, w: STAGE_WIDTH - 20, h: 42 };
  const dbgDefs: ReadonlyArray<{ id: DebugButtonLayout['id']; label: string; w: number }> = [
    { id: 'cockroach', label: '刷蟑螂', w: 78 },
    { id: 'runner', label: '刷走数', w: 78 },
    { id: 'settlement', label: '直达收档', w: 86 },
    { id: 'coins', label: '+100金', w: 78 },
    { id: 'close', label: '关闭', w: 62 },
  ];
  const dbgGap = 6;
  const totalDbgW = dbgDefs.reduce((acc, d) => acc + d.w, 0) + dbgGap * (dbgDefs.length - 1);
  let dbgX = debugPanel.x + (debugPanel.w - totalDbgW) * 0.5;
  const debugButtons: DebugButtonLayout[] = dbgDefs.map((d) => {
    const rect: Rect = { x: dbgX, y: debugPanel.y + 5, w: d.w, h: 32 };
    dbgX += d.w + dbgGap;
    return { id: d.id, label: d.label, rect };
  });

  return {
    topInset,
    bottomInset,
    hudBar,
    dayHotspot,
    timerRect,
    revenueRect,
    coinsRect,
    coinsTarget,
    muteRect,
    awningRect,
    counterRect,
    customerZone,
    customers,
    middleZone,
    steamerChassis,
    drawers,
    platingZone,
    platingHeader,
    plates,
    bottomZone,
    tools,
    toolById,
    titleCard,
    titleStartBtn,
    settlementCard,
    settlementSummaryRect,
    settlementUpgrades,
    settlementNextBtn,
    debugPanel,
    debugButtons,
  };
}

export function getDrawerVisualRect(layout: DrawerLayout, isPulledOut: boolean): Rect {
  const shiftX = isPulledOut ? 14 : 0;
  return {
    x: layout.baseRect.x + shiftX,
    y: layout.baseRect.y,
    w: layout.baseRect.w,
    h: layout.baseRect.h,
  };
}

export function getDrawerHandleRect(layout: DrawerLayout, isPulledOut: boolean): Rect {
  const r = getDrawerVisualRect(layout, isPulledOut);
  return {
    x: r.x + layout.handleOffsetX,
    y: r.y + layout.handleOffsetY,
    w: layout.handleW,
    h: layout.handleH,
  };
}
