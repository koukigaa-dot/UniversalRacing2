import { REAL_CIRCUIT_GEOMETRIES } from './RealCircuitGeometries.js';

const _cache = new Map();

/**
 * Per-layout spawn fraction positioned on the straight approach right before
 * each circuit's final corner (the corner directly preceding the control line).
 */
export const LAYOUT_SPAWN_FRAC = {
  suzuka_full: 0.858,      // Approach before Casio Triangle chicane
  fuji_gp: 0.780,          // Approach before Panasonic Corner (Final Corner)
  tsukuba_tc2000: 0.775,   // Back straight before Final Sweeping Right
  autopolis_full: 0.832,   // Approach before Final Right Corner
  nur_nordschleife: 0.979, // Straight before final left corner onto start/finish
  nur_gp: 0.870,           // Straight before Coca-Cola Kurve (Final Corner)
  nur_24h: 0.965,          // Approach before Hohenrain Chicane
  spa_gp: 0.935,           // Straight before Bus Stop Chicane
  sarthe_24h: 0.953,       // Approach before Ford Chicanes
  interlagos_gp: 0.888,    // Subida dos Boxes approach before T14/15 Arquibancadas
  monza_gp: 0.812,         // Back straight before Curva Parabolica (Alboreto)
  brands_gp: 0.845,        // Straight before Clearways / Clark Curve
  silverstone_gp: 0.896,   // Approach before Vale / Club final complex
  catalunya_gp: 0.845,     // Approach before Turn 14 (New Holland)
  laguna_full: 0.902,      // Straight before Turn 11 Hairpin
  rbr_gp: 0.862,           // Approach before Turn 10 (Final Corner)
  watkins_glen_gp: 0.896,  // Straight before Turn 11 Final Corner
  bathurst_gp: 0.932,      // Conrod/Chase exit straight before Murray's Corner
  road_atlanta_gp: 0.908,  // Approach before Turn 12 downhill final corner
  yas_marina_gp: 0.916,    // Straight before Turn 16 Final Corner
  montreal_gp: 0.912,      // Back straight before Wall of Champions Chicane
  sugo_gp: 0.727,          // Approach before SUGO uphill 10% Final Corner
  okayama_gp: 0.882,       // Straight before Okayama Final Corner
  willow_springs_gp: 0.778,// Straight before Turn 8-9 sweeping final complex
  motegi_road: 0.882,      // Straight before Victory Corner chicane
  daytona_road: 0.770,     // Exit of Le Mans Chicane before NASCAR Turn 3-4
  daytona_oval: 0.676,     // Backstretch approach before NASCAR Turn 3-4
  route20_oval: 0.996,     // Dead-flat straight ~190m before start/finish line facing the full 20km straight!
};

