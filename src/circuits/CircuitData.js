import { REAL_CIRCUIT_GEOMETRIES } from './RealCircuitGeometries.js';

const _cache = new Map();

/**
 * Evaluates a real-world 1:1 meter circuit geometry from RealCircuitGeometries.js
 * into dense, smooth closed Catmull-Rom track samples + an accurately proportioned Pit Lane.
 * Pure JS (no Three.js dependency) so TrackCollider & Node verification tests run directly.
 */
export function buildTrackSamples(layoutId) {
  if (_cache.has(layoutId)) return _cache.get(layoutId);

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

    samples.push({
      index: i,
      x,
      y,
      z,
      tx: 0,
      ty: 0,
      tz: 1,
      lx: 1, // +X Left unit vector on horizontal road plane
      lz: 0,
      curvature: 0,
      dist: 0,
      frac: i / totalSamples,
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

    pitSamples.push({
      x: s.x + s.lx * offset,
      y: s.y + 0.03,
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
  return Object.keys(REAL_CIRCUIT_GEOMETRIES);
}
