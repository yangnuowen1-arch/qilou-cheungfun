export interface XhsMiniToolEnv {
  buildVersion?: number | string;
  userDataPath?: string;
}

export interface XhsLaunchOptions {
  miniToolEnv?: XhsMiniToolEnv;
}

export interface XhsWindowSafeArea {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

export interface XhsMenuCapsule {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
  height?: number;
  width?: number;
}

export interface XhsWindowInfo {
  safeArea?: XhsWindowSafeArea;
  windowWidth?: number;
  windowHeight?: number;
  screenHeight?: number;
  statusBarHeight?: number;
  menuButtons?: {
    capsule?: XhsMenuCapsule;
  };
}

export interface XhsStorageResult {
  errMsg?: string;
  errCode?: number;
  data?: string | null;
}

export interface XhsMiniToolApi {
  getLaunchOptions?: () => Promise<XhsLaunchOptions>;
  getWindowInfo?: () => XhsWindowInfo | Promise<XhsWindowInfo>;
  vibrateShort?: (options: { type: 'light' | 'medium' | 'heavy' }) => Promise<unknown> | void;
  setKeepScreenOn?: (options: { keepScreenOn: boolean }) => Promise<unknown> | void;
  setStorage?: (options: { key: string; data: string; encrypt?: boolean }) => Promise<XhsStorageResult>;
  getStorage?: (options: { key: string; encrypt?: boolean }) => Promise<XhsStorageResult>;
}

export interface XhsGlobal {
  launchOptions?: XhsLaunchOptions;
  miniTool?: XhsMiniToolApi;
}

declare global {
  interface Window {
    xhs?: XhsGlobal;
  }
}

export interface WindowInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const ZERO_INSETS: WindowInsets = { top: 0, right: 0, bottom: 0, left: 0 };

function getXhs(): XhsGlobal | null {
  if (typeof window === 'undefined') return null;
  return window.xhs || null;
}

function getMiniTool(): XhsMiniToolApi | null {
  const xhs = getXhs();
  return (xhs && xhs.miniTool) || null;
}

function parseBuildVersion(launchOptions: XhsLaunchOptions | undefined): number | null {
  const raw = launchOptions && launchOptions.miniToolEnv && launchOptions.miniToolEnv.buildVersion;
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

export function getClientVersion(buildVersion: number | null | undefined): number {
  return Math.floor((Number(buildVersion) || 0) / 1000);
}

export async function getBuildVersion(): Promise<number | null> {
  const xhs = getXhs();
  if (!xhs) return null;

  const syncVersion = parseBuildVersion(xhs.launchOptions);
  if (syncVersion !== null) {
    return syncVersion;
  }

  const miniTool = xhs.miniTool;
  if (!miniTool || typeof miniTool.getLaunchOptions !== 'function') {
    return null;
  }

  try {
    const options = await miniTool.getLaunchOptions();
    return parseBuildVersion(options);
  } catch (_err) {
    return null;
  }
}

export async function getWindowInsets(): Promise<WindowInsets> {
  const miniTool = getMiniTool();
  const buildVersion = await getBuildVersion();
  if (
    !miniTool ||
    buildVersion === null ||
    getClientVersion(buildVersion) < 9490 ||
    typeof miniTool.getWindowInfo !== 'function'
  ) {
    return { top: ZERO_INSETS.top, right: ZERO_INSETS.right, bottom: ZERO_INSETS.bottom, left: ZERO_INSETS.left };
  }

  try {
    const info = await Promise.resolve(miniTool.getWindowInfo());
    if (!info) {
      return { top: 0, right: 0, bottom: 0, left: 0 };
    }

    const safeArea = info.safeArea;
    const capsule = info.menuButtons && info.menuButtons.capsule;
    const winW = Number(info.windowWidth) || 0;
    const winH = Number(info.windowHeight) || 0;

    let top = safeArea && Number.isFinite(Number(safeArea.top)) ? Math.max(0, Number(safeArea.top)) : 0;
    const left = safeArea && Number.isFinite(Number(safeArea.left)) ? Math.max(0, Number(safeArea.left)) : 0;
    const right =
      safeArea && winW > 0 && Number.isFinite(Number(safeArea.right))
        ? Math.max(0, winW - Number(safeArea.right))
        : 0;
    const bottom =
      safeArea && winH > 0 && Number.isFinite(Number(safeArea.bottom))
        ? Math.max(0, winH - Number(safeArea.bottom))
        : 0;

    if (capsule && Number.isFinite(Number(capsule.bottom))) {
      const capsuleBottom = Math.max(0, Number(capsule.bottom));
      if (capsuleBottom + 4 > top) {
        top = capsuleBottom + 4;
      }
    } else if (capsule && Number.isFinite(Number(capsule.top)) && Number.isFinite(Number(capsule.height))) {
      const capsuleClear = Math.max(0, Number(capsule.top) + Number(capsule.height) + 4);
      if (capsuleClear > top) {
        top = capsuleClear;
      }
    } else if (Number.isFinite(Number(info.statusBarHeight))) {
      const sb = Math.max(0, Number(info.statusBarHeight));
      if (sb > top) top = sb;
    }

    return { top, right, bottom, left };
  } catch (_err) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
}

export async function vibrateShort(type: 'light' | 'medium' | 'heavy'): Promise<void> {
  const miniTool = getMiniTool();
  if (!miniTool || typeof miniTool.vibrateShort !== 'function') return;

  const buildVersion = await getBuildVersion();
  if (buildVersion === null || getClientVersion(buildVersion) < 9500) return;

  try {
    await Promise.resolve(miniTool.vibrateShort({ type }));
  } catch (_err) {
    // Non-fatal on unsupported clients or muted device settings
  }
}

export async function setKeepScreenOn(keep: boolean): Promise<void> {
  const miniTool = getMiniTool();
  if (!miniTool || typeof miniTool.setKeepScreenOn !== 'function') return;

  const buildVersion = await getBuildVersion();
  if (buildVersion === null || getClientVersion(buildVersion) < 9550) return;

  try {
    await Promise.resolve(miniTool.setKeepScreenOn({ keepScreenOn: keep }));
  } catch (_err) {
    // Non-fatal no-op on unsupported clients
  }
}