function smoothStep01(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Computes signed banking angle in radians for circuits with banked oval sections.
 * Positive bankRad = Right (-X) edge raised higher than Left (+X) edge (banked for CCW left turns like Daytona).
 */
function computeBankingRad(layoutId, frac) {
  const DEG2RAD = Math.PI / 180;
  const f = ((frac % 1) + 1) % 1;

  // Helper: smooth plateau in degrees over [a, b] with transition ramps [a-ramp, a] and [b, b+ramp]
  const plateauDeg = (x, start, end, ramp, peakDeg) => {
    if (x < start - ramp || x > end + ramp) return 0;
    if (x < start) return peakDeg * smoothStep01((x - (start - ramp)) / ramp);
    if (x > end) return peakDeg * smoothStep01((end + ramp - x) / ramp);
    return peakDeg;
  };

  if (layoutId === 'daytona_oval') {
    // Real Daytona International Speedway: 31° Turns 1-2 & 3-4, 18° Tri-Oval frontstretch, 3° backstretch
    let deg = 3.0;
    // Tri-oval frontstretch (wraps around frac=0: 0.94..1.00 and 0.00..0.11)
    const fWrap = f > 0.5 ? f - 1 : f; // [-0.5, 0.5]
    deg = Math.max(deg, plateauDeg(fWrap, -0.025, 0.085, 0.045, 18.0));
    // Turns 1 & 2 (31°)
    deg = Math.max(deg, plateauDeg(f, 0.255, 0.415, 0.045, 31.0));
    // Turns 3 & 4 (31°)
    deg = Math.max(deg, plateauDeg(f, 0.705, 0.885, 0.045, 31.0));
    return deg * DEG2RAD;
  }

  if (layoutId === 'daytona_road') {
    // Real Daytona 24h Road Course: 18° Tri-Oval frontstretch, 0° infield & bus stop, 31° NASCAR Turns 1-2 & 3-4
    let deg = 0.0;
    const fWrap = f > 0.5 ? f - 1 : f;
    deg = Math.max(deg, plateauDeg(fWrap, -0.02, 0.055, 0.035, 18.0));
    // NASCAR Turns 1 & 2 (31°)
    deg = Math.max(deg, plateauDeg(f, 0.49, 0.585, 0.035, 31.0));
    // NASCAR Turns 3 & 4 (31°)
    deg = Math.max(deg, plateauDeg(f, 0.81, 0.905, 0.035, 31.0));
    return deg * DEG2RAD;
  }

  return 0;
}

/**
 * Procedurally constructs the Special Stage Route 20 supersonic test oval:
 * - Two exact 20,000 m (20 km) dead-straight 6-lane stretches (roadWidth 22 m)
 * - Two R = 1,200 m banked turns (32° max banking with smooth 400 m entry/exit ramps)
 * - Start/Finish line placed 450 m onto the main straight so spawning at frac=0.994 starts on dead-flat straight!
 */
function buildRoute20Oval() {
  const straightLen = 20600; // 600m flat run-up & bank-exit + exact 20,000m (20km) straight past start/finish!
  const turnRadius = 1200;
  const turnArcLen = Math.PI * turnRadius; // ~3769.91 m
  const totalLength = straightLen * 2 + turnArcLen * 2; // ~48,739.82 m
  const startOffsetM = 600; // Start/Finish sits at z=600m (well past 320m bank-exit ramp -> dead flat spawn!)
  const roadWidth = 22;
  const maxBankRad = (32 * Math.PI) / 180;
  const totalSamples = 2400;
  const samples = [];

  const evalPointAtDist = (rawDist) => {
    const d = ((rawDist + startOffsetM) % totalLength + totalLength) % totalLength;
    let x = 0, z = 0, tx = 0, tz = 1, bankRad = 0, curvature = 0;

    if (d < straightLen) {
      // Main 20km Straight (+Z along x = 0)
      x = 0;
      z = d;
      tx = 0;
      tz = 1;
      // Smooth bank exit ramp in first 320m, entry ramp in last 320m (spawn at z~405m is 100% flat!)
      if (d < 320) {
        bankRad = maxBankRad * (1 - smoothStep01(d / 320));
      } else if (d > straightLen - 320) {
        bankRad = maxBankRad * smoothStep01((d - (straightLen - 320)) / 320);
      }
    } else if (d < straightLen + turnArcLen) {
      // North Banked Turn (CCW left turn around center (turnRadius, straightLen) so +X is Left!)
      // Three.js +X is Left when moving +Z, so a Left turn curves toward +X!
      const s = d - straightLen;
      const theta = s / turnRadius; // 0 .. PI
      x = turnRadius * (1 - Math.cos(theta));
      z = straightLen + turnRadius * Math.sin(theta);
      tx = Math.sin(theta);
      tz = Math.cos(theta);
      bankRad = maxBankRad;
      curvature = -1 / turnRadius;
    } else if (d < straightLen * 2 + turnArcLen) {
      // Back 20km Straight (-Z along x = 2 * turnRadius)
      const s = d - (straightLen + turnArcLen);
      x = turnRadius * 2;
      z = straightLen - s;
      tx = 0;
      tz = -1;
      if (s < 350) {
        bankRad = maxBankRad * (1 - smoothStep01(s / 350));
      } else if (s > straightLen - 350) {
        bankRad = maxBankRad * smoothStep01((s - (straightLen - 350)) / 350);
      }
    } else {
      // South Banked Turn (CCW left turn around center (turnRadius, 0))
      const s = d - (straightLen * 2 + turnArcLen);
      const theta = s / turnRadius; // 0 .. PI
      x = turnRadius * (1 + Math.cos(theta));
      z = -turnRadius * Math.sin(theta);
      tx = -Math.sin(theta);
      tz = -Math.cos(theta);
      bankRad = maxBankRad;
      curvature = -1 / turnRadius;
    }

    const lx = tz;
    const lz = -tx;
    const bankCenterLift = (roadWidth * 0.5) * Math.abs(Math.tan(bankRad));
    return { x, y: bankCenterLift, z, tx, ty: 0, tz, lx, lz, bankRad, curvature };
  };

  for (let i = 0; i < totalSamples; i++) {
    const frac = i / totalSamples;
    const dist = frac * totalLength;
    const pt = evalPointAtDist(dist);
    samples.push({
      index: i,
      x: pt.x,
      y: pt.y,
      z: pt.z,
      tx: pt.tx,
      ty: pt.ty,
      tz: pt.tz,
      lx: pt.lx,
      lz: pt.lz,
      curvature: pt.curvature,
      bankRad: pt.bankRad,
      dist,
      frac,
      width: roadWidth,
      isBridge: false,
      isUnderpass: false,
      layer: 0,
    });
  }

  const spec = {
    roadWidth,
    pitSide: 1, // Inner apron (+X Left side of main straight)
    hasOverpass: false,
    sceneryStyle: 'testcourse',
    targetLengthM: Math.round(totalLength),
    isSupersonicTestCourse: true,
  };

  const pitLane = buildPitLaneSamples(samples, totalLength, spec);
  return {
    layoutId: 'route20_oval',
    spec,
    samples,
    totalLength,
    pitLane,
    spawnFrac: LAYOUT_SPAWN_FRAC.route20_oval,
  };
}

/**
 * Evaluates a real-world 1:1 meter circuit geometry from RealCircuitGeometries.js
 * into dense, smooth closed Catmull-Rom track samples + an accurately proportioned Pit Lane.
 * Pure JS (no Three.js dependency) so TrackCollider & Node verification tests run directly.
 */
export function buildTrackSamples(layoutId) {
  if (_cache.has(layoutId)) return _cache.get(layoutId);

  if (layoutId === 'route20_oval') {
    const built = buildRoute20Oval();
    _cache.set(layoutId, built);
    return built;
  }

  const geom = REAL_CIRCUIT_GEOMETRIES[layoutId] || REAL_CIRCUIT_GEOMETRIES.suzuka_full;
  const pts = geom.points.map((pt) => ({
    x: pt[0],
    z: pt[1],
    y: pt[2] || 0,
    ...(pt[3] || {}),
  }));
  const M = pts.length;

  // Estimate real perimeter in meters
  let rawLen = 0;
  for (let i = 0; i < M; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % M];
    rawLen += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }

  // Smooth sample density (~6-8m per segment; capped at 2600 for 25km Nurburgring 24h to sustain 60 FPS)
  const totalSamples = Math.min(2600, Math.max(360, Math.round(rawLen / 6.5)));
  const samples = [];

  // Centripetal-friendly Catmull-Rom spline interpolation (clamped tension for sharp chicanes)
  const catmull = (p0, p1, p2, p3, t) => {
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      0.5 *
      (2 * p1 +
        (-p0 + p2) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
    );
  };

  for (let i = 0; i < totalSamples; i++) {
    const u = (i / totalSamples) * M;
    const idx1 = Math.floor(u) % M;
    const t = u - Math.floor(u);
    const idx0 = (idx1 - 1 + M) % M;
    const idx2 = (idx1 + 1) % M;
    const idx3 = (idx1 + 2) % M;

    const p0 = pts[idx0];
    const p1 = pts[idx1];
    const p2 = pts[idx2];
    const p3 = pts[idx3];

    const x = catmull(p0.x, p1.x, p2.x, p3.x, t);
    const y = catmull(p0.y, p1.y, p2.y, p3.y, t);
    const z = catmull(p0.z, p1.z, p2.z, p3.z, t);

    // Bridge & Underpass layer propagation (strictly separates Suzuka Overpass layer=1 vs Underpass layer=0)
    const isBridge =
      Boolean(p1.bridge && p2.bridge) ||
      (Boolean(p1.bridge) && t < 0.65) ||
      (Boolean(p2.bridge) && t > 0.35);
    const isUnderpass = Boolean(p1.underpass) || Boolean(p2.underpass);
    const layer = isBridge ? 1 : 0;

    const frac = i / totalSamples;
    const bankRad = computeBankingRad(layoutId, frac);
    // Raise centerline so inner apron stays flush with flat ground/pit lane while outer edge banks upward!
    const bankCenterLift = (geom.roadWidth * 0.5) * Math.abs(Math.tan(bankRad));

    samples.push({
      index: i,
      x,
      y: y + bankCenterLift,
      z,
      tx: 0,
      ty: 0,
      tz: 1,
      lx: 1, // +X Left unit vector on horizontal road plane
      lz: 0,
      curvature: 0,
      bankRad,
      dist: 0,
      frac,
      width: geom.roadWidth,
      isBridge,
      isUnderpass,
      layer,
    });
  }

  // Compute tangents, left vectors, signed curvature, and cumulative real distance
  let accDist = 0;
  for (let i = 0; i < totalSamples; i++) {
    const prev = samples[(i - 1 + totalSamples) % totalSamples];
    const cur = samples[i];
    const next = samples[(i + 1) % totalSamples];

    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    cur.tx = dx / len;
    cur.ty = dy / len;
    cur.tz = dz / len;

    // Horizontal Left vector: up(0,1,0) x tangent(tx,0,tz) = (tz, 0, -tx)
    const hLen = Math.hypot(cur.tx, cur.tz) || 1;
    cur.lx = cur.tz / hLen;
    cur.lz = -cur.tx / hLen;

    const v1x = cur.x - prev.x;
    const v1z = cur.z - prev.z;
    const v2x = next.x - cur.x;
    const v2z = next.z - cur.z;
    const l1 = Math.hypot(v1x, v1z) || 1;
    const l2 = Math.hypot(v2x, v2z) || 1;
    const cross = (v1x * v2z - v1z * v2x) / (l1 * l2);
    cur.curvature = cross / Math.max(1, (l1 + l2) * 0.5);

    if (i > 0) {
      accDist += Math.hypot(cur.x - prev.x, cur.y - prev.y, cur.z - prev.z);
    }
    cur.dist = accDist;
  }

  const last = samples[totalSamples - 1];
  const first = samples[0];
  const totalLength = accDist + Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z);

  const spec = {
    roadWidth: geom.roadWidth,
    pitSide: geom.pitSide,
    hasOverpass: Boolean(geom.hasOverpass),
    sceneryStyle: geom.sceneryStyle,
    targetLengthM: Math.round(totalLength),
  };

  const pitLane = buildPitLaneSamples(samples, totalLength, spec);

  const result = {
    layoutId,
    spec,
    samples,
    totalLength,
    pitLane,
    spawnFrac: LAYOUT_SPAWN_FRAC[layoutId] ?? 0.90,
  };
  _cache.set(layoutId, result);
  return result;
}

