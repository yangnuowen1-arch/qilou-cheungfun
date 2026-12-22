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
  const topInset = Math.min(54, Math.round(rawTop));
  const bottomInset = Math.min(24, Math.round(rawBottom));

  const hudY = topInset + 6;
  const hudH = 40;
  const hudBar: Rect = { x: 8, y: hudY, w: STAGE_WIDTH - 16, h: hudH };
  const dayHotspot: Rect = { x: 10, y: hudY + 2, w: 86, h: 36 };
  const timerRect: Rect = { x: 102, y: hudY + 2, w: 78, h: 36 };
  const coinsRect: Rect = { x: 186, y: hudY + 2, w: 204, h: 36 };
  const coinsTarget: Point = { x: coinsRect.x + 26, y: coinsRect.y + coinsRect.h * 0.5 };
  const muteRect: Rect = { x: 396, y: hudY + 1, w: 42, h: 38 };

  const awningY = hudY + hudH + 4;
  const awningH = 20;
  const awningRect: Rect = { x: 0, y: awningY, w: STAGE_WIDTH, h: awningH };

  const counterY = 262;
  const counterH = 20;
  const counterRect: Rect = { x: 0, y: counterY, w: STAGE_WIDTH, h: counterH };

  const customerZoneY = awningY + awningH;
  const customerZoneH = Math.max(120, counterY - customerZoneY);
  const customerZone: Rect = { x: 0, y: customerZoneY, w: STAGE_WIDTH, h: customerZoneH };

  const slotGap = 8;
  const slotPadX = 10;
  const slotW = (STAGE_WIDTH - slotPadX * 2 - slotGap * 2) / 3;
  const customers = [0, 1, 2].map((idx) => {
    const slot = idx as 0 | 1 | 2;
    const x = slotPadX + idx * (slotW + slotGap);
    const bubbleH = Math.min(64, Math.max(52, customerZoneH * 0.42));
    const bubbleY = customerZoneY + 6;
    const patienceY = bubbleY + bubbleH + 4;
    const patienceH = 8;
    const avatarY = patienceY + patienceH + 4;
    const avatarH = Math.max(46, counterY - avatarY);
    return {
      slot,
      areaRect: { x, y: customerZoneY, w: slotW, h: customerZoneH },
      bubbleRect: { x: x + 2, y: bubbleY, w: slotW - 4, h: bubbleH },
      patienceRect: { x: x + 10, y: patienceY, w: slotW - 20, h: patienceH },
      avatarRect: { x: x + 14, y: avatarY, w: slotW - 28, h: avatarH },
      coinOrigin: { x: x + slotW * 0.5, y: avatarY + 12 },
    };
  }) as [CustomerSlotLayout, CustomerSlotLayout, CustomerSlotLayout];

  // Middle 35% (y: 282..560)
  const middleY = 282;
  const middleH = 278;
  const middleZone: Rect = { x: 0, y: middleY, w: STAGE_WIDTH, h: middleH };

  const steamerChassis: Rect = { x: 10, y: 292, w: 250, h: 258 };
  const drawer0Base: Rect = { x: 20, y: 304, w: 222, h: 112 };
  const drawer1Base: Rect = { x: 20, y: 428, w: 222, h: 112 };
  const drawers: [DrawerLayout, DrawerLayout] = [
    {
      index: 0,
      slotRect: { x: 16, y: 300, w: 238, h: 120 },
      baseRect: drawer0Base,
      handleOffsetX: 48,
      handleOffsetY: drawer0Base.h - 22,
      handleW: drawer0Base.w - 96,
      handleH: 18,
    },
    {
      index: 1,
      slotRect: { x: 16, y: 424, w: 238, h: 120 },
      baseRect: drawer1Base,
      handleOffsetX: 48,
      handleOffsetY: drawer1Base.h - 22,
      handleW: drawer1Base.w - 96,
      handleH: 18,
    },
  ];

  // Right 42% plating zone
  const platingZone: Rect = { x: 268, y: 292, w: 172, h: 258 };
  const platingHeader: Rect = { x: 274, y: 296, w: 160, h: 24 };
  const plateCx = 354;
  const plateRadius = 47;
  const plates: [PlateLayout, PlateLayout] = [
    {
      index: 0,
      cx: plateCx,
      cy: 378,
      radius: plateRadius,
      rect: { x: plateCx - 68, y: 326, w: 136, h: 104 },
    },
    {
      index: 1,
      cx: plateCx,
      cy: 492,
      radius: plateRadius,
      rect: { x: plateCx - 68, y: 440, w: 136, h: 104 },
    },
  ];

  // Bottom 30% (y: 560..800-bottomInset)
  const bottomY = 560;
  const bottomH = STAGE_HEIGHT - bottomY - bottomInset;
  const bottomZone: Rect = { x: 0, y: bottomY, w: STAGE_WIDTH, h: bottomH };

  const padX = 12;
  const padY = 12;
  const gapX = 10;
  const gapY = 10;
  const cols = 4;
  const rows = 2;
  const btnW = (STAGE_WIDTH - padX * 2 - gapX * (cols - 1)) / cols;
  const btnH = Math.min(104, (bottomH - padY * 2 - gapY * (rows - 1)) / rows);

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
  const titleCard: Rect = { x: 34, y: 158, w: STAGE_WIDTH - 68, h: 484 };
  const titleStartBtn: Rect = { x: 96, y: 542, w: STAGE_WIDTH - 192, h: 64 };

  // Settlement overlay
  const settlementCard: Rect = { x: 24, y: Math.max(26, topInset + 16), w: STAGE_WIDTH - 48, h: 720 - Math.max(0, topInset - 10) };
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

  // Mobile debug floating bar (positioned neatly above bottom tool deck so top customers/bubbles stay 100% clear)
  const debugPanel: Rect = { x: 10, y: 516, w: STAGE_WIDTH - 20, h: 42 };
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
