// Canonical specifications for Universal Racing 2
// 10 vehicle categories, 25 circuits (28 layouts), 10 tire compounds, GeneralEngines (15) + RealEngines
import { REAL_ENGINE_SPECS, evaluateCustomVeCurve } from './RealEngines.js';

export const ENGINE_CATEGORIES = [
  { id: 'general', name: 'GeneralEngines', label: '汎用エンジン', desc: '気筒配列別の汎用ベースエンジン' },
  { id: 'real', name: 'RealEngines', label: '実在エンジン', desc: '実在する名機エンジンの特性・サウンドを再現' },
];

export const VEHICLE_CATEGORIES = [
  {
    id: 'kei',
    name: '軽自動車',
    en: 'Kei Car',
    baseMass: 780,
    wheelbase: 2.38,
    trackWidth: 1.32,
    cgHeight: 0.56,
    baseDragArea: 0.72,
    baseDownforce: 0.05,
    maxDownforceSetting: 40,
    defaultLayout: 'front',
    defaultDrivetrain: 'FF',
    defaultEngine: 'I3',
    fuelCapacityL: 30,
  },
  {
    id: 'compact',
    name: 'コンパクトカー',
    en: 'Compact',
    baseMass: 1060,
    wheelbase: 2.52,
    trackWidth: 1.48,
    cgHeight: 0.52,
    baseDragArea: 0.68,
    baseDownforce: 0.12,
    maxDownforceSetting: 70,
    defaultLayout: 'front',
    defaultDrivetrain: 'FF',
    defaultEngine: 'I4',
    fuelCapacityL: 42,
  },
  {
    id: 'sedan',
    name: 'セダン',
    en: 'Sedan',
    baseMass: 1480,
    wheelbase: 2.78,
    trackWidth: 1.58,
    cgHeight: 0.51,
    baseDragArea: 0.66,
    baseDownforce: 0.18,
    maxDownforceSetting: 100,
    defaultLayout: 'front',
    defaultDrivetrain: 'RWD',
    defaultEngine: 'I6',
    fuelCapacityL: 58,
  },
  {
    id: 'suv',
    name: 'SUV',
    en: 'SUV',
    baseMass: 1960,
    wheelbase: 2.86,
    trackWidth: 1.68,
    cgHeight: 0.74,
    baseDragArea: 0.94,
    baseDownforce: 0.08,
    maxDownforceSetting: 60,
    defaultLayout: 'front',
    defaultDrivetrain: '4WD',
    defaultEngine: 'V6',
    fuelCapacityL: 75,
  },
  {
    id: 'coupe',
    name: 'クーペ',
    en: 'Coupe',
    baseMass: 1360,
    wheelbase: 2.66,
    trackWidth: 1.58,
    cgHeight: 0.46,
    baseDragArea: 0.62,
    baseDownforce: 0.24,
    maxDownforceSetting: 140,
    defaultLayout: 'front',
    defaultDrivetrain: 'RWD',
    defaultEngine: 'I6',
    fuelCapacityL: 55,
  },
  {
    id: 'sports',
    name: 'スポーツカー',
    en: 'Sports Car',
    baseMass: 1280,
    wheelbase: 2.62,
    trackWidth: 1.64,
    cgHeight: 0.42,
    baseDragArea: 0.60,
    baseDownforce: 0.42,
    maxDownforceSetting: 220,
    defaultLayout: 'middle',
    defaultDrivetrain: 'RWD',
    defaultEngine: 'V8',
    fuelCapacityL: 68,
  },
  {
    id: 'gt3',
    name: 'GT3',
    en: 'GT3 Race Car',
    baseMass: 1245,
    wheelbase: 2.70,
    trackWidth: 1.72,
    cgHeight: 0.37,
    baseDragArea: 0.74,
    baseDownforce: 1.15,
    maxDownforceSetting: 520,
    defaultLayout: 'middle',
    defaultDrivetrain: 'RWD',
    defaultEngine: 'V10',
    fuelCapacityL: 105,
  },
  {
    id: 'prototype',
    name: 'プロトタイプ',
    en: 'Le Mans Prototype',
    baseMass: 930,
    wheelbase: 2.95,
    trackWidth: 1.74,
    cgHeight: 0.31,
    baseDragArea: 0.68,
    baseDownforce: 2.1,
    maxDownforceSetting: 950,
    defaultLayout: 'middle',
    defaultDrivetrain: 'RWD',
    defaultEngine: 'R4',
    fuelCapacityL: 75,
  },
  {
    id: 'formula',
    name: 'フォーミュラカー',
    en: 'Formula Car',
    baseMass: 760,
    wheelbase: 3.15,
    trackWidth: 1.82,
    cgHeight: 0.27,
    baseDragArea: 0.86,
    baseDownforce: 3.2,
    maxDownforceSetting: 1450,
    defaultLayout: 'middle',
    defaultDrivetrain: 'RWD',
    defaultEngine: 'V10',
    fuelCapacityL: 110,
  },
  {
    id: 'fancar',
    name: 'X2014 ファンカー',
    en: 'X2014 Fan Car',
    baseMass: 545,
    wheelbase: 3.12,
    trackWidth: 1.88,
    cgHeight: 0.24,
    baseDragArea: 0.36,
    baseDownforce: 4.0,
    fanSuctionN: 16500, // Active rear suction fan: speed-independent ground-effect downforce (~1,680 kgf peak, zero aero drag)
    brakeTorquePerKg: 7.5, // Carbon-ceramic high-downforce braking system
    maxDownforceSetting: 1800,
    defaultLayout: 'middle',
    defaultDrivetrain: 'RWD',
    defaultEngine: 'V10',
    fuelCapacityL: 100,
  },
];

export const WHEEL_DESIGNS = [
  { id: 'spoke5', name: '5スポーク スポーツ', spokes: 5 },
  { id: 'spoke10', name: '10スポーク ツーリング', spokes: 10 },
  { id: 'mesh', name: 'レーシングメッシュ', spokes: 12 },
  { id: 'deepdish', name: 'ディープリム 6本', spokes: 6 },
  { id: 'aerodisc', name: 'エアロターボファン', spokes: 16 },
];

export const BODY_COLOR_PRESETS = [
  { name: 'Rosso Corsa', hex: '#d41c2c' },
  { name: 'Championship White', hex: '#f2f4f7' },
  { name: 'Bayside Blue', hex: '#1462d6' },
  { name: 'British Racing Green', hex: '#0d4a31' },
  { name: 'Sunburst Yellow', hex: '#f2b705' },
  { name: 'Papaya Orange', hex: '#f26518' },
  { name: 'Gunmetal Grey', hex: '#434b56' },
  { name: 'Obsidian Black', hex: '#181c22' },
  { name: 'Midnight Purple', hex: '#4c1e6e' },
  { name: 'Silver Arrow', hex: '#bcc6d4' },
];

// 10 Tire Compounds
export const TIRE_TYPES = [
  { id: 'CH', code: 'CH', group: 'コンフォート', name: 'コンフォート・ハード', grip: 0.86, optTempMin: 50, optTempMax: 80, wearRate: 0.45, wetGrip: 0.68, heatRate: 0.7 },
  { id: 'CM', code: 'CM', group: 'コンフォート', name: 'コンフォート・ミディアム', grip: 0.93, optTempMin: 55, optTempMax: 85, wearRate: 0.62, wetGrip: 0.66, heatRate: 0.8 },
  { id: 'CS', code: 'CS', group: 'コンフォート', name: 'コンフォート・ソフト', grip: 1.00, optTempMin: 60, optTempMax: 90, wearRate: 0.82, wetGrip: 0.64, heatRate: 0.9 },

  { id: 'SH', code: 'SH', group: 'スポーツ', name: 'スポーツ・ハード', grip: 1.12, optTempMin: 65, optTempMax: 95, wearRate: 0.78, wetGrip: 0.62, heatRate: 0.95 },
  { id: 'SM', code: 'SM', group: 'スポーツ', name: 'スポーツ・ミディアム', grip: 1.21, optTempMin: 70, optTempMax: 100, wearRate: 1.00, wetGrip: 0.58, heatRate: 1.05 },
  { id: 'SS', code: 'SS', group: 'スポーツ', name: 'スポーツ・ソフト', grip: 1.31, optTempMin: 72, optTempMax: 104, wearRate: 1.32, wetGrip: 0.54, heatRate: 1.18 },

  { id: 'RH', code: 'RH', group: 'レーシング', name: 'レーシング・ハード', grip: 1.46, optTempMin: 78, optTempMax: 112, wearRate: 1.15, wetGrip: 0.36, heatRate: 1.10 },
  { id: 'RM', code: 'RM', group: 'レーシング', name: 'レーシング・ミディアム', grip: 1.60, optTempMin: 80, optTempMax: 115, wearRate: 1.55, wetGrip: 0.33, heatRate: 1.25 },
  { id: 'RS', code: 'RS', group: 'レーシング', name: 'レーシング・ソフト', grip: 1.75, optTempMin: 82, optTempMax: 118, wearRate: 2.15, wetGrip: 0.30, heatRate: 1.40 },
  { id: 'RW', code: 'RW', group: 'レーシング', name: 'レーシング・レイン', grip: 1.18, optTempMin: 45, optTempMax: 78, wearRate: 1.65, wetGrip: 1.36, heatRate: 1.55 },
];

