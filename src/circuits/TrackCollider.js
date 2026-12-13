/**
 * Layer-Aware 3D Track Surface, Barrier Collision, Continuous Pit Lane & Lap Timing System.
 * - Handles Suzuka's Figure-8 Overpass (layer 1) / Underpass (layer 0) via progress-window locality + height weighting.
 * - Projects continuously onto Pit Lane segments (zero flicker/gaps, proper outer pit garage wall & separated pit divider wall).
 */
export class TrackCollider {
  constructor(trackData) {
    this.trackData = trackData;
    this.samples = trackData.samples;
    this.pitSamples = trackData.pitLane.samples;
    this.pitSide = trackData.pitLane.pitSide;
    this.pitWidth = trackData.pitLane.pitWidth || 6.5;
    this.N = this.samples.length;
    this.spawnFrac = typeof trackData.spawnFrac === 'number' ? trackData.spawnFrac : 0.90;
    this.spawnIdx = Math.floor(this.spawnFrac * this.N) % this.N;

    // Fast lookup from main track segment index -> pit lane sample (covers pit entry through pit exit)
    this.pitByMainIdx = new Map();
    for (const ps of this.pitSamples) {
      this.pitByMainIdx.set(ps.mainIndex, ps);
    }

    this.resetProgress();
  }

  resetProgress(preserveBestLap = false) {
    this.lastFrac = this.samples[this.spawnIdx]?.frac ?? this.spawnFrac;
    this.awaitingStartLine = this.spawnIdx !== 0;
    this.passedSectors = new Set();
    if (!preserveBestLap) {
      this.lapCount = 1;
      this.bestLapTime = null;
      this.lastCompletedLap = null;
      this.sessionLaps = [];
      this.sessionFastestLap = null;
    }
    this.currentLapTime = 0;
    this.pitServiceCooldown = 0;
  }

  getSpawnTransform() {
    const idx = this.spawnIdx;
    const s0 = this.samples[idx];
    const s1 = this.samples[(idx + 1) % this.N];
    const heading = Math.atan2(s1.x - s0.x, s1.z - s0.z);
    return {
      pos: { x: s0.x, y: s0.y, z: s0.z },
      heading,
      trackHint: { segIdx: idx, layer: s0.layer },
    };
  }

