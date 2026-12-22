import type { SaveData } from '../config/types';
import { getBuildVersion, getClientVersion } from './xhsBridge';

declare const __MINITOOL_PROD__: boolean;

export const SAVE_STORAGE_KEY = 'qilou_cheungfun_save_v1';
const STORAGE_MIN_CLIENT_VERSION = 9460;

export interface SaveResult {
  ok: boolean;
  reason?: string;
}

export interface StorageAdapter {
  load(): Promise<SaveData | null>;
  save(data: SaveData): Promise<SaveResult>;
}

function isValidSaveData(value: unknown): value is SaveData {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<SaveData>;
  return (
    typeof candidate.version === 'number' &&
    typeof candidate.day === 'number' &&
    typeof candidate.coins === 'number' &&
    !!candidate.upgrades &&
    typeof candidate.upgrades === 'object'
  );
}

function parseSaveJson(raw: string | null | undefined): SaveData | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isValidSaveData(parsed) ? parsed : null;
  } catch (_err) {
    return null;
  }
}

export class XhsMiniToolStorageAdapter implements StorageAdapter {
  async load(): Promise<SaveData | null> {
    const buildVersion = await getBuildVersion();
    const miniTool = typeof window !== 'undefined' && window.xhs ? window.xhs.miniTool : null;

    if (
      buildVersion === null ||
      getClientVersion(buildVersion) < STORAGE_MIN_CLIENT_VERSION ||
      !miniTool ||
      typeof miniTool.getStorage !== 'function'
    ) {
      return null;
    }

    try {
      const result = await miniTool.getStorage({ key: SAVE_STORAGE_KEY });
      if (!result || result.errMsg !== 'getStorage:ok') {
        return null;
      }
      return parseSaveJson(result.data);
    } catch (_err) {
      return null;
    }
  }

  async save(data: SaveData): Promise<SaveResult> {
    let serialized: string;
    try {
      serialized = JSON.stringify(data);
    } catch (_err) {
      return { ok: false, reason: 'serialize_failed' };
    }

    const buildVersion = await getBuildVersion();
    const miniTool = typeof window !== 'undefined' && window.xhs ? window.xhs.miniTool : null;

    if (buildVersion === null) {
      return { ok: false, reason: 'missing_build_version' };
    }
    if (getClientVersion(buildVersion) < STORAGE_MIN_CLIENT_VERSION) {
      return { ok: false, reason: 'client_version_too_low' };
    }
    if (!miniTool || typeof miniTool.setStorage !== 'function') {
      return { ok: false, reason: 'storage_api_unavailable' };
    }

    try {
      const result = await miniTool.setStorage({
        key: SAVE_STORAGE_KEY,
        data: serialized,
      });
      if (!result || result.errMsg !== 'setStorage:ok') {
        return { ok: false, reason: (result && result.errMsg) || 'storage_rejected' };
      }
      return { ok: true };
    } catch (_err) {
      return { ok: false, reason: 'storage_error' };
    }
  }
}

function createDevStorageAdapter(): StorageAdapter {
  const store = typeof window !== 'undefined' ? window.localStorage : null;
  return {
    async load(): Promise<SaveData | null> {
      if (!store) return null;
      try {
        return parseSaveJson(store.getItem(SAVE_STORAGE_KEY));
      } catch (_err) {
        return null;
      }
    },
    async save(data: SaveData): Promise<SaveResult> {
      if (!store) return { ok: false, reason: 'dev_storage_unavailable' };
      try {
        store.setItem(SAVE_STORAGE_KEY, JSON.stringify(data));
        return { ok: true };
      } catch (_err) {
        return { ok: false, reason: 'dev_storage_error' };
      }
    },
  };
}

export function createStorageAdapter(isProdBuild: boolean = __MINITOOL_PROD__): StorageAdapter {
  if (__MINITOOL_PROD__) {
    return new XhsMiniToolStorageAdapter();
  }
  if (isProdBuild) {
    return new XhsMiniToolStorageAdapter();
  }
  return createDevStorageAdapter();
}