// Displacement per cylinder hierarchy (larger per-cylinder displacement => lower-revving, higher low-end torque):
// Inline (500cc) === Flat (500cc) < Rotary (654cc) < V (750cc) < W (900cc)
export const ENGINE_FAMILY_DISPLACEMENT_CC = {
  inline: 500,
  flat: 500,
  rotary: 654,
  v: 750,
  w: 900,
};

export const ASPIRATION_TYPES = [
  { id: 'NA', name: 'NA（自然吸気）', short: 'NA', desc: 'ラグゼロの鋭いレスポンスと澄んだ高回転サウンド' },
  { id: 'TB', name: 'TB（ターボ）', short: 'TB', desc: '排気エネルギー過給による高ブースト＆圧倒的パワー' },
  { id: 'SC', name: 'SC（スーパーチャージャー）', short: 'SC', desc: 'クランク直結でラグゼロ・低回転から極太トルク' },
];

export const DISP_PER_CYL_MIN = 200;
export const DISP_PER_CYL_MAX = 1200;

export const CHARGER_COUNTS = [
  { count: 1, name: 'シングル (1基)', short: '×1', desc: '単基構成・標準レスポンス' },
  { count: 2, name: 'ツイン (2基)', short: '×2', desc: 'レスポンス・過給効率アップ' },
  { count: 3, name: 'トリプル (3基)', short: '×3', desc: '多段並列過給・全域パワー強化' },
  { count: 4, name: 'クワッド (4基)', short: '×4', desc: '4基並列・極限の立ち上がりと高回転出力' },
];

export const TURBO_TYPES = [
  {
    id: 'low',
    name: '低回転型ターボ',
    short: 'LOW',
    maxBoostBar: 1.2,
    defaultBoostBar: 0.85,
    spoolStartFrac: 0.10,
    fullBoostFrac: 0.28,
    topEndDecayStart: 0.68,
    topEndRetain: 0.72,
    spoolUpRate: 7.8,
    spoolDownRate: 6.5,
    desc: '小型タービンで低中速から鋭く加給（最大 1.20 bar）',
  },
  {
    id: 'mid',
    name: '中回転型ターボ',
    short: 'MID',
    maxBoostBar: 2.0,
    defaultBoostBar: 1.35,
    spoolStartFrac: 0.20,
    fullBoostFrac: 0.46,
    topEndDecayStart: 0.84,
    topEndRetain: 0.88,
    spoolUpRate: 4.8,
    spoolDownRate: 5.2,
    desc: '扱いやすさと高出力の万能バランス型（最大 2.00 bar）',
  },
  {
    id: 'high',
    name: '高回転型ターボ',
    short: 'HIGH',
    maxBoostBar: 3.0,
    defaultBoostBar: 2.00,
    spoolStartFrac: 0.34,
    fullBoostFrac: 0.66,
    topEndDecayStart: 0.96,
    topEndRetain: 1.00,
    spoolUpRate: 2.8,
    spoolDownRate: 4.5,
    desc: '大型タービンで高回転域に爆発的パワー（最大 3.00 bar）',
  },
  {
    id: 'ultra_high',
    name: '超高回転型ターボ',
    short: 'ULTRA',
    maxBoostBar: 10.0,
    defaultBoostBar: 4.50,
    spoolStartFrac: 0.46,
    fullBoostFrac: 0.78,
    topEndDecayStart: 0.99,
    topEndRetain: 1.00,
    spoolUpRate: 1.85,
    spoolDownRate: 3.8,
    desc: '超巨大タービンで高回転域に異次元の過給（最大 10.00 bar）',
  },
];

export const SUPERCHARGER_SPEC = {
  maxBoostBar: 1.5,
  defaultBoostBar: 0.95,
  idleBoostRatio: 0.80,
  fullBoostFrac: 0.32,
  parasiticStartFrac: 0.72,
  topEndRetain: 0.86,
  spoolUpRate: 28.0,
  spoolDownRate: 24.0,
};

// GeneralEngines: 15 General Engine Architectures
// Strictly ordered so larger per-cylinder displacement => lower maxRevLimit & lower-RPM torque peak!
// 500cc (Inline/Flat: 12,000–14,000 rpm) > 654cc (Rotary: 11,000–11,500 rpm) > 750cc (V: 9,000–9,800 rpm) > 900cc (W: 7,000–7,200 rpm) > 1,786cc (I14 Ultra-Low-RPM Monster: 150 rpm)
function normalizeEngineSpec(eng, defaultCategory = 'general') {
  const dispPerCyl = eng.dispPerCyl ?? ENGINE_FAMILY_DISPLACEMENT_CC[eng.family];
  const totalDispCC = eng.totalDispCC ?? Math.round(dispPerCyl * eng.cylinders);
  // Torque ceiling (kgf·m) scales cleanly with family per-cylinder displacement & cylinder count
  const maxTorqueLimit = eng.maxTorqueLimit ?? Math.round((totalDispCC / 1000) * 16.5 * (eng.torqueFactor ?? 1.0));
  const minTorqueLimit = eng.minTorqueLimit ?? Math.max(8, Math.round(maxTorqueLimit * 0.25));
  const defaultTorque = eng.defaultTorque ?? Math.round(maxTorqueLimit * 0.68);
  return {
    category: defaultCategory,
    idleRpm: 1000,
    minRevLimit: 5000,
    revLimitStep: 100,
    torqueStep: 1,
    minDispPerCyl: DISP_PER_CYL_MIN,
    maxDispPerCyl: DISP_PER_CYL_MAX,
    gearRatioScale: 1.0,
    ...eng,
    dispPerCyl,
    totalDispCC,
    minTorqueLimit,
    maxTorqueLimit,
    defaultTorque,
  };
}