  /**
   * Projects (x, z) continuously onto the closest segment of the Pit Lane polyline.
   */
  _projectOntoPitLane(x, z) {
    const pts = this.pitSamples;
    if (!pts || pts.length < 2) return null;

    let bestDistSq = Infinity;
    let bestY = 0;
    let bestBlend = 0;
    let bestIsBox = false;

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const lenSq = abx * abx + abz * abz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / lenSq));
      const px = a.x + abx * t;
      const pz = a.z + abz * t;
      const dSq = (x - px) ** 2 + (z - pz) ** 2;

      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestY = a.y + (b.y - a.y) * t;
        bestBlend = a.blend + (b.blend - a.blend) * t;
        bestIsBox = t < 0.5 ? a.isPitBox : b.isPitBox;
      }
    }

    return {
      dist: Math.sqrt(bestDistSq),
      y: bestY,
      blend: bestBlend,
      isPitBox: bestIsBox,
    };
  }

  /**
   * Samples exact interpolated height, slope, surface type, pit box status, and guardrail/pit-wall collisions.
   */
  sampleSurface(x, z, prevY, trackHint = null) {
    const N = this.N;
    let bestIdx = 0;
    let bestScore = Infinity;

    const scoreSegment = (idx, weightY) => {
      const s = this.samples[idx];
      const dx = x - s.x;
      const dz = z - s.z;
      const dy = prevY - s.y;
      return dx * dx + dz * dz + dy * dy * weightY;
    };

    // Step 1: Local contiguous search window around previous segment index (isolates Suzuka Overpass vs Underpass!)
    if (trackHint && Number.isInteger(trackHint.segIdx)) {
      const windowRadius = 28;
      for (let off = -windowRadius; off <= windowRadius; off++) {
        const idx = (trackHint.segIdx + off + N) % N;
        const sc = scoreSegment(idx, 16.0);
        if (sc < bestScore) {
          bestScore = sc;
          bestIdx = idx;
        }
      }
    }

    // Step 2: Global fallback only if no hint or vehicle jumped far from local window
    const bestS = this.samples[bestIdx];
    const localHorizDistSq = (x - bestS.x) ** 2 + (z - bestS.z) ** 2;
    if (!trackHint || localHorizDistSq > 52 * 52) {
      bestScore = Infinity;
      for (let i = 0; i < N; i++) {
        const sc = scoreSegment(i, 56.0);
        if (sc < bestScore) {
          bestScore = sc;
          bestIdx = i;
        }
      }
    }

    // Step 3: Smooth linear projection along best segment
    const sCur = this.samples[bestIdx];
    const sNext = this.samples[(bestIdx + 1) % N];
    const sPrev = this.samples[(bestIdx - 1 + N) % N];

    const relX = x - sCur.x;
    const relZ = z - sCur.z;
    const segForwardDot = relX * sCur.tx + relZ * sCur.tz;

    let sA = sCur;
    let sB = sNext;
    let t = 0;

    if (segForwardDot >= 0) {
      const segLen = Math.hypot(sNext.x - sCur.x, sNext.z - sCur.z) || 1;
      t = Math.max(0, Math.min(1, segForwardDot / segLen));
      sA = sCur;
      sB = sNext;
    } else {
      const segLen = Math.hypot(sCur.x - sPrev.x, sCur.z - sPrev.z) || 1;
      t = Math.max(0, Math.min(1, 1 + segForwardDot / segLen));
      sA = sPrev;
      sB = sCur;
    }

    const cx = sA.x + (sB.x - sA.x) * t;
    const cy = sA.y + (sB.y - sA.y) * t;
    const cz = sA.z + (sB.z - sA.z) * t;

    const lx = sA.lx + (sB.lx - sA.lx) * t;
    const lz = sA.lz + (sB.lz - sA.lz) * t;
    const lLen = Math.hypot(lx, lz) || 1;
    const ulx = lx / lLen;
    const ulz = lz / lLen;

    const tx = sA.tx + (sB.tx - sA.tx) * t;
    const ty = sA.ty + (sB.ty - sA.ty) * t;
    const tz = sA.tz + (sB.tz - sA.tz) * t;

    // Signed lateral offset from track centerline (+ = Left, - = Right)
    const latOffset = (x - cx) * ulx + (z - cz) * ulz;
    const halfWidth = sCur.width * 0.5;
    const absLat = Math.abs(latOffset);
    const bankRad = (sA.bankRad || 0) + ((sB.bankRad || 0) - (sA.bankRad || 0)) * t;
    const tanBank = Math.tan(bankRad);
    // Banked road surface height: bankRad > 0 raises Right (-X) and lowers Left (+X)
    const clampedLat = Math.max(-(halfWidth + 1.8), Math.min(halfWidth + 1.8, latOffset));
    const bankedY = cy - clampedLat * tanBank;

    // Step 4: Continuous Pit Lane projection & zone lookup (zero gaps or flickering!)
    const pitRef = this.pitByMainIdx.get(bestIdx) || null;
    const pitProj = pitRef ? this._projectOntoPitLane(x, z) : null;

    let inPitLane = false;
    let inPitBox = false;
    let pitY = cy;

    if (pitProj && pitProj.dist <= this.pitWidth * 0.5 + 1.15) {
      inPitLane = true;
      inPitBox = pitProj.isPitBox;
      pitY = pitProj.y;
    }

    // Step 5: Surface classification & grip/drag modifiers
    let surfaceType = 'asphalt';
    let surfaceMuScale = 1.0;
    let extraRollingDrag = 0;
    let surfaceHeightY = bankedY;

    if (inPitLane) {
      surfaceType = inPitBox ? 'pitbox' : 'pit';
      surfaceMuScale = 0.96;
      surfaceHeightY = pitY;
    } else if (absLat <= halfWidth) {
      surfaceType = 'asphalt';
      surfaceMuScale = 1.0;
    } else if (absLat <= halfWidth + 1.2) {
      surfaceType = 'curb';
      surfaceMuScale = 0.93;
      surfaceHeightY = bankedY + 0.035;
    } else {
      surfaceType = 'grass';
      surfaceMuScale = 0.62;
      extraRollingDrag = 240;
    }

    // Step 6: Guardrail, Bridge Parapet, Banked Oval SAFER Wall, Outer Pit Garage Wall & Separated Pit Divider Wall Containment
    let leftBarrier = sCur.isBridge ? halfWidth + 1.35 : halfWidth + 10.5;
    let rightBarrier = sCur.isBridge ? halfWidth + 1.35 : halfWidth + 10.5;

    // On steep banked oval turns, place the outer barrier flush with the visual SAFER barrier at top of banking
    if (!sCur.isBridge && bankRad > 0.14) {
      rightBarrier = halfWidth + 1.55;
    } else if (!sCur.isBridge && bankRad < -0.14) {
      leftBarrier = halfWidth + 1.55;
    }

    // Expand outer guardrail cleanly around the entire pit lane + apron on `pitSide`!
    if (pitRef && !sCur.isBridge) {
      const pitCenterOffset = (halfWidth + 9.0) * pitRef.blend;
      const pitOuterClearance = Math.max(halfWidth + 10.5, pitCenterOffset + this.pitWidth * 0.5 + 2.2);
      if (this.pitSide > 0) leftBarrier = pitOuterClearance;
      else rightBarrier = pitOuterClearance;
    }

    let barrierHit = null;
    if (latOffset > leftBarrier) {
      const pen = latOffset - leftBarrier;
      barrierHit = {
        pushX: -ulx * pen,
        pushZ: -ulz * pen,
        normalX: -ulx,
        normalZ: -ulz,
      };
    } else if (latOffset < -rightBarrier) {
      const pen = -latOffset - rightBarrier;
      barrierHit = {
        pushX: ulx * pen,
        pushZ: ulz * pen,
        normalX: ulx,
        normalZ: ulz,
      };
    }

    // Solid Pit Wall Divider ONLY along the separated parallel middle section (blend > 0.95)
    // Open smoothly at pit entry (u < 0.20) and pit exit (u > 0.80)!
    if (!barrierHit && pitRef && pitRef.blend > 0.95 && !sCur.isBridge) {
      const wallDist = halfWidth + 3.0;
      const wallHalfThickness = 0.85; // 0.32m wall half-width + ~0.53m car body clearance
      const sideLat = latOffset * this.pitSide; // positive toward pit lane
      const delta = sideLat - wallDist;
      if (Math.abs(delta) < wallHalfThickness) {
        const pushSign = delta >= 0 ? 1 : -1; // push back into pit lane if on pit side, or back onto track if on track side
        const pen = wallHalfThickness - Math.abs(delta);
        const dir = pushSign * this.pitSide;
        barrierHit = {
          pushX: ulx * dir * pen,
          pushZ: ulz * dir * pen,
          normalX: ulx * dir,
          normalZ: ulz * dir,
        };
      }
    }

    const trackSlopeRad = Math.asin(Math.max(-0.45, Math.min(0.45, ty)));
    const distLeftWall = Math.max(0, leftBarrier - latOffset);
    const distRightWall = Math.max(0, rightBarrier + latOffset);
    const wallProximityLeft = Math.max(0, Math.min(1, 1 - distLeftWall / 14));
    const wallProximityRight = Math.max(0, Math.min(1, 1 - distRightWall / 14));
    const inMainStraightZone = Boolean(pitRef) || sCur.frac < 0.08 || sCur.frac > 0.90;

    return {
      y: surfaceHeightY,
      trackSlopeRad,
      bankRad: inPitLane ? 0 : bankRad,
      tangentX: tx,
      tangentY: ty,
      tangentZ: tz,
      leftX: ulx,
      leftZ: ulz,
      surfaceType,
      surfaceMuScale,
      extraRollingDrag,
      inPitLane,
      inPitBox,
      barrierHit,
      layer: sCur.layer,
      isBridge: sCur.isBridge,
      frac: sCur.frac,
      wallProximityLeft,
      wallProximityRight,
      inMainStraightZone,
      trackHint: { segIdx: bestIdx, layer: sCur.layer },
    };
  }

  /**
   * Advances sector checkpoints & lap timer.
   */
  updateLapProgress(dt, frac) {
    if (this.pitServiceCooldown > 0) this.pitServiceCooldown = Math.max(0, this.pitServiceCooldown - dt);

    let lapCompleted = false;
    let completedTime = null;

    if (this.awaitingStartLine) {
      // Spawning before the final corner: begin timed Lap 1 cleanly upon first crossing the control line
      if (this.lastFrac > 0.70 && frac < 0.20) {
        this.awaitingStartLine = false;
        this.currentLapTime = 0;
        this.passedSectors.clear();
      }
      this.lastFrac = frac;
      return {
        lapCompleted: false,
        completedTime: null,
        lapCount: this.lapCount,
        currentLapTime: 0,
        bestLap: this.bestLapTime,
        sessionLaps: this.sessionLaps,
        sessionFastestLap: this.sessionFastestLap,
      };
    }

    this.currentLapTime += dt;

    if (frac >= 0.22 && frac <= 0.35) this.passedSectors.add(1);
    if (frac >= 0.48 && frac <= 0.62) this.passedSectors.add(2);
    if (frac >= 0.74 && frac <= 0.88) this.passedSectors.add(3);

    if (this.lastFrac > 0.85 && frac < 0.15 && this.passedSectors.size >= 3) {
      completedTime = this.currentLapTime;
      this.lastCompletedLap = completedTime;
      if (this.bestLapTime === null || completedTime < this.bestLapTime) {
        this.bestLapTime = completedTime;
      }
      const completedLapNum = this.lapCount;
      this.sessionLaps.push({ lap: completedLapNum, time: completedTime });
      if (this.sessionFastestLap === null || completedTime < this.sessionFastestLap.time) {
        this.sessionFastestLap = { lap: completedLapNum, time: completedTime };
      }
      this.lapCount += 1;
      this.currentLapTime = 0;
      this.passedSectors.clear();
      lapCompleted = true;
    }

    this.lastFrac = frac;
    return {
      lapCompleted,
      completedTime,
      lapCount: this.lapCount,
      currentLapTime: this.currentLapTime,
      bestLap: this.bestLapTime,
      sessionLaps: this.sessionLaps,
      sessionFastestLap: this.sessionFastestLap,
    };
  }
}
