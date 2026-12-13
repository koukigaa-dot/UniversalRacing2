/**
 * RealEngines — Authentic Real-World Engine Specifications for Universal Racing 2
 *
 * Adding a new real engine:
 *  1. Add a spec entry to REAL_ENGINE_SPECS below (with real-world displacement, aspiration, torque curve, inertia).
 *  2. Add a matching physical acoustic profile in src/audio/RealEngineSoundProfiles.js under the same `id`.
 *
 * Notes on customVeCurve:
 *  - Array of [rpm, veNorm] control points evaluated at reference (stock) displacement.
 *  - When the user modifies per-cylinder displacement (`dispPerCyl`), the curve RPM axis scales physically
 *    with reciprocating mass (`revScale = (baseDisp / curDisp)^0.38`).
 *  - Stock defaults reproduce exact real-world peak horsepower (PS @ RPM) and peak torque (kgf·m @ RPM),
 *    while still allowing full custom tuning (displacement, NA/TB/SC, boost, rev limit, torque).
 */

export const REAL_ENGINE_SPECS = [
  {
    id: '1LR',
    category: 'real',
    code: '1LR-GUE',
    manufacturer: 'TOYOTA / YAMAHA',
    name: '1LR-GUE (4.8L V10)',
    vehicleModel: 'Lexus LFA',
    summary: 'ヤマハ音響設計72°V10・10連独立スロットル。0.6秒で9,000rpmへ吹け上がる「天使の咆哮」',
    family: 'v',
    cylinders: 10,
    dispPerCyl: 481,
    totalDispCC: 4805,
    minDispPerCyl: 300,
    maxDispPerCyl: 800,
    idleRpm: 950,
    minRevLimit: 6000,
    defaultRevLimit: 9000,
    maxRevLimit: 11500,
    revLimitStep: 100,
    defaultAspiration: 'NA',
    defaultTurboType: 'high',
    defaultChargerCount: 1,
    defaultBoostBar: 0,
    // Stock output: 560 PS @ 8,700 rpm, 48.9 kgf·m @ 6,800 rpm (90%+ torque across 3,700–9,000 rpm)
    defaultTorque: 48.9,
    minTorqueLimit: 24,
    maxTorqueLimit: 95,
    torqueStep: 0.1,
    naPeakTorqueFrac: 0.727,
    torqueFactor: 1.0,
    // Ultra-low rotating inertia (titanium valves & forged titanium rods — idle to redline in 0.6s)
    flywheelInertia: 0.11,
    revPreviewRampSec: 0.68,
    customVeCurve: [
      [950, 0.70],
      [2000, 0.79],
      [3000, 0.87],
      [3700, 0.915],
      [4800, 0.955],
      [5800, 0.985],
      [6800, 1.00], // 48.9 kgf·m @ 6,800 rpm
      [7800, 0.978],
      [8400, 0.956],
      [8700, 0.9428], // 46.10 kgf·m -> 560.0 PS @ 8,700 rpm
      [9000, 0.908],
      [9500, 0.845],
      [10500, 0.74],
      [11500, 0.64],
    ],
  },
  {
    id: 'R26B',
    category: 'real',
    code: 'R26B',
    manufacturer: 'MAZDA',
    name: 'R26B (2.6L 4-Rotor)',
    vehicleModel: 'Mazda 787B (1991 Le Mans)',
    summary: 'ペリフェラルポート＋連続可変吸気管長の4ローター。アイドリングのブラップ音から超高音絶叫へ豹変',
    family: 'rotary',
    cylinders: 4,
    dispPerCyl: 654,
    totalDispCC: 2616,
    minDispPerCyl: 450,
    maxDispPerCyl: 900,
    idleRpm: 1600,
    minRevLimit: 6500,
    defaultRevLimit: 9000,
    maxRevLimit: 11500,
    revLimitStep: 100,
    defaultAspiration: 'NA',
    defaultTurboType: 'high',
    defaultChargerCount: 1,
    defaultBoostBar: 0,
    // Stock Le Mans spec: 700 PS @ 9,000 rpm, 62.0 kgf·m @ 6,500 rpm
    defaultTorque: 62.0,
    minTorqueLimit: 30,
    maxTorqueLimit: 110,
    torqueStep: 0.1,
    naPeakTorqueFrac: 0.662,
    torqueFactor: 1.25,
    flywheelInertia: 0.12,
    revPreviewRampSec: 0.78,
    customVeCurve: [
      [1600, 0.56],
      [2800, 0.68],
      [4000, 0.82],
      [5000, 0.91],
      [5800, 0.975],
      [6500, 1.00], // 62.0 kgf·m @ 6,500 rpm
      [7500, 0.972],
      [8200, 0.938],
      [8700, 0.914],
      [9000, 0.8984], // 55.70 kgf·m -> 700.0 PS @ 9,000 rpm
      [9500, 0.858],
      [10500, 0.77],
      [11500, 0.67],
    ],
  },
  {
    id: 'HellcatV8',
    category: 'real',
    code: '6.2L HEMI SC',
    manufacturer: 'DODGE / SRT',
    name: 'Hellcat 6.2L SC V8',
    vehicleModel: 'Challenger / Charger SRT Hellcat',
    summary: '6.2L OHVクロスプレーンV8＋2.4LツインスクリューSC。重低音V8轟音と強烈なスーパーチャージャー絶叫',
    family: 'v',
    cylinders: 8,
    dispPerCyl: 771,
    totalDispCC: 6166,
    minDispPerCyl: 500,
    maxDispPerCyl: 1100,
    idleRpm: 700,
    minRevLimit: 5000,
    defaultRevLimit: 6200,
    maxRevLimit: 8500,
    revLimitStep: 100,
    defaultAspiration: 'SC',
    defaultTurboType: 'mid',
    defaultChargerCount: 1,
    defaultBoostBar: 0.80, // 11.6 psi factory twin-screw boost
    // Stock Hellcat spec: 717 PS (707 hp) @ 6,000 rpm, 89.8 kgf·m @ 4,000 rpm (at 0.80 bar SC)
    // Base NA torque scale = 65.0 kgf·m -> with 0.80 bar SC boost yields exact 89.8 kgf·m @ 4,000 & 717 PS @ 6,000
    defaultTorque: 65.0,
    minTorqueLimit: 32,
    maxTorqueLimit: 130,
    torqueStep: 0.5,
    naPeakTorqueFrac: 0.60,
    torqueFactor: 1.0,
    flywheelInertia: 0.25,
    revPreviewRampSec: 1.05,
    customVeCurve: [
      [700, 0.72],
      [1500, 0.82],
      [2400, 0.895],
      [3200, 0.935],
      [4000, 0.949], // * 65.0 * 1.4558 (SC 0.80 bar) = 89.80 kgf·m @ 4,000 rpm
      [4600, 0.946],
      [5200, 0.950],
      [5600, 0.959],
      [6000, 0.9672], // * 65.0 * 1.3617 (SC 0.80 bar) = 85.61 kgf·m -> 717.2 PS @ 6,000 rpm
      [6200, 0.905],
      [6800, 0.81],
      [7600, 0.71],
      [8500, 0.60],
    ],
  },
  {
    id: 'M159',
    category: 'real',
    code: 'M159',
    manufacturer: 'MERCEDES-AMG',
    name: 'M159 (6.2L V8 NA)',
    vehicleModel: 'Mercedes-Benz SLS AMG',
    summary: 'AMG最後の純粋6.2L自然吸気ドライサンプV8。乾いた金属的クラックルと雷鳴のようなAMGサンダー',
    family: 'v',
    cylinders: 8,
    dispPerCyl: 776,
    totalDispCC: 6208,
    minDispPerCyl: 500,
    maxDispPerCyl: 1100,
    idleRpm: 750,
    minRevLimit: 5500,
    defaultRevLimit: 7200,
    maxRevLimit: 9200,
    revLimitStep: 100,
    defaultAspiration: 'NA',
    defaultTurboType: 'mid',
    defaultChargerCount: 1,
    defaultBoostBar: 0,
    // Stock SLS AMG spec: 571 PS (420 kW) @ 6,800 rpm, 66.3 kgf·m (650 N·m) @ 4,750 rpm
    defaultTorque: 66.3,
    minTorqueLimit: 32,
    maxTorqueLimit: 130,
    torqueStep: 0.1,
    naPeakTorqueFrac: 0.62,
    torqueFactor: 1.0,
    flywheelInertia: 0.19,
    revPreviewRampSec: 0.92,
    customVeCurve: [
      [750, 0.72],
      [1800, 0.82],
      [2800, 0.895],
      [3800, 0.96],
      [4750, 1.00], // 66.3 kgf·m @ 4,750 rpm
      [5500, 0.978],
      [6200, 0.946],
      [6600, 0.921],
      [6800, 0.9071], // 60.14 kgf·m -> 571.0 PS @ 6,800 rpm
      [7200, 0.842],
      [7800, 0.76],
      [8500, 0.67],
      [9200, 0.58],
    ],
  },
  {
    id: 'RA109E',
    category: 'real',
    code: 'RA109E',
    manufacturer: 'HONDA / F1 V10',
    name: 'RA109E (3.0L F1 V10)',
    vehicleModel: '3.0L V10 Formula Prototype [Real Sampled]',
    summary: '実録マルチRPMサンプリング音源（4,000–15,000rpm）搭載。18,500rpmまで突き抜ける純粋F1 V10の咆哮',
    family: 'v',
    cylinders: 10,
    dispPerCyl: 300,
    totalDispCC: 3000,
    minDispPerCyl: 200,
    maxDispPerCyl: 550,
    idleRpm: 4000,
    minRevLimit: 12000,
    defaultRevLimit: 18500,
    maxRevLimit: 20000,
    revLimitStep: 100,
    defaultAspiration: 'NA',
    defaultTurboType: 'high',
    defaultChargerCount: 1,
    defaultBoostBar: 0,
    // 3.0L F1 V10 peak: 910 PS @ 18,000 rpm, 37.0 kgf·m (363 N·m) @ 14,500 rpm
    defaultTorque: 37.0,
    minTorqueLimit: 18,
    maxTorqueLimit: 75,
    torqueStep: 0.1,
    naPeakTorqueFrac: 0.724,
    torqueFactor: 1.0,
    // Ultra-low inertia F1 V10 rotating assembly (pneumatic valves, carbon clutch)
    flywheelInertia: 0.085,
    revPreviewRampSec: 0.65,
    customVeCurve: [
      [4000, 0.52],
      [6000, 0.64],
      [8000, 0.76],
      [10000, 0.86],
      [12000, 0.945],
      [13500, 0.988],
      [14500, 1.00], // 37.0 kgf·m @ 14,500 rpm
      [16000, 0.992],
      [17200, 0.986],
      [18000, 0.9786], // 36.21 kgf·m -> 910.0 PS @ 18,000 rpm
      [18500, 0.950],
      [19200, 0.895],
      [20000, 0.820],
    ],
  },
];