export const GENERAL_ENGINE_TYPES = [
  { id: 'I3', name: '直列3気筒', family: 'inline', cylinders: 3, maxRevLimit: 12000, defaultRevLimit: 9200, naPeakTorqueFrac: 0.76, torqueFactor: 1.0 },
  { id: 'I4', name: '直列4気筒', family: 'inline', cylinders: 4, maxRevLimit: 13000, defaultRevLimit: 9800, naPeakTorqueFrac: 0.77, torqueFactor: 1.0 },
  { id: 'I6', name: '直列6気筒', family: 'inline', cylinders: 6, maxRevLimit: 14000, defaultRevLimit: 10500, naPeakTorqueFrac: 0.78, torqueFactor: 1.0 },
  {
    id: 'I14',
    name: '直列14気筒 (25L・超低回転)',
    family: 'inline',
    cylinders: 14,
    dispPerCyl: 1786,
    totalDispCC: 25000,
    minDispPerCyl: 1000,
    maxDispPerCyl: 2500,
    idleRpm: 20,
    minRevLimit: 80,
    defaultRevLimit: 110,
    maxRevLimit: 150,
    revLimitStep: 5,
    naPeakTorqueFrac: 0.875,
    torqueFactor: 1.0,
    minTorqueLimit: 100000,
    defaultTorque: 793770, // Produces exact 110,000 PS @ 100 rpm on NA dyno curve
    maxTorqueLimit: 1200000,
    torqueStep: 5000,
    gearRatioScale: 0.012, // Built-in ~83:1 step-up coupling so 100 rpm drives road/track speeds cleanly
  },

  { id: 'F4', name: '水平対向4気筒', family: 'flat', cylinders: 4, maxRevLimit: 13000, defaultRevLimit: 9600, naPeakTorqueFrac: 0.76, torqueFactor: 1.0 },
  { id: 'F6', name: '水平対向6気筒', family: 'flat', cylinders: 6, maxRevLimit: 14000, defaultRevLimit: 10500, naPeakTorqueFrac: 0.78, torqueFactor: 1.0 },

  { id: 'R2', name: '2ローター ロータリー', family: 'rotary', cylinders: 2, maxRevLimit: 11000, defaultRevLimit: 9000, naPeakTorqueFrac: 0.70, torqueFactor: 1.15 },
  { id: 'R4', name: '4ローター ロータリー', family: 'rotary', cylinders: 4, maxRevLimit: 11500, defaultRevLimit: 9500, naPeakTorqueFrac: 0.71, torqueFactor: 1.25 },

  { id: 'V6', name: 'V型6気筒', family: 'v', cylinders: 6, maxRevLimit: 9000, defaultRevLimit: 7600, naPeakTorqueFrac: 0.59, torqueFactor: 1.0 },
  { id: 'V8', name: 'V型8気筒', family: 'v', cylinders: 8, maxRevLimit: 9200, defaultRevLimit: 7800, naPeakTorqueFrac: 0.58, torqueFactor: 1.0 },
  { id: 'V10', name: 'V型10気筒', family: 'v', cylinders: 10, maxRevLimit: 9600, defaultRevLimit: 8200, naPeakTorqueFrac: 0.60, torqueFactor: 1.0 },
  { id: 'V12', name: 'V型12気筒', family: 'v', cylinders: 12, maxRevLimit: 9800, defaultRevLimit: 8400, naPeakTorqueFrac: 0.61, torqueFactor: 1.0 },
  { id: 'V16', name: 'V型16気筒', family: 'v', cylinders: 16, maxRevLimit: 9400, defaultRevLimit: 8000, naPeakTorqueFrac: 0.57, torqueFactor: 1.0 },

  { id: 'W16', name: 'W型16気筒', family: 'w', cylinders: 16, maxRevLimit: 7200, defaultRevLimit: 6200, naPeakTorqueFrac: 0.46, torqueFactor: 1.0 },
  { id: 'W24', name: 'W型24気筒', family: 'w', cylinders: 24, maxRevLimit: 7000, defaultRevLimit: 6000, naPeakTorqueFrac: 0.44, torqueFactor: 1.0 },
].map((eng) => normalizeEngineSpec(eng, 'general'));

export const REAL_ENGINE_TYPES = REAL_ENGINE_SPECS.map((eng) => normalizeEngineSpec(eng, 'real'));

export const ENGINE_TYPES = [...GENERAL_ENGINE_TYPES, ...REAL_ENGINE_TYPES];

export const ENGINE_LAYOUTS = [
  { id: 'front', name: 'フロント (F)', frontWeightRatio: 0.56, desc: '安定したフロント荷重・直進性重視' },
  { id: 'middle', name: 'ミドル (M)', frontWeightRatio: 0.45, desc: '低ヨー慣性・鋭い回頭性とバランス' },
  { id: 'rear', name: 'リア (R)', frontWeightRatio: 0.37, desc: '強力なリアトラクションと立ち上がり' },
];

export const DRIVETRAINS = [
  { id: 'FF', name: 'FF (前輪駆動)', frontDriveRatio: 1.0 },
  { id: 'RWD', name: 'FR / MR / RR (後輪駆動)', frontDriveRatio: 0.0 },
  { id: '4WD', name: '4WD (四輪駆動)', frontDriveRatio: 0.38 },
];

export const TRANSMISSION_TYPES = [
  {
    id: 'SCT',
    name: 'SCT（シングルクラッチ）',
    short: 'SCT',
    shiftCutDuration: 0.22,
    downshiftCutDuration: 0.18,
    shiftClutchMin: 0.0,
    shiftThrottleRetain: 0.0,
    supportsManual: true,
    desc: '単板クラッチ式。変速時に明確な駆動抜け・変速ラグが発生（AT/MT選択可）',
  },
  {
    id: 'DCT',
    name: 'DCT（デュアルクラッチ）',
    short: 'DCT',
    shiftCutDuration: 0.035,
    downshiftCutDuration: 0.035,
    shiftClutchMin: 0.65,
    shiftThrottleRetain: 0.55,
    supportsManual: true,
    desc: '2系統クラッチで次段を先読み。電光石火のシームレス変速（AT/MT選択可）',
  },
  {
    id: 'CVT',
    name: 'CVT（無段変速機）',
    short: 'CVT',
    shiftCutDuration: 0.0,
    downshiftCutDuration: 0.0,
    shiftClutchMin: 1.0,
    shiftThrottleRetain: 1.0,
    minRatio: 0.18,
    maxRatio: 3.45,
    supportsManual: false,
    desc: '変速ショック・ラグゼロの無段変速。全開時は最高出力回転数付近を維持',
  },
];

export const TCS_LEVELS = [
  { level: 0, label: 'OFF', short: '介入なし' },
  { level: 1, label: 'LV.1', short: '弱 / スポーツ' },
  { level: 2, label: 'LV.2', short: '標準 / トラック' },
  { level: 3, label: 'LV.3', short: '中 / 安定' },
  { level: 4, label: 'LV.4', short: '強 / 雨天向き' },
  { level: 5, label: 'LV.5', short: '最大介入' },
];

export const WEATHER_PRESETS = [
  { id: 'sunny', name: '晴天 (DRY)', icon: '☀', airTempC: 24, trackTempC: 35, surfaceMu: 1.0, wetness: 0.0, fogDensity: 0.0005, skyTop: 0x1d5ec4, skyBottom: 0x9bc7f5, ambient: 0.72 },
  { id: 'cloudy', name: '曇天 (DRY)', icon: '☁', airTempC: 19, trackTempC: 24, surfaceMu: 0.96, wetness: 0.05, fogDensity: 0.0011, skyTop: 0x4b5b70, skyBottom: 0x9aa6b5, ambient: 0.58 },
  { id: 'light_rain', name: '小雨 (DAMP)', icon: '🌦', airTempC: 16, trackTempC: 19, surfaceMu: 0.78, wetness: 0.48, fogDensity: 0.0018, skyTop: 0x323f52, skyBottom: 0x6f7c8c, ambient: 0.48 },
  { id: 'heavy_rain', name: '雨天 (WET)', icon: '🌧', airTempC: 13, trackTempC: 15, surfaceMu: 0.58, wetness: 0.92, fogDensity: 0.0028, skyTop: 0x1e2736, skyBottom: 0x4a5566, ambient: 0.38 },
];

