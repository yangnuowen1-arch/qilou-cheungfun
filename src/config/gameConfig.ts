import type { GameConfig, UpgradeDefinition, UpgradeId } from './types';

export const GAME_CONFIG: GameConfig = {
  dayDurationSec: 90,
  pourDurationSec: 0.8,
  steamRawEndSec: 3.0,
  steamPerfectEndSec: 6.5,
  steamPerfectEndUpgradedSec: 8.5,
  steamOvercookedEndSec: 9.0,
  steamOvercookedEndUpgradedSec: 11.0,
  overcookedPriceMultiplier: 0.6,
  headSoyPerfectBonus: 3,
  speedTipPatienceRatio: 0.6,
  speedTipCoins: 2,
  noScallionRate: 0.35,
  maxCustomers: 3,
  baseCustomerPatienceSec: 34,
  arcadeFanPatienceMultiplier: 1.2,
  customerSpawnMinSec: 3.6,
  customerSpawnMaxSec: 6.2,
  cockroachPatienceMultiplier: 2.5,
  cockroachTriggerDayTimeLeftSec: 45,
  cockroachCooldownSec: 22,
  runnerEscapeSec: 3.5,
  runnerPriceMultiplier: 2,
  runnerCooldownSec: 24,
  hygieneTipCoins: 4,
  wastePlateCost: 2,
  wasteDrawerCost: 1,
  rejectPatiencePenaltyRatio: 0.3,
  scrapeCommitThreshold: 0.85,
  day1TargetCoins: 60,
  day2TargetCoins: 95,
  dayTargetIncrement: 35,
  saveVersion: 1,
  recipes: [
    { id: 'egg', label: '蛋肠', mainToppings: ['egg'], basePrice: 10 },
    { id: 'meat', label: '肉肠', mainToppings: ['meat'], basePrice: 12 },
    { id: 'lettuce', label: '生菜肠', mainToppings: ['lettuce'], basePrice: 10 },
    { id: 'egg_meat', label: '蛋肉肠', mainToppings: ['egg', 'meat'], basePrice: 15 },
    { id: 'egg_lettuce', label: '蛋生菜肠', mainToppings: ['egg', 'lettuce'], basePrice: 13 },
    { id: 'meat_lettuce', label: '肉生菜肠', mainToppings: ['meat', 'lettuce'], basePrice: 14 },
  ],
  upgrades: [
    {
      id: 'arcade_fan',
      name: '骑楼大吊扇',
      shortDesc: '客人的耐心上限 +20%',
      cost: 30,
      cantoneseTag: '凉阵阵',
    },
    {
      id: 'copper_tray',
      name: '广式紫铜托盘',
      shortDesc: '完美蒸制窗口 +2秒',
      cost: 35,
      cantoneseTag: '唔易老',
    },
    {
      id: 'head_soy',
      name: '头抽老豉油',
      shortDesc: '完美拉肠每份 +3金币',
      cost: 40,
      cantoneseTag: '鲜到痹',
    },
    {
      id: 'stone_mill',
      name: '电动老石磨',
      shortDesc: '空抽屉自动秒灌米浆',
      cost: 45,
      cantoneseTag: '唔使等',
    },
  ],
  customerNames: ['阿明', '陈太', '仔仔', '林叔', '阿欣', '王姐', '肥仔强', '梁生'],
  lines: {
    orderNoScallion: [
      '「靓仔，{item}走青！」',
      '「唔该，{item}唔要葱！」',
      '「老细，{item}走青多谢！」',
    ],
    orderNormal: [
      '「靓仔，一份{item}！」',
      '「唔该，要{item}加葱！」',
      '「热辣辣{item}，唔该！」',
    ],
    urgent: [
      '「快啲啦赶地铁啊！」',
      '「好饿啦，仲未得咩？」',
      '「催一催啊老细！」',
    ],
    servePerfect: [
      '「热辣辣，好正！」',
      '「哇，滑嘟嘟超赞！」',
      '「正到痹！下次再来！」',
    ],
    serveOvercooked: [
      '「有少少老，将就啦。」',
      '「下次火候睇实啲！」',
    ],
    serveThankYou: ['「多谢晒！」', '「唔该老细！」'],
    runnerShout: [
      '「喂，几千万生意啊，稳阵啦！」',
      '「阿哥，阵间转返畀你！」',
    ],
    runnerCaught: [
      '「靓仔！未给钱啊！」',
      '「捉到你啦！双倍！」',
    ],
    runnerEscaped: [
      '「哎呀，走咗数添！」',
      '「畀佢溜走咗！」',
    ],
    missingSauce: '「冇豉油点食啊？」',
    noEmptyPlate: '「冇空碟啦！」',
    burnt: '「糊咗！」',
    wrongScallion: '「我都话走青咯！」',
    wrongToppings: '「唔系呢份啊！」',
    cockroachSpawn: '「哇！双马尾来啦！」',
    cockroachSlap: '「啪！+4 卫生小费」',
    angryLeave: '「咁慢唔等啦！」',
    drawerBusyHint: '「呢格仲蒸紧！」',
    drawerRawHint: '「未熟啊，再蒸下！」',
    batterFirstHint: '「先落米浆再加料！」',
    duplicateToppingHint: '「呢份料加咗啦！」',
    noPlatedPlateHint: '「先刮肠仔上碟！」',
    needSlipperHint: '「拎起人字拖拍佢！」',
  },
};

export function getDayTarget(day: number): number {
  if (day <= 1) return GAME_CONFIG.day1TargetCoins;
  if (day === 2) return GAME_CONFIG.day2TargetCoins;
  return GAME_CONFIG.day2TargetCoins + (day - 2) * GAME_CONFIG.dayTargetIncrement;
}

export function getUpgradeDefinition(id: UpgradeId): UpgradeDefinition {
  for (let i = 0; i < GAME_CONFIG.upgrades.length; i += 1) {
    if (GAME_CONFIG.upgrades[i].id === id) {
      return GAME_CONFIG.upgrades[i];
    }
  }
  return GAME_CONFIG.upgrades[0];
}
