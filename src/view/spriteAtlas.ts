export type SpriteKey =
  | 'hud_calendar'
  | 'upgrade_stone_mill'
  | 'upgrade_copper_tray'
  | 'upgrade_head_soy'
  | 'upgrade_arcade_fan'
  | 'cust_grandpa'
  | 'cust_auntie'
  | 'cust_office'
  | 'cust_student'
  | 'cust_girl'
  | 'cust_landlady'
  | 'cust_runner'
  | 'event_roach_crawl'
  | 'event_roach_fly'
  | 'chef_idle'
  | 'chef_cook'
  | 'chef_proud'
  | 'chef_sweat'
  | 'tool_scraper'
  | 'tray_empty'
  | 'tray_pouring'
  | 'tray_batter'
  | 'tray_burnt'
  | 'plate_empty'
  | 'plate_plain'
  | 'plate_sauced_scallion'
  | 'plate_sauced_nosc'
  | 'plate_egg_meat'
  | 'plate_meat_lettuce'
  | 'tool_batter'
  | 'tool_egg'
  | 'tool_meat'
  | 'tool_lettuce'
  | 'tool_scallion'
  | 'tool_sauce'
  | 'tool_slipper'
  | 'tool_trash'
  | 'decor_signboard'
  | 'fx_slap_burst';

export const SPRITE_PATHS: Record<SpriteKey, string> = {
  hud_calendar: './assets/sprites/hud_calendar.webp',
  upgrade_stone_mill: './assets/sprites/upgrade_stone_mill.webp',
  upgrade_copper_tray: './assets/sprites/upgrade_copper_tray.webp',
  upgrade_head_soy: './assets/sprites/upgrade_head_soy.webp',
  upgrade_arcade_fan: './assets/sprites/upgrade_arcade_fan.webp',
  cust_grandpa: './assets/sprites/cust_grandpa.webp',
  cust_auntie: './assets/sprites/cust_auntie.webp',
  cust_office: './assets/sprites/cust_office.webp',
  cust_student: './assets/sprites/cust_student.webp',
  cust_girl: './assets/sprites/cust_girl.webp',
  cust_landlady: './assets/sprites/cust_landlady.webp',
  cust_runner: './assets/sprites/cust_runner.webp',
  event_roach_crawl: './assets/sprites/event_roach_crawl.webp',
  event_roach_fly: './assets/sprites/event_roach_fly.webp',
  chef_idle: './assets/sprites/chef_idle.webp',
  chef_cook: './assets/sprites/chef_cook.webp',
  chef_proud: './assets/sprites/chef_proud.webp',
  chef_sweat: './assets/sprites/chef_sweat.webp',
  tool_scraper: './assets/sprites/tool_scraper.webp',
  tray_empty: './assets/sprites/tray_empty.webp',
  tray_pouring: './assets/sprites/tray_pouring.webp',
  tray_batter: './assets/sprites/tray_batter.webp',
  tray_burnt: './assets/sprites/tray_burnt.webp',
  plate_empty: './assets/sprites/plate_empty.webp',
  plate_plain: './assets/sprites/plate_plain.webp',
  plate_sauced_scallion: './assets/sprites/plate_sauced_scallion.webp',
  plate_sauced_nosc: './assets/sprites/plate_sauced_nosc.webp',
  plate_egg_meat: './assets/sprites/plate_egg_meat.webp',
  plate_meat_lettuce: './assets/sprites/plate_meat_lettuce.webp',
  tool_batter: './assets/sprites/tool_batter.webp',
  tool_egg: './assets/sprites/tool_egg.webp',
  tool_meat: './assets/sprites/tool_meat.webp',
  tool_lettuce: './assets/sprites/tool_lettuce.webp',
  tool_scallion: './assets/sprites/tool_scallion.webp',
  tool_sauce: './assets/sprites/tool_sauce.webp',
  tool_slipper: './assets/sprites/tool_slipper.webp',
  tool_trash: './assets/sprites/tool_trash.webp',
  decor_signboard: './assets/sprites/decor_signboard.webp',
  fx_slap_burst: './assets/sprites/fx_slap_burst.webp',
};

export class SpriteAtlas {
  private readonly images: Partial<Record<SpriteKey, HTMLImageElement>> = {};
  private started = false;

  preloadAll(): void {
    if (this.started || typeof Image === 'undefined') return;
    this.started = true;
    const keys = Object.keys(SPRITE_PATHS) as SpriteKey[];
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      const img = new Image();
      img.decoding = 'async';
      img.src = SPRITE_PATHS[key];
      this.images[key] = img;
    }
  }

  get(key: SpriteKey): HTMLImageElement | null {
    const img = this.images[key];
    if (!img || !img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
      return null;
    }
    return img;
  }
}

export function drawSpriteFit(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cx: number,
  cy: number,
  maxW: number,
  maxH: number,
  anchorY = 0.5
): { w: number; h: number; x: number; y: number } {
  const nw = img.naturalWidth || 1;
  const nh = img.naturalHeight || 1;
  const scale = Math.min(maxW / nw, maxH / nh);
  const w = nw * scale;
  const h = nh * scale;
  const x = cx - w * 0.5;
  const y = cy - h * anchorY;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, x, y, w, h);
  return { x, y, w, h };
}