// 24 Venues / 27 Layouts
export const CIRCUITS = [
  {
    id: 'suzuka',
    name: '鈴鹿サーキット',
    en: 'Suzuka International Racing Course',
    country: 'JAPAN',
    feature: '立体交差',
    layouts: [
      { id: 'suzuka_full', name: '国際レーシングコース', lengthM: 5807, elevationM: 40.4, corners: 18, description: '世界でも珍しい8の字立体交差（オーバーパス／アンダーパス）を持つテクニカルコース。S字・デグナー・130Rなど多彩なコーナーが連続。' },
    ],
  },
  {
    id: 'fuji',
    name: '富士スピードウェイ',
    en: 'Fuji Speedway',
    country: 'JAPAN',
    feature: '超ロングストレート',
    layouts: [
      { id: 'fuji_gp', name: 'レーシングコース', lengthM: 4563, elevationM: 35.8, corners: 16, description: '約1.5kmの超高速メインストレートと、高低差のあるテクニカルな第3セクターが融合。最高速と空力バランスが試される。' },
    ],
  },
  {
    id: 'tsukuba',
    name: '筑波サーキット',
    en: 'Tsukuba Circuit',
    country: 'JAPAN',
    feature: 'タイムアタック聖地',
    layouts: [
      { id: 'tsukuba_tc2000', name: 'TC2000', lengthM: 2045, elevationM: 4.5, corners: 8, description: 'コンパクトでフラットなレイアウト。ヘアピンからの立ち上がりトラクションと最終高速コーナーのバランスがタイムを左右。' },
    ],
  },
  {
    id: 'autopolis',
    name: 'オートポリス',
    en: 'Autopolis International Racing Course',
    country: 'JAPAN',
    feature: '激しいアップダウン',
    layouts: [
      { id: 'autopolis_full', name: 'インターナショナルコース', lengthM: 4674, elevationM: 52.0, corners: 18, description: '阿蘇外輪山に位置する山岳サーキット。最大10%の上り勾配と連続複合コーナーがタイヤとサスペンションを酷使する。' },
    ],
  },
  {
    id: 'nurburgring',
    name: 'ニュルブルクリンク',
    en: 'Nürburgring',
    country: 'GERMANY',
    feature: '3レイアウト収録',
    layouts: [
      { id: 'nur_nordschleife', name: '北コース (Nordschleife)', lengthM: 20832, elevationM: 300.0, corners: 73, description: '「緑の地獄」と呼ばれる全長20.8kmの伝説的コース。300mの標高差、カルーセル、ジャンプスポットなど過酷な路面変化。' },
      { id: 'nur_gp', name: 'GPコース (GP-Strecke)', lengthM: 5148, elevationM: 56.0, corners: 15, description: '近代的なF1仕様のGPレイアウト。1コーナーのハードブレーキングからアップダウンを伴う中高速区間へ続く。' },
      { id: 'nur_24h', name: '24hコース (24h Combined)', lengthM: 25378, elevationM: 300.0, corners: 89, description: 'GPコースと北コースを連結した耐久レース仕様の全長25.3kmフルレイアウト。' },
    ],
  },
  {
    id: 'spa',
    name: 'スパ・フランコルシャン',
    en: 'Circuit de Spa-Francorchamps',
    country: 'BELGIUM',
    feature: 'オールージュ',
    layouts: [
      { id: 'spa_gp', name: 'GPレイアウト', lengthM: 7004, elevationM: 102.2, corners: 19, description: 'アルデンヌの森を切り拓く高速サーキット。急勾配のオールージュ〜ラディオンやプーオンなど圧倒的な高低差と高速コーナーが魅力。' },
    ],
  },
  {
    id: 'sarthe',
    name: 'サルト・サーキット',
    en: 'Circuit de la Sarthe (Le Mans)',
    country: 'FRANCE',
    feature: '超高速耐久コース',
    layouts: [
      { id: 'sarthe_24h', name: '24時間レイアウト', lengthM: 13626, elevationM: 37.0, corners: 38, description: 'ユノディエール直線とシケイン、ポルシェカーブを擁する世界最高峰の超高速耐久サーキット。' },
    ],
  },
  {
    id: 'interlagos',
    name: 'インテルラゴス・サーキット',
    en: 'Autódromo José Carlos Pace',
    country: 'BRAZIL',
    feature: '反時計回り・起伏',
    layouts: [
      { id: 'interlagos_gp', name: 'GPレイアウト', lengthM: 4309, elevationM: 43.0, corners: 15, description: 'エス・ド・セナの下りS字からインフィールドの連続中低速コーナー、そして長い全開登りストレートへと駆け上がる反時計回りコース。' },
    ],
  },
  {
    id: 'monza',
    name: 'モンツァ・サーキット',
    en: 'Autodromo Nazionale Monza',
    country: 'ITALY',
    feature: 'スピードの殿堂',
    layouts: [
      { id: 'monza_gp', name: 'GPレイアウト', lengthM: 5793, elevationM: 12.8, corners: 11, description: '「スピードの殿堂」。ローダウンフォース設定での340km/h級ストレートとシケインの強烈なブレーキングが醍醐味。' },
    ],
  },
  {
    id: 'brands_hatch',
    name: 'ブランズハッチ',
    en: 'Brands Hatch',
    country: 'UK',
    feature: 'パドックヒルベンド',
    layouts: [
      { id: 'brands_gp', name: 'GPレイアウト', lengthM: 3916, elevationM: 35.0, corners: 9, description: '1コーナーの急降下パドックヒルベンドから森の中の高速セクションへ抜ける英国伝統のアップダウンコース。' },
    ],
  },
  {
    id: 'silverstone',
    name: 'シルバーストン',
    en: 'Silverstone Circuit',
    country: 'UK',
    feature: '超高速S字連続',
    layouts: [
      { id: 'silverstone_gp', name: 'GPレイアウト', lengthM: 5891, elevationM: 11.3, corners: 18, description: 'コプス、マゴッツ〜ベケッツ〜チャペルへと続く世界屈指の高速切り返しセクションでダウンフォース性能が試される。' },
    ],
  },
  {
    id: 'catalunya',
    name: 'カタルーニャ・サーキット',
    en: 'Circuit de Barcelona-Catalunya',
    country: 'SPAIN',
    feature: '総合テストコース',
    layouts: [
      { id: 'catalunya_gp', name: 'GPレイアウト', lengthM: 4657, elevationM: 29.6, corners: 14, description: '高速・中速・低速コーナーと長いストレートが均等に配置され、マシンの総合的な空力・足回りバランス評価に最適。' },
    ],
  },
  {
    id: 'laguna_seca',
    name: 'ラグナ・セカ',
    en: 'WeatherTech Raceway Laguna Seca',
    country: 'USA',
    feature: 'コークスクリュー',
    layouts: [
      { id: 'laguna_full', name: 'フルコース', lengthM: 3602, elevationM: 55.0, corners: 11, description: '高低差18mを一気に駆け下りる名物「コークスクリュー」をはじめ、丘陵地形を活かしたダイナミックな中低速コース。' },
    ],
  },
  {
    id: 'red_bull_ring',
    name: 'レッドブル・リンク',
    en: 'Red Bull Ring',
    country: 'AUSTRIA',
    feature: '急勾配の高速コース',
    layouts: [
      { id: 'rbr_gp', name: 'GPレイアウト', lengthM: 4318, elevationM: 63.5, corners: 10, description: 'アルプスの麓に広がる激しいアップダウンとハードブレーキング、高速2連続左コーナーが特徴のハイスピードコース。' },
    ],
  },
  {
    id: 'watkins_glen',
    name: 'ワトキンス・グレン',
    en: 'Watkins Glen International',
    country: 'USA',
    feature: '高速S字・ブーツ',
    layouts: [
      { id: 'watkins_glen_gp', name: 'フルコース (Boot)', lengthM: 5448, elevationM: 37.6, corners: 11, description: 'ニューヨーク州の丘陵を駆け抜けるアメリカ伝統の高速サーキット。全開で登るエセズからバックストレート、ザ・ブーツへと続く流れるようなレイアウト。' },
    ],
  },
  {
    id: 'bathurst',
    name: 'マウント・パノラマ',
    en: 'Mount Panorama Circuit (Bathurst)',
    country: 'AUSTRALIA',
    feature: '標高差174mの公道山岳',
    layouts: [
      { id: 'bathurst_gp', name: 'バサースト', lengthM: 6197, elevationM: 173.5, corners: 23, description: '標高差174mを一気に駆け上がり、壁に囲まれたスカイライン〜ディッパーを急降下してコンロッドストレートへ抜ける世界屈指の公道山岳コース。' },
    ],
  },
  {
    id: 'road_atlanta',
    name: 'ミシュラン・レースウェイ',
    en: 'Michelin Raceway Road Atlanta',
    country: 'USA',
    feature: '下りS字＆高速最終',
    layouts: [
      { id: 'road_atlanta_gp', name: 'ロード・アトランタ', lengthM: 4090, elevationM: 35.7, corners: 12, description: 'プチ・ル・マン開催地として知られるジョージア州の高速サーキット。ブラインドの1コーナーから連続下りS字、豪快に駆け下りる最終コーナーが圧巻。' },
    ],
  },
  {
    id: 'yas_marina',
    name: 'ヤス・マリーナ・サーキット',
    en: 'Yas Marina Circuit',
    country: 'UAE',
    feature: '2本の超ロング直線',
    layouts: [
      { id: 'yas_marina_gp', name: 'GPレイアウト', lengthM: 5294, elevationM: 6.5, corners: 16, description: 'アブダビの人工島に築かれた近代的F1サーキット。ヘアピンからのロングストレートと高速バンク左コーナー、テクニカルなマリーナ区間が融合。' },
    ],
  },
  {
    id: 'montreal',
    name: 'ジル・ヴィルヌーヴ・サーキット',
    en: 'Circuit Gilles-Villeneuve',
    country: 'CANADA',
    feature: 'チャンピオンズウォール',
    layouts: [
      { id: 'montreal_gp', name: 'GPレイアウト', lengthM: 4364, elevationM: 8.3, corners: 14, description: 'モントリオールのノートルダム島に設営されるストップ＆ゴー高速コース。連続シケインと最終コーナーの「チャンピオンズウォール」が名物。' },
    ],
  },
  {
    id: 'sugo',
    name: 'スポーツランドSUGO',
    en: 'Sportsland SUGO',
    country: 'JAPAN',
    feature: '勾配10%の最終コーナー',
    layouts: [
      { id: 'sugo_gp', name: 'インターナショナルレーシングコース', lengthM: 3583, elevationM: 77.9, corners: 12, description: '宮城県の山間に広がる「魔物が棲む」テクニカルサーキット。激しい高低差とハイスピードS字、最大10%の上り勾配となる名物最終コーナーが特徴。' },
    ],
  },
  {
    id: 'okayama',
    name: '岡山国際サーキット',
    en: 'Okayama International Circuit',
    country: 'JAPAN',
    feature: '中低速テクニカル',
    layouts: [
      { id: 'okayama_gp', name: 'レーシングコース', lengthM: 3699, elevationM: 25.3, corners: 13, description: 'かつてF1パシフィックGPも開催されたテクニカルコース。アトウッドカーブからのバックストレートとヘアピン、リボルバー〜パイパーの複合区間が鍵。' },
    ],
  },
  {
    id: 'willow_springs',
    name: 'ウィロースプリングス',
    en: 'Willow Springs International Raceway',
    country: 'USA',
    feature: '砂漠の超高速コース',
    layouts: [
      { id: 'willow_springs_gp', name: 'ビッグウィロー', lengthM: 3946, elevationM: 46.2, corners: 9, description: '「西部最速のコース」と称されるカリフォルニア砂漠の名門サーキット。超高速のTurn 2・Turn 8・最終Turn 9で度胸と空力バランスが試される。' },
    ],
  },
  {
    id: 'motegi',
    name: 'モビリティリゾートもてぎ',
    en: 'Mobility Resort Motegi',
    country: 'JAPAN',
    feature: '強烈ストップ＆ゴー',
    layouts: [
      { id: 'motegi_road', name: 'ロードコース', lengthM: 4813, elevationM: 28.5, corners: 14, description: '栃木県の森に囲まれた世界基準のロードコース。複数のストレートとハードブレーキングコーナーが連続し、ブレーキ性能と立ち上がりトラクションが勝負を分ける。' },
    ],
  },
  {
    id: 'daytona',
    name: 'デイトナ・スピードウェイ',
    en: 'Daytona International Speedway',
    country: 'USA',
    feature: '2レイアウト収録',
    layouts: [
      { id: 'daytona_road', name: 'ロードコース (24h)', lengthM: 5762, elevationM: 4.3, corners: 12, description: 'デイトナ24時間耐久レース仕様の複合コース。フラットなテクニカル・インフィールドから最大31°バンクの高速オーバル区間とル・マンシケイン（バスストップ）へ飛び込む迫力のレイアウト。' },
      { id: 'daytona_oval', name: 'オーバル (Tri-Oval)', lengthM: 4018, elevationM: 4.2, corners: 4, description: 'デイトナ500の舞台となる全長2.5マイルの超高速トライオーバル。コーナー最大31°・フロント18°の急バンクを全開で駆け抜ける超高速バトルが醍醐味。' },
    ],
  },
  {
    id: 'route20',
    name: 'スペシャルステージ・ルート20',
    en: 'Special Stage Route 20 (20km Straight Test Course)',
    country: 'TEST COURSE',
    feature: '直線20km・超音速対応',
    layouts: [
      {
        id: 'route20_oval',
        name: '20km ストレート・テストコース',
        lengthM: 48740,
        elevationM: 0.0,
        corners: 2,
        description: '片道20,000m（20km）の完全フラット超ロングストレートを2本備えた最高速・超音速アタック専用テストコース。両端は半径1,200m・最大32°バンクの超高速ターンで接続され、1,500km/hオーバーの極限テストに対応。',
      },
    ],
  },
];

