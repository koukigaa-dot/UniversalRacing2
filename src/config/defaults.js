// Canonical specifications for Universal Racing 2
// 9 vehicle categories, 14 circuits (16 layouts), 10 tire compounds, 14 engine types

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

// Displacement per cylinder hierarchy:
// Inline (500cc) === Flat (500cc) < Rotary (654cc) < V (750cc) < W (900cc)
export const ENGINE_FAMILY_DISPLACEMENT_CC = {
  inline: 500,
  flat: 500,
  rotary: 654,
  v: 750,
  w: 900,
};

// 14 Engine Architectures (Strictly ordered by cylinder count for maxRevLimit and family displacement for maxTorqueLimit)
export const ENGINE_TYPES = [
  { id: 'I3', name: '直列3気筒', family: 'inline', cylinders: 3, maxRevLimit: 8000, defaultRevLimit: 7000, torqueFactor: 1.0 },
  { id: 'I4', name: '直列4気筒', family: 'inline', cylinders: 4, maxRevLimit: 9500, defaultRevLimit: 7800, torqueFactor: 1.0 },
  { id: 'I6', name: '直列6気筒', family: 'inline', cylinders: 6, maxRevLimit: 11500, defaultRevLimit: 8200, torqueFactor: 1.0 },

  { id: 'F4', name: '水平対向4気筒', family: 'flat', cylinders: 4, maxRevLimit: 9500, defaultRevLimit: 7800, torqueFactor: 1.0 },
  { id: 'F6', name: '水平対向6気筒', family: 'flat', cylinders: 6, maxRevLimit: 11500, defaultRevLimit: 8600, torqueFactor: 1.0 },

  { id: 'R2', name: '2ローター ロータリー', family: 'rotary', cylinders: 2, maxRevLimit: 10500, defaultRevLimit: 9000, torqueFactor: 1.15 },
  { id: 'R4', name: '4ローター ロータリー', family: 'rotary', cylinders: 4, maxRevLimit: 13000, defaultRevLimit: 10500, torqueFactor: 1.25 },

  { id: 'V6', name: 'V型6気筒', family: 'v', cylinders: 6, maxRevLimit: 11500, defaultRevLimit: 8500, torqueFactor: 1.0 },
  { id: 'V8', name: 'V型8気筒', family: 'v', cylinders: 8, maxRevLimit: 13500, defaultRevLimit: 9000, torqueFactor: 1.0 },
  { id: 'V10', name: 'V型10気筒', family: 'v', cylinders: 10, maxRevLimit: 16500, defaultRevLimit: 12500, torqueFactor: 1.0 },
  { id: 'V12', name: 'V型12気筒', family: 'v', cylinders: 12, maxRevLimit: 18000, defaultRevLimit: 12000, torqueFactor: 1.0 },
  { id: 'V16', name: 'V型16気筒', family: 'v', cylinders: 16, maxRevLimit: 19500, defaultRevLimit: 11000, torqueFactor: 1.0 },

  { id: 'W16', name: 'W型16気筒', family: 'w', cylinders: 16, maxRevLimit: 19500, defaultRevLimit: 9500, torqueFactor: 1.0 },
  { id: 'W24', name: 'W型24気筒', family: 'w', cylinders: 24, maxRevLimit: 21000, defaultRevLimit: 10000, torqueFactor: 1.0 },
].map((eng) => {
  const dispPerCyl = ENGINE_FAMILY_DISPLACEMENT_CC[eng.family];
  const totalDispCC = Math.round(dispPerCyl * eng.cylinders);
  // Torque ceiling (kgf·m) scales cleanly with family per-cylinder displacement & cylinder count
  const maxTorqueLimit = Math.round((totalDispCC / 1000) * 16.5 * eng.torqueFactor);
  const minTorqueLimit = Math.max(8, Math.round(maxTorqueLimit * 0.25));
  const defaultTorque = Math.round(maxTorqueLimit * 0.68);
  return {
    ...eng,
    dispPerCyl,
    totalDispCC,
    minTorqueLimit,
    maxTorqueLimit,
    defaultTorque,
  };
});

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

export const TCS_LEVELS = [
  { level: 0, label: 'OFF', short: '介入なし' },
  { level: 1, label: 'LV.1', short: '弱 / スポーツ' },
  { level: 2, label: 'LV.2', short: '標準 / トラック' },
  { level: 3, label: 'LV.3', short: '中 / 安定' },
  { level: 4, label: 'LV.4', short: '強 / 雨天向き' },
  { level: 5, label: 'LV.5', short: '最大介入' },
];

export const WEATHER_PRESETS = [
  { id: 'sunny', name: '晴天 (DRY)', icon: '☀', surfaceMu: 1.0, wetness: 0.0, fogDensity: 0.0005, skyTop: 0x1d5ec4, skyBottom: 0x9bc7f5, ambient: 0.72 },
  { id: 'cloudy', name: '曇天 (DRY)', icon: '☁', surfaceMu: 0.96, wetness: 0.05, fogDensity: 0.0011, skyTop: 0x4b5b70, skyBottom: 0x9aa6b5, ambient: 0.58 },
  { id: 'light_rain', name: '小雨 (DAMP)', icon: '🌦', surfaceMu: 0.78, wetness: 0.48, fogDensity: 0.0018, skyTop: 0x323f52, skyBottom: 0x6f7c8c, ambient: 0.48 },
  { id: 'heavy_rain', name: '雨天 (WET)', icon: '🌧', surfaceMu: 0.58, wetness: 0.92, fogDensity: 0.0028, skyTop: 0x1e2736, skyBottom: 0x4a5566, ambient: 0.38 },
];