/**
 * Builds a realistically proportioned ~320-440m Pit Lane alongside the Start/Finish straight
 * (using real meters so 25km Nürburgring 24h and 2km Tsukuba both get crisp pit lanes!).
 */
function buildPitLaneSamples(samples, totalLength, spec) {
  const N = samples.length;
  const avgSegLen = totalLength / N;
  const maxPitHalfSegs = Math.floor(N * 0.09);
  const backSegs = Math.min(maxPitHalfSegs, Math.max(14, Math.round(210 / avgSegLen)));
  const fwdSegs = Math.min(maxPitHalfSegs, Math.max(12, Math.round(180 / avgSegLen)));

  const startIdx = (N - backSegs) % N;
  const totalPitSegs = backSegs + fwdSegs + 1;

  const pitOffset = spec.roadWidth * 0.5 + 9.0;
  const pitSide = spec.pitSide;
  const pitSamples = [];

  for (let i = 0; i < totalPitSegs; i++) {
    const mainIdx = (startIdx + i) % N;
    const s = samples[mainIdx];
    const u = i / Math.max(1, totalPitSegs - 1);

    let blend = 1.0;
    if (u < 0.20) {
      const k = u / 0.20;
      blend = k * k * (3 - 2 * k);
    } else if (u > 0.80) {
      const k = (1 - u) / 0.20;
      blend = k * k * (3 - 2 * k);
    }

    const offset = pitOffset * blend * pitSide;
    const isPitBox = u >= 0.30 && u <= 0.70;
    // Keep pit lane smoothly aligned with the flat inner apron height on banked tri-ovals
    const innerEdgeDrop = (spec.roadWidth * 0.5) * Math.tan(s.bankRad || 0) * pitSide;

    pitSamples.push({
      x: s.x + s.lx * offset,
      y: s.y - innerEdgeDrop + 0.03,
      z: s.z + s.lz * offset,
      lx: s.lx,
      lz: s.lz,
      tx: s.tx,
      ty: s.ty,
      tz: s.tz,
      width: 6.5,
      isPitBox,
      blend,
      mainIndex: mainIdx,
    });
  }

  return {
    samples: pitSamples,
    pitSide,
    pitWidth: 6.5,
  };
}

export function getAllLayoutIds() {
  return [...Object.keys(REAL_CIRCUIT_GEOMETRIES), 'route20_oval'];
}