export function getCircuitById(circuitId) {
  return CIRCUITS.find((c) => c.id === circuitId) || CIRCUITS[0];
}

export function getEngineById(engineId) {
  return ENGINE_TYPES.find((e) => e.id === engineId) || ENGINE_TYPES[0];
}

export function getEnginesByCategory(categoryId = 'general') {
  return categoryId === 'real' ? REAL_ENGINE_TYPES : GENERAL_ENGINE_TYPES;
}

/**
 * Returns the setup patch applied when switching to an engine.
 * - RealEngines automatically apply their authentic real-world defaults (displacement, aspiration, boost,
 *   rev limit, base torque) while remaining 100% freely tunable afterwards.
 * - GeneralEngines preserve the user's current aspiration/boost setup and update displacement/rev/torque.
 */
export function getEngineSelectionPatch(engineId) {
  const eng = getEngineById(engineId);
  const patch = {
    engineTypeId: eng.id,
    dispPerCyl: eng.dispPerCyl,
    revLimit: eng.defaultRevLimit,
    maxTorque: eng.defaultTorque,
  };
  if (eng.category === 'real') {
    const asp = eng.defaultAspiration || 'NA';
    const turboType = eng.defaultTurboType || 'mid';
    patch.aspiration = asp;
    patch.turboType = turboType;
    patch.chargerCount = eng.defaultChargerCount ?? 1;
    patch.boostBar = asp === 'NA' ? 0 : (eng.defaultBoostBar ?? getDefaultBoostBar(asp, turboType));
  }
  return patch;
}

/**
 * Computes effective engine limits & displacement characteristics given a custom per-cylinder displacement (cc).
 * Smaller per-cylinder displacement => lighter reciprocating mass => higher rev ceiling & higher-RPM peak;
 * Larger per-cylinder displacement => greater total displacement => higher torque ceiling & stronger low-end.
 */
export function getEffectiveEngineSpec(setupOrEngineId, dispPerCylOverride = null) {
  const isObj = setupOrEngineId && typeof setupOrEngineId === 'object';
  const base = getEngineById(isObj ? setupOrEngineId.engineTypeId : setupOrEngineId);
  const minDisp = base.minDispPerCyl ?? DISP_PER_CYL_MIN;
  const maxDisp = base.maxDispPerCyl ?? DISP_PER_CYL_MAX;
  const rawDisp = dispPerCylOverride !== null ? dispPerCylOverride : (isObj ? setupOrEngineId.dispPerCyl : base.dispPerCyl);
  const dispPerCyl = Math.round(
    Math.max(minDisp, Math.min(maxDisp, Number.isFinite(Number(rawDisp)) ? Number(rawDisp) : base.dispPerCyl))
  );
  const isDefaultDisp = dispPerCyl === base.dispPerCyl;
  const totalDispCC = isDefaultDisp ? base.totalDispCC : Math.round(dispPerCyl * base.cylinders);
  const isLowRpmEngine = (base.maxRevLimit || 9000) <= 500;
  const revStep = base.revLimitStep ?? 100;
  const minRevLimit = base.minRevLimit ?? 5000;

  // Preserve exact legacy values when dispPerCyl === base.dispPerCyl
  const revScale = Math.pow(base.dispPerCyl / dispPerCyl, 0.38);
  let maxRevLimit;
  let defaultRevLimit;
  let maxTorqueLimit;
  let minTorqueLimit;
  let defaultTorque;
  let naPeakTorqueFrac;

  if (isDefaultDisp) {
    maxRevLimit = base.maxRevLimit;
    defaultRevLimit = base.defaultRevLimit;
    maxTorqueLimit = base.maxTorqueLimit;
    minTorqueLimit = base.minTorqueLimit;
    defaultTorque = base.defaultTorque;
    naPeakTorqueFrac = base.naPeakTorqueFrac;
  } else if (isLowRpmEngine) {
    maxRevLimit = Math.max(
      minRevLimit + revStep,
      Math.min(Math.round(base.maxRevLimit * 1.5), Math.round((base.maxRevLimit * revScale) / revStep) * revStep)
    );
    defaultRevLimit = Math.max(
      minRevLimit,
      Math.min(maxRevLimit, Math.round((base.defaultRevLimit * revScale) / revStep) * revStep)
    );
    const dispRatio = totalDispCC / Math.max(1, base.totalDispCC);
    const tqStep = base.torqueStep ?? 1000;
    maxTorqueLimit = Math.max(tqStep * 2, Math.round((base.maxTorqueLimit * dispRatio) / tqStep) * tqStep);
    minTorqueLimit = Math.max(tqStep, Math.round((base.minTorqueLimit * dispRatio) / tqStep) * tqStep);
    defaultTorque = Math.max(minTorqueLimit, Math.min(maxTorqueLimit, Math.round(base.defaultTorque * dispRatio)));
    const dispDelta = (dispPerCyl - base.dispPerCyl) / 1200;
    naPeakTorqueFrac = Math.max(0.55, Math.min(0.92, base.naPeakTorqueFrac - dispDelta * 0.12));
  } else {
    maxRevLimit = Math.max(5500, Math.min(20000, Math.round((base.maxRevLimit * revScale) / 100) * 100));
    defaultRevLimit = Math.max(5000, Math.min(maxRevLimit, Math.round((base.defaultRevLimit * revScale) / 100) * 100));
    maxTorqueLimit = Math.max(12, Math.round((totalDispCC / 1000) * 16.5 * base.torqueFactor));
    minTorqueLimit = Math.max(6, Math.round(maxTorqueLimit * 0.25));
    defaultTorque = Math.round(maxTorqueLimit * 0.68);
    const dispDelta = (dispPerCyl - base.dispPerCyl) / 400;
    naPeakTorqueFrac = Math.max(0.35, Math.min(0.86, base.naPeakTorqueFrac - dispDelta * 0.18));
  }

  return {
    ...base,
    baseDispPerCyl: base.dispPerCyl,
    revScale,
    dispPerCyl,
    totalDispCC,
    minRevLimit,
    maxRevLimit,
    defaultRevLimit,
    minTorqueLimit,
    maxTorqueLimit,
    defaultTorque,
    naPeakTorqueFrac,
  };
}