// 14 Venues / 16 Layouts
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
];

export function getCircuitById(circuitId) {
  return CIRCUITS.find((c) => c.id === circuitId) || CIRCUITS[0];
}

export function getEngineById(engineId) {
  return ENGINE_TYPES.find((e) => e.id === engineId) || ENGINE_TYPES[0];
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
    gearCount: 5,
    finalDrive: 4.40,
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
    gearCount: 5,
    finalDrive: 4.15,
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
    gearCount: 6,
    finalDrive: 3.85,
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
    gearCount: 6,
    finalDrive: 4.10,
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
    gearCount: 6,
    finalDrive: 3.95,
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
    gearCount: 6,
    finalDrive: 3.90,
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
    gearCount: 6,
    finalDrive: 3.70,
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
    gearCount: 6,
    finalDrive: 3.55,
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
    gearCount: 7,
    finalDrive: 3.45,
    frontFreqHz: 4.8,
    rearFreqHz: 4.7,
    frontCamberDeg: -3.2,
    rearCamberDeg: -2.2,
    frontToeDeg: -0.05,
    rearToeDeg: 0.20,
  },
};

export function createDefaultCarSetup(categoryId = 'sports') {
  const cat = getCategoryById(categoryId);
  const preset = CATEGORY_SETUP_PRESETS[cat.id] || CATEGORY_SETUP_PRESETS.sports;
  const engine = getEngineById(cat.defaultEngine);
  const gearCount = preset.gearCount || 6;

  return {
    categoryId: cat.id,
    wheelId: preset.wheelId,
    bodyColor: preset.bodyColor,

    tireId: preset.tireId,
    downforceFront: Math.min(preset.downforceFront, cat.maxDownforceSetting),
    downforceRear: Math.min(preset.downforceRear, cat.maxDownforceSetting),

    drivetrain: cat.defaultDrivetrain,
    shiftMode: 'MT', // 'AT' | 'MT'
    tcsLevel: preset.tcsLevel ?? 2, // 0 (OFF) .. 5 (MAX)
    gearCount,
    gearRatios: createDefaultGearRatios(gearCount),
    finalDrive: preset.finalDrive,

    engineLayout: cat.defaultLayout, // 'front' | 'middle' | 'rear'
    engineTypeId: engine.id,
    revLimit: engine.defaultRevLimit,
    maxTorque: engine.defaultTorque,

    // Suspension: Natural Frequency (Hz) & Alignment (deg)
    frontFreqHz: preset.frontFreqHz,
    rearFreqHz: preset.rearFreqHz,
    frontCamberDeg: preset.frontCamberDeg,
    rearCamberDeg: preset.rearCamberDeg,
    frontToeDeg: preset.frontToeDeg, // negative = toe-out, positive = toe-in
    rearToeDeg: preset.rearToeDeg,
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
  const engine = getEngineById(merged.engineTypeId);
  const tire = getTireById(merged.tireId);
  const wheel = WHEEL_DESIGNS.find((w) => w.id === merged.wheelId) || WHEEL_DESIGNS[0];
  const drivetrain = DRIVETRAINS.find((d) => d.id === merged.drivetrain)?.id || defaults.drivetrain;
  const engineLayout = ENGINE_LAYOUTS.find((l) => l.id === merged.engineLayout)?.id || defaults.engineLayout;
  const shiftMode = merged.shiftMode === 'AT' ? 'AT' : 'MT';

  const gearCount = Math.round(clampNum(merged.gearCount, 4, 8, defaults.gearCount));
  const defaultRatios = createDefaultGearRatios(gearCount);
  const rawRatios = Array.isArray(merged.gearRatios) ? merged.gearRatios : [];
  const gearRatios = defaultRatios.map((defVal, idx) =>
    clampNum(rawRatios[idx], 0.55, 4.80, defVal)
  );

  return {
    categoryId: cat.id,
    wheelId: wheel.id,
    bodyColor: typeof merged.bodyColor === 'string' && merged.bodyColor.trim() ? merged.bodyColor : defaults.bodyColor,

    tireId: tire.id,
    downforceFront: clampNum(merged.downforceFront, 0, cat.maxDownforceSetting, defaults.downforceFront),
    downforceRear: clampNum(merged.downforceRear, 0, cat.maxDownforceSetting, defaults.downforceRear),

    drivetrain,
    shiftMode,
    tcsLevel: Math.round(clampNum(merged.tcsLevel, 0, 5, defaults.tcsLevel)),
    gearCount,
    gearRatios,
    finalDrive: clampNum(merged.finalDrive, 2.20, 5.80, defaults.finalDrive),

    engineLayout,
    engineTypeId: engine.id,
    revLimit: clampNum(merged.revLimit, 5000, engine.maxRevLimit, engine.defaultRevLimit),
    maxTorque: clampNum(merged.maxTorque, engine.minTorqueLimit, engine.maxTorqueLimit, engine.defaultTorque),

    frontFreqHz: clampNum(merged.frontFreqHz, 1.2, 5.5, defaults.frontFreqHz),
    rearFreqHz: clampNum(merged.rearFreqHz, 1.2, 5.5, defaults.rearFreqHz),
    frontCamberDeg: clampNum(merged.frontCamberDeg, -6.0, 1.0, defaults.frontCamberDeg),
    rearCamberDeg: clampNum(merged.rearCamberDeg, -6.0, 1.0, defaults.rearCamberDeg),
    frontToeDeg: clampNum(merged.frontToeDeg, -1.0, 1.0, defaults.frontToeDeg),
    rearToeDeg: clampNum(merged.rearToeDeg, -1.0, 1.0, defaults.rearToeDeg),
  };
}