/**
 * Evaluates a real engine's authentic VE torque curve at a given RPM,
 * using smooth Catmull-Rom-like monotonic cubic interpolation over [rpm, ve] control points.
 * Scales the reference RPM axis physically when the user customizes per-cylinder displacement.
 */
export function evaluateCustomVeCurve(curve, rpm, rpmScale = 1.0) {
  if (!Array.isArray(curve) || curve.length < 2) return null;
  const scaledRpm = rpm / Math.max(0.4, rpmScale);
  const lastIdx = curve.length - 1;

  if (scaledRpm <= curve[0][0]) {
    return curve[0][1];
  }
  if (scaledRpm >= curve[lastIdx][0]) {
    const excess = (scaledRpm - curve[lastIdx][0]) / Math.max(500, curve[lastIdx][0] * 0.25);
    return Math.max(0.28, curve[lastIdx][1] - excess * 0.22);
  }

  for (let i = 0; i < lastIdx; i++) {
    const x0 = curve[i][0];
    const x1 = curve[i + 1][0];
    if (scaledRpm >= x0 && scaledRpm <= x1) {
      const y0 = curve[i][1];
      const y1 = curve[i + 1][1];
      const span = Math.max(1e-5, x1 - x0);
      const t = (scaledRpm - x0) / span;

      // Monotonic Hermite tangent estimation to keep peaks exact with zero overshoot
      const m0 =
        i > 0
          ? ((y1 - y0) / span + (y0 - curve[i - 1][1]) / Math.max(1e-5, x0 - curve[i - 1][0])) * 0.5
          : (y1 - y0) / span;
      const m1 =
        i + 1 < lastIdx
          ? ((curve[i + 2][1] - y1) / Math.max(1e-5, curve[i + 2][0] - x1) + (y1 - y0) / span) * 0.5
          : (y1 - y0) / span;

      // Clamp tangents if slope changes sign at local extremum (preserves exact peak RPM & torque!)
      const d = (y1 - y0) / span;
      const t0 = d === 0 || m0 * d <= 0 ? 0 : m0;
      const t1 = d === 0 || m1 * d <= 0 ? 0 : m1;

      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;

      const val = h00 * y0 + h10 * span * t0 + h01 * y1 + h11 * span * t1;
      return Math.max(0.28, Math.min(1.02, val));
    }
  }
  return curve[lastIdx][1];
}