export function getTurboById(turboId) {
  return TURBO_TYPES.find((t) => t.id === turboId) || TURBO_TYPES[1];
}

export function getChargerCount(setup) {
  const n = Math.round(Number(setup?.chargerCount ?? 1));
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(4, n));
}

export function getTransmissionById(txId) {
  return TRANSMISSION_TYPES.find((t) => t.id === txId) || TRANSMISSION_TYPES[0];
}

export function getMaxBoostBar(aspiration, turboType = 'mid') {
  if (aspiration === 'TB') return getTurboById(turboType).maxBoostBar;
  if (aspiration === 'SC') return SUPERCHARGER_SPEC.maxBoostBar;
  return 0;
}

export function getDefaultBoostBar(aspiration, turboType = 'mid') {
  if (aspiration === 'TB') return getTurboById(turboType).defaultBoostBar;
  if (aspiration === 'SC') return SUPERCHARGER_SPEC.defaultBoostBar;
  return 0;
}

function smoothStep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Realistic NA Volumetric Efficiency (VE) torque curve normalized so peak = 1.0.
 * Larger per-cylinder displacement yields stronger low-end breathing and an earlier peak/rolloff.
 */
export function computeBaseNATorqueNorm(engineSpec, rpmFrac, rpm = null) {
  if (Array.isArray(engineSpec.customVeCurve) && engineSpec.customVeCurve.length >= 2 && Number.isFinite(rpm)) {
    const customVe = evaluateCustomVeCurve(engineSpec.customVeCurve, rpm, engineSpec.revScale ?? 1.0);
    if (customVe !== null) return customVe;
  }

  const f = Math.max(0, Math.min(1.06, rpmFrac));
  const disp = engineSpec.dispPerCyl || 500;
  // Normalize displacement across [250cc .. 1100cc] -> [0 .. 1]
  const dispT = Math.max(0, Math.min(1, (disp - 350) / 650));
  const peakPos = engineSpec.naPeakTorqueFrac ?? (0.77 - 0.32 * dispT);

  // Larger cylinders fill better at low RPM; small high-rev cylinders come "on cam" higher up
  const lowFloor = 0.46 + 0.30 * dispT;
  const highEndDrop = 0.12 + 0.26 * dispT;

  let ve;
  if (f <= peakPos) {
    const u = (peakPos - f) / Math.max(0.15, peakPos);
    // Asymmetric intake resonance rise (camshaft / runner tuning)
    ve = lowFloor + (1.0 - lowFloor) * Math.exp(-Math.pow(u, 1.75) * 1.45);
  } else {
    const u = (f - peakPos) / Math.max(0.15, 1.0 - peakPos);
    // Realistic high-RPM intake flow choke & friction rolloff
    ve = 1.0 - highEndDrop * Math.pow(Math.min(1.15, u), 1.65);
  }

  // Soft volumetric cutoff right past redline
  if (f > 0.97) {
    ve -= (f - 0.97) * 2.8;
  }
  return Math.max(0.28, Math.min(1.0, ve));
}

/**
 * Steady-state target boost pressure (bar) at full throttle for a given setup & RPM.
 * Multi-charger setups (1..4 units) broaden the spool band and sustain top-end boost pressure.
 */
export function computeTargetBoostBar(setup, rpm) {
  const asp = setup.aspiration || 'NA';
  if (asp === 'NA') return 0;

  const eng = getEffectiveEngineSpec(setup);
  const idleRpm = eng.idleRpm ?? 1000;
  const minRev = eng.minRevLimit ?? 4000;
  const revLimit = Math.max(minRev, setup.revLimit || eng.defaultRevLimit || 8000);
  const revSpan = Math.max(20, revLimit - idleRpm);
  const f = Math.max(0, Math.min(1.05, (rpm - idleRpm) / revSpan));
  const maxBar = getMaxBoostBar(asp, setup.turboType);
  const setBar = Math.max(0, Math.min(maxBar, Number(setup.boostBar ?? getDefaultBoostBar(asp, setup.turboType))));
  const count = getChargerCount(setup);
  const multiBonus = count - 1; // 0 .. 3

  if (asp === 'SC') {
    const sc = SUPERCHARGER_SPEC;
    const fullFrac = Math.max(0.14, sc.fullBoostFrac - multiBonus * 0.04);
    const topRetain = Math.min(0.99, sc.topEndRetain + multiBonus * 0.04);
    const ramp = sc.idleBoostRatio + (1 - sc.idleBoostRatio) * smoothStep(0.0, fullFrac, f);
    const highFade = 1.0 - (1.0 - topRetain) * smoothStep(sc.parasiticStartFrac, 1.0, f);
    return setBar * ramp * highFade;
  }

  // Turbocharger (low / mid / high / ultra_high), parallel/sequential multi-turbo support (1..4 units)
  const tb = getTurboById(setup.turboType);
  const spoolStart = Math.max(0.04, tb.spoolStartFrac - multiBonus * 0.035);
  const fullBoost = Math.max(spoolStart + 0.12, tb.fullBoostFrac - multiBonus * 0.045);
  const topRetain = Math.min(1.0, tb.topEndRetain + multiBonus * 0.05);
  const spool = 0.04 + 0.96 * smoothStep(spoolStart, fullBoost, f);
  const topFade = 1.0 - (1.0 - topRetain) * smoothStep(tb.topEndDecayStart, 1.0, f);
  return setBar * spool * topFade;
}

/**
 * Evaluates realistic engine torque (kgf·m) and horsepower (PS) at a given RPM.
 * Shared by both EngineModel.js (live driving physics) and GarageModal.js (dyno curve chart).
 */
export function computeEngineOutputAtRpm(setup, rpm, actualBoostBar = null) {
  const eng = getEffectiveEngineSpec(setup);
  const idleRpm = eng.idleRpm ?? 1000;
  const minRev = eng.minRevLimit ?? 4000;
  const revLimit = Math.max(minRev, setup.revLimit || eng.defaultRevLimit);
  const revSpan = Math.max(20, revLimit - idleRpm);
  const f = Math.max(0, Math.min(1.06, (rpm - idleRpm) / revSpan));
  const asp = setup.aspiration || 'NA';
  const count = getChargerCount(setup);
  // Multi-charger efficiency gain: improved volumetric flow & charge density across 1..4 chargers
  const chargerEffMult = 1 + (count - 1) * 0.12;

  const naNorm = computeBaseNATorqueNorm(eng, f, rpm);
  const boostBar = actualBoostBar !== null ? Math.max(0, actualBoostBar) : computeTargetBoostBar(setup, rpm);

  let boostMult = 1.0;
  if (asp === 'TB') {
    // Lower static compression off-boost (0.94), strong real-world manifold pressure torque gain (+72%/bar * charger efficiency)
    boostMult = 0.94 + boostBar * 0.72 * chargerEffMult;
  } else if (asp === 'SC') {
    // Belt-driven crank supercharger: immediate low-end gain (+64%/bar * charger efficiency) with minor high-RPM parasitic drag
    boostMult = 0.96 + boostBar * 0.64 * chargerEffMult - 0.045 * f * f;
  }

  const torqueKgfm = Math.max(1, (setup.maxTorque || eng.defaultTorque) * naNorm * boostMult);
  const powerPS = computeHorsepowerPS(torqueKgfm, rpm);
  return { torqueKgfm, powerPS, boostBar, naNorm };
}

/**
 * Computes full steady-state WOT dyno sweep [idleRpm .. revLimit] + exact peak torque & peak horsepower.
 */
export function computeEngineDynoCurve(setup, steps = 90) {
  const eng = getEffectiveEngineSpec(setup);
  const minRpm = eng.idleRpm ?? 1000;
  const minRev = eng.minRevLimit ?? 4000;
  const maxRpm = Math.max(minRev, Math.round(setup.revLimit || eng.defaultRevLimit));
  const points = [];
  let peakTorqueKgfm = 0;
  let peakTorqueRpm = minRpm;
  let peakPowerPS = 0;
  let peakPowerRpm = minRpm;
  let peakBoostBar = 0;

  for (let i = 0; i <= steps; i++) {
    const rpm = minRpm + ((maxRpm - minRpm) * i) / steps;
    const out = computeEngineOutputAtRpm(setup, rpm);
    points.push({ rpm, torqueKgfm: out.torqueKgfm, powerPS: out.powerPS, boostBar: out.boostBar });
    if (out.torqueKgfm > peakTorqueKgfm) {
      peakTorqueKgfm = out.torqueKgfm;
      peakTorqueRpm = rpm;
    }
    if (out.powerPS > peakPowerPS) {
      peakPowerPS = out.powerPS;
      peakPowerRpm = rpm;
    }
    if (out.boostBar > peakBoostBar) {
      peakBoostBar = out.boostBar;
    }
  }

  const rpmRound = maxRpm <= 500 ? 1 : 10;
  return {
    minRpm,
    maxRpm,
    points,
    peakTorqueKgfm,
    peakTorqueRpm: Math.round(peakTorqueRpm / rpmRound) * rpmRound,
    peakPowerPS,
    peakPowerRpm: Math.round(peakPowerRpm / rpmRound) * rpmRound,
    peakBoostBar,
  };
}

export function getCategoryById(catId) {
  return VEHICLE_CATEGORIES.find((v) => v.id === catId) || VEHICLE_CATEGORIES[5];
}

export function getTireById(tireId) {
  return TIRE_TYPES.find((t) => t.id === tireId) || TIRE_TYPES[8];
}

export function getWeatherById(weatherId) {
  return WEATHER_PRESETS.find((w) => w.id === weatherId) || WEATHER_PRESETS[0];
}

export function computeHorsepowerPS(torqueKgfm, rpm) {
  return (torqueKgfm * rpm) / 716.2;
}

export function createDefaultGearRatios(gearCount) {
  const presets = {
    4: [2.85, 1.82, 1.26, 0.92],
    5: [3.25, 2.15, 1.52, 1.12, 0.85],
    6: [3.42, 2.32, 1.72, 1.32, 1.04, 0.82],
    7: [3.65, 2.55, 1.92, 1.48, 1.18, 0.95, 0.77],
    8: [3.85, 2.75, 2.10, 1.66, 1.34, 1.09, 0.90, 0.74],
  };
  return [...(presets[gearCount] || presets[6])];
}

const CATEGORY_SETUP_PRESETS = {
  kei: {
    wheelId: 'spoke10',
    bodyColor: '#f2b705',
    tireId: 'CS',
    downforceFront: 10,
    downforceRear: 15,
    transmissionType: 'CVT',
    gearCount: 5,
    finalDrive: 4.55,
    aspiration: 'TB',
    turboType: 'low',
    boostBar: 0.70,
    frontFreqHz: 1.9,
    rearFreqHz: 1.9,
    frontCamberDeg: -1.2,
    rearCamberDeg: -1.0,
    frontToeDeg: 0.0,
    rearToeDeg: 0.15,
  },
  compact: {
    wheelId: 'spoke10',
    bodyColor: '#1462d6',
    tireId: 'SH',
    downforceFront: 20,
    downforceRear: 30,
    transmissionType: 'SCT',
    gearCount: 5,
    finalDrive: 4.30,
    aspiration: 'NA',
    turboType: 'mid',
    boostBar: 0,
    frontFreqHz: 2.1,
    rearFreqHz: 2.1,
    frontCamberDeg: -1.5,
    rearCamberDeg: -1.2,
    frontToeDeg: 0.0,
    rearToeDeg: 0.15,
  },
  sedan: {
    wheelId: 'spoke10',
    bodyColor: '#bcc6d4',
    tireId: 'SM',
    downforceFront: 30,
    downforceRear: 45,
    transmissionType: 'SCT',
    gearCount: 6,
    finalDrive: 4.00,
    aspiration: 'NA',
    turboType: 'mid',
    boostBar: 0,
    frontFreqHz: 2.2,
    rearFreqHz: 2.2,
    frontCamberDeg: -1.6,
    rearCamberDeg: -1.4,
    frontToeDeg: -0.05,
    rearToeDeg: 0.15,
  },
  suv: {
    wheelId: 'deepdish',
    bodyColor: '#0d4a31',
    tireId: 'SH',
    downforceFront: 15,
    downforceRear: 25,
    transmissionType: 'DCT',
    shiftMode: 'AT',
    gearCount: 6,
    finalDrive: 3.70,
    aspiration: 'SC',
    turboType: 'mid',
    boostBar: 0.80,
    frontFreqHz: 1.8,
    rearFreqHz: 1.8,
    frontCamberDeg: -1.2,
    rearCamberDeg: -1.0,
    frontToeDeg: 0.05,
    rearToeDeg: 0.20,
  },
  coupe: {
    wheelId: 'mesh',
    bodyColor: '#434b56',
    tireId: 'SS',
    downforceFront: 45,
    downforceRear: 65,
    transmissionType: 'SCT',
    gearCount: 6,
    finalDrive: 3.90,
    aspiration: 'TB',
    turboType: 'mid',
    boostBar: 1.05,
    frontFreqHz: 2.5,
    rearFreqHz: 2.5,
    frontCamberDeg: -2.0,
    rearCamberDeg: -1.6,
    frontToeDeg: -0.05,
    rearToeDeg: 0.15,
  },
  sports: {
    wheelId: 'spoke5',
    bodyColor: '#d41c2c',
    tireId: 'RS',
    downforceFront: 80,
    downforceRear: 110,
    transmissionType: 'DCT',
    gearCount: 6,
    finalDrive: 3.45,
    aspiration: 'NA',
    turboType: 'mid',
    boostBar: 0,
    frontFreqHz: 2.7,
    rearFreqHz: 2.6,
    frontCamberDeg: -2.0,
    rearCamberDeg: -1.6,
    frontToeDeg: -0.05,
    rearToeDeg: 0.20,
  },
  gt3: {
    wheelId: 'mesh',
    bodyColor: '#f26518',
    tireId: 'RM',
    downforceFront: 210,
    downforceRear: 290,
    transmissionType: 'DCT',
    gearCount: 6,
    finalDrive: 3.25,
    aspiration: 'NA',
    turboType: 'mid',
    boostBar: 0,
    frontFreqHz: 3.4,
    rearFreqHz: 3.3,
    frontCamberDeg: -2.8,
    rearCamberDeg: -2.1,
    frontToeDeg: -0.05,
    rearToeDeg: 0.20,
  },
  prototype: {
    wheelId: 'aerodisc',
    bodyColor: '#f2f4f7',
    tireId: 'RS',
    downforceFront: 380,
    downforceRear: 520,
    transmissionType: 'SCT',
    gearCount: 6,
    finalDrive: 3.35,
    aspiration: 'NA',
    turboType: 'high',
    boostBar: 0,
    frontFreqHz: 4.1,
    rearFreqHz: 4.0,
    frontCamberDeg: -3.0,
    rearCamberDeg: -2.2,
    frontToeDeg: -0.05,
    rearToeDeg: 0.20,
  },
  formula: {
    wheelId: 'aerodisc',
    bodyColor: '#d41c2c',
    tireId: 'RS',
    downforceFront: 560,
    downforceRear: 780,
    transmissionType: 'DCT',
    gearCount: 7,
    finalDrive: 2.85,
    aspiration: 'TB',
    turboType: 'high',
    boostBar: 1.40,
    revLimit: 9600,
    frontFreqHz: 4.8,
    rearFreqHz: 4.7,
    frontCamberDeg: -3.2,
    rearCamberDeg: -2.2,
    frontToeDeg: -0.05,
    rearToeDeg: 0.20,
  },
  fancar: {
    wheelId: 'aerodisc',
    bodyColor: '#14388c',
    tireId: 'RS',
    downforceFront: 520,
    downforceRear: 720,
    transmissionType: 'DCT',
    gearCount: 7,
    finalDrive: 2.55,
    aspiration: 'TB',
    turboType: 'high',
    boostBar: 2.00,
    revLimit: 9600,
    maxTorque: 84,
    frontFreqHz: 5.2,
    rearFreqHz: 5.1,
    frontCamberDeg: -3.4,
    rearCamberDeg: -2.4,
    frontToeDeg: -0.05,
    rearToeDeg: 0.20,
    tcsLevel: 2,
  },
};

export function createDefaultCarSetup(categoryId = 'sports') {
  const cat = getCategoryById(categoryId);
  const preset = CATEGORY_SETUP_PRESETS[cat.id] || CATEGORY_SETUP_PRESETS.sports;
  const engine = getEngineById(cat.defaultEngine);
  const gearCount = preset.gearCount || 6;
  const transmissionType = preset.transmissionType || 'SCT';
  const shiftMode = transmissionType === 'CVT' ? 'AT' : (preset.shiftMode || 'MT');
  const revLimit = preset.revLimit
    ? Math.min(engine.maxRevLimit, Math.max(engine.minRevLimit ?? 5000, preset.revLimit))
    : engine.defaultRevLimit;
  const maxTorque = preset.maxTorque
    ? Math.min(engine.maxTorqueLimit, Math.max(engine.minTorqueLimit, preset.maxTorque))
    : engine.defaultTorque;
  const aspiration = preset.aspiration || 'NA';
  const turboType = preset.turboType || 'mid';
  const maxBoost = getMaxBoostBar(aspiration, turboType);
  const boostBar = aspiration === 'NA'
    ? 0
    : Math.min(maxBoost, Math.max(0.2, preset.boostBar ?? getDefaultBoostBar(aspiration, turboType)));

  return {
    categoryId: cat.id,
    wheelId: preset.wheelId,
    bodyColor: preset.bodyColor,

    tireId: preset.tireId,
    downforceFront: Math.min(preset.downforceFront, cat.maxDownforceSetting),
    downforceRear: Math.min(preset.downforceRear, cat.maxDownforceSetting),

    drivetrain: cat.defaultDrivetrain,
    transmissionType, // 'SCT' | 'DCT' | 'CVT'
    shiftMode, // 'AT' | 'MT' (always 'AT' when CVT)
    tcsLevel: preset.tcsLevel ?? 2, // 0 (OFF) .. 5 (MAX)
    gearCount,
    gearRatios: createDefaultGearRatios(gearCount),
    finalDrive: preset.finalDrive,

    engineLayout: cat.defaultLayout, // 'front' | 'middle' | 'rear'
    engineTypeId: engine.id,
    dispPerCyl: engine.dispPerCyl, // customizable 200..1200 cc per cylinder
    aspiration, // 'NA' | 'TB' | 'SC'
    turboType, // 'low' | 'mid' | 'high' | 'ultra_high'
    chargerCount: preset.chargerCount ?? 1, // 1..4 forced induction units
    boostBar,
    revLimit,
    maxTorque,

    // Suspension: Natural Frequency (Hz), Alignment (deg) & Brake Power (%)
    frontFreqHz: preset.frontFreqHz,
    rearFreqHz: preset.rearFreqHz,
    frontCamberDeg: preset.frontCamberDeg,
    rearCamberDeg: preset.rearCamberDeg,
    frontToeDeg: preset.frontToeDeg, // negative = toe-out, positive = toe-in
    rearToeDeg: preset.rearToeDeg,
    brakePowerPct: preset.brakePowerPct ?? 100, // 50% .. 200%
  };
}

const clampNum = (val, min, max, fallback) => {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
};

export function sanitizeCarSetup(categoryId, rawSetup = null) {
  const cat = getCategoryById(categoryId);
  const defaults = createDefaultCarSetup(cat.id);
  if (!rawSetup || typeof rawSetup !== 'object') {
    return defaults;
  }

  const merged = { ...defaults, ...rawSetup, categoryId: cat.id };
  const baseEngine = getEngineById(merged.engineTypeId);
  const minDisp = baseEngine.minDispPerCyl ?? DISP_PER_CYL_MIN;
  const maxDisp = baseEngine.maxDispPerCyl ?? DISP_PER_CYL_MAX;
  const dispPerCyl = Math.round(clampNum(merged.dispPerCyl, minDisp, maxDisp, baseEngine.dispPerCyl));
  const engine = getEffectiveEngineSpec(baseEngine.id, dispPerCyl);
  const tire = getTireById(merged.tireId);
  const wheel = WHEEL_DESIGNS.find((w) => w.id === merged.wheelId) || WHEEL_DESIGNS[0];
  const drivetrain = DRIVETRAINS.find((d) => d.id === merged.drivetrain)?.id || defaults.drivetrain;
  const engineLayout = ENGINE_LAYOUTS.find((l) => l.id === merged.engineLayout)?.id || defaults.engineLayout;
  const transmissionType = TRANSMISSION_TYPES.find((t) => t.id === merged.transmissionType)?.id || defaults.transmissionType;
  const shiftMode = transmissionType === 'CVT' ? 'AT' : (merged.shiftMode === 'AT' ? 'AT' : 'MT');

  const gearCount = Math.round(clampNum(merged.gearCount, 4, 8, defaults.gearCount));
  const defaultRatios = createDefaultGearRatios(gearCount);
  const rawRatios = Array.isArray(merged.gearRatios) ? merged.gearRatios : [];
  const gearRatios = defaultRatios.map((defVal, idx) =>
    clampNum(rawRatios[idx], 0.18, 5.50, defVal)
  );

  const aspiration = ASPIRATION_TYPES.find((a) => a.id === merged.aspiration)?.id || defaults.aspiration;
  const turboType = TURBO_TYPES.find((t) => t.id === merged.turboType)?.id || defaults.turboType;
  const chargerCount = Math.round(clampNum(merged.chargerCount, 1, 4, defaults.chargerCount));
  const maxBoost = getMaxBoostBar(aspiration, turboType);
  const defaultBoost = getDefaultBoostBar(aspiration, turboType);
  const boostBar = aspiration === 'NA'
    ? 0
    : Math.round(clampNum(merged.boostBar, 0.2, maxBoost, defaultBoost) * 20) / 20;

  return {
    categoryId: cat.id,
    wheelId: wheel.id,
    bodyColor: typeof merged.bodyColor === 'string' && merged.bodyColor.trim() ? merged.bodyColor : defaults.bodyColor,

    tireId: tire.id,
    downforceFront: clampNum(merged.downforceFront, 0, cat.maxDownforceSetting, defaults.downforceFront),
    downforceRear: clampNum(merged.downforceRear, 0, cat.maxDownforceSetting, defaults.downforceRear),

    drivetrain,
    transmissionType,
    shiftMode,
    tcsLevel: Math.round(clampNum(merged.tcsLevel, 0, 5, defaults.tcsLevel)),
    gearCount,
    gearRatios,
    finalDrive: clampNum(merged.finalDrive, 0.70, 6.00, defaults.finalDrive),

    engineLayout,
    engineTypeId: engine.id,
    dispPerCyl,
    aspiration,
    turboType,
    chargerCount,
    boostBar,
    revLimit: clampNum(merged.revLimit, engine.minRevLimit ?? 5000, engine.maxRevLimit, engine.defaultRevLimit),
    maxTorque: clampNum(merged.maxTorque, engine.minTorqueLimit, engine.maxTorqueLimit, engine.defaultTorque),

    frontFreqHz: clampNum(merged.frontFreqHz, 1.2, 5.5, defaults.frontFreqHz),
    rearFreqHz: clampNum(merged.rearFreqHz, 1.2, 5.5, defaults.rearFreqHz),
    frontCamberDeg: clampNum(merged.frontCamberDeg, -6.0, 1.0, defaults.frontCamberDeg),
    rearCamberDeg: clampNum(merged.rearCamberDeg, -6.0, 1.0, defaults.rearCamberDeg),
    frontToeDeg: clampNum(merged.frontToeDeg, -1.0, 1.0, defaults.frontToeDeg),
    rearToeDeg: clampNum(merged.rearToeDeg, -1.0, 1.0, defaults.rearToeDeg),
    brakePowerPct: Math.round(clampNum(merged.brakePowerPct, 50, 200, defaults.brakePowerPct)),
  };
}
