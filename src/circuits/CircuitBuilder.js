import * as THREE from 'three';

function createAsphaltRoadTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Deep motorsport tarmac base
  ctx.fillStyle = '#242830';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle darker rubbered-in racing line near center
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0.0, 'rgba(0,0,0,0.12)');
  grad.addColorStop(0.25, 'rgba(10,12,16,0.28)');
  grad.addColorStop(0.5, 'rgba(30,34,42,0.05)');
  grad.addColorStop(0.75, 'rgba(10,12,16,0.28)');
  grad.addColorStop(1.0, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Aggregate grain
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 26 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Crisp FIA white track boundary lines
  ctx.fillStyle = '#eef3f9';
  ctx.fillRect(10, 0, 12, 512);
  ctx.fillRect(490, 0, 12, 512);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function createCurbTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e01b2f';
  ctx.fillRect(0, 0, 64, 128);
  ctx.fillStyle = '#f2f5fa';
  ctx.fillRect(0, 128, 64, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createStartFinishTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  const sq = 16;
  for (let y = 0; y < 64; y += sq) {
    for (let x = 0; x < 256; x += sq) {
      ctx.fillStyle = (x / sq + y / sq) % 2 === 0 ? '#ffffff' : '#14171d';
      ctx.fillRect(x, y, sq, sq);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function createPitBoxTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2a2f38';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#ffbf24';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 12, 220, 232);

  ctx.fillStyle = 'rgba(255, 191, 36, 0.14)';
  ctx.fillRect(24, 18, 208, 220);

  ctx.fillStyle = '#f2f5fa';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PIT', 128, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createGrassTexture(style) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  const baseColor = style === 'dry' ? '#7a7052' : style === 'mountain' ? '#3d5e37' : '#355931';
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const delta = (Math.random() - 0.5) * 24;
    ctx.fillStyle =
      style === 'dry'
        ? `rgb(${122 + delta}, ${112 + delta}, ${80 + delta})`
        : `rgb(${52 + delta}, ${88 + delta}, ${48 + delta})`;
    ctx.fillRect(x, y, 3, 3);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createSignTexture(label, bg = '#151c2a', accent = '#e6192e') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 96);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 256, 14);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 56);
  return new THREE.CanvasTexture(c);
}

/**
 * Generates an entire 3D circuit with:
 * - Zero-overlap unified 2D heightfield terrain mesh (never pokes through roads or folds at hairpins!)
 * - Asphalt road ribbon + subtle roadbed lip
 * - Curbs, Suzuka overpass bridge & piers
 * - Spline-following Pit Lane, Pit Boxes, Curved Pit Wall & Pit Garages
 * - Continuous guardrails + InstancedMesh tire barriers, signs & trees seated accurately on terrain
 */
export function buildCircuitSceneGroup(trackData, circuitMeta) {
  const group = new THREE.Group();
  const samples = trackData.samples;
  const spec = trackData.spec;

  const roadTex = createAsphaltRoadTexture();
  const curbTex = createCurbTexture();
  const grassTex = createGrassTexture(spec.sceneryStyle);
  const pitTex = createPitBoxTexture();

  // 1. Unified 2D Heightfield Terrain Mesh (follows layer=0 road heights smoothly & stays safely below all roads/pit lanes)
  const terrain = _buildHeightfieldTerrain(samples, trackData.pitLane, grassTex, spec.sceneryStyle);
  terrain.mesh.userData.isTerrain = true;
  group.userData.sampleTerrainY = terrain.sampleY;
  group.add(terrain.mesh);

  // 2. Main Asphalt Road Ribbon + subtle dark asphalt roadbed edge (prevents any seam gap at steep terrain transitions)
  const roadRibbon = _buildRoadRibbon(samples, roadTex);
  roadRibbon.userData.isRoadSurface = true;
  group.add(roadRibbon);

  // 3. Bridge / Overpass Deck, Parapets & Support Piers (Suzuka Crossover!)
  if (spec.hasOverpass) {
    group.add(_buildBridgeStructures(samples));
  }

  // 4. Red/White Apex & Exit Curbs
  const curbs = _buildCurbs(samples, curbTex);
  curbs.userData.isRoadSurface = true;
  group.add(curbs);

  // 5. Pit Lane, Pit Boxes, Spline-Following Pit Wall & Pit Garage Building
  group.add(_buildPitComplex(trackData.pitLane, samples, pitTex));

  // 6. Start/Finish Checkered Line, Overhead Gantry & Main Grandstand
  group.add(_buildStartArea(samples, spec, circuitMeta, terrain.sampleY));

  // 7. Continuous Guardrail Ribbons (skipping pit lane opening & bridge decks)
  group.add(_buildGuardrails(samples, trackData.pitLane));

  // 8. Instanced Tire Barriers, Trackside Signboards & Forest Trees (grounded cleanly on terrain.sampleY)
  group.add(_buildInstancedScenery(samples, trackData.pitLane, spec.sceneryStyle, terrain.sampleY));

  return group;
}

/**
 * Builds a single smooth non-self-intersecting 2D heightfield grid covering the entire circuit + margin.
 * Strictly ignores `isBridge` (layer 1) segments so terrain stays cleanly below Suzuka's overpass bridge,
 * and depresses vertices underneath all layer=0 road & pit lane corridors so terrain NEVER clips through asphalt!
 */
function _buildHeightfieldTerrain(samples, pitLane, grassTex, sceneryStyle = 'open') {
  const isFlatTestCourse = sceneryStyle === 'testcourse';
  const groundRoadPts = [];
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;

  // Decimate slightly for super-fast spatial hashing on 25km tracks while preserving full accuracy
  const stride = Math.max(1, Math.floor(samples.length / 750));
  for (let i = 0; i < samples.length; i += stride) {
    const s = samples[i];
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.z < minZ) minZ = s.z;
    if (s.z > maxZ) maxZ = s.z;
    if (!s.isBridge) {
      const bankDrop = (s.width * 0.5) * Math.abs(Math.tan(s.bankRad || 0));
      groundRoadPts.push({ x: s.x, y: s.y - bankDrop, z: s.z, halfW: s.width * 0.5 });
    }
  }
  for (const p of pitLane.samples) {
    groundRoadPts.push({ x: p.x, y: p.y, z: p.z, halfW: p.width * 0.5 + 1.0 });
  }

  const margin = 260;
  minX -= margin;
  maxX += margin;
  minZ -= margin;
  maxZ += margin;

  const spanX = Math.max(400, maxX - minX);
  const spanZ = Math.max(400, maxZ - minZ);

  // Build coarse spatial hash for O(1) nearest-road queries per terrain vertex
  const cellSize = 60;
  const gridMap = new Map();
  const cellKey = (cx, cz) => `${cx},${cz}`;

  for (const pt of groundRoadPts) {
    const cx = Math.floor(pt.x / cellSize);
    const cz = Math.floor(pt.z / cellSize);
    const key = cellKey(cx, cz);
    if (!gridMap.has(key)) gridMap.set(key, []);
    gridMap.get(key).push(pt);
  }

  // Fallback global subset (every 6th ground point) for far corners of the terrain
  const coarsePts = groundRoadPts.filter((_, i) => i % 6 === 0);

  const computeHeightAt = (x, z) => {
    const cx = Math.floor(x / cellSize);
    const cz = Math.floor(z / cellSize);

    let sumW = 0;
    let sumWY = 0;
    let minDist = Infinity;
    let nearestY = 0;
    let nearestHalfW = 7;

    // Search 5x5 cell neighborhood (±150m)
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const bucket = gridMap.get(cellKey(cx + dx, cz + dz));
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const pt = bucket[k];
          const d2 = (x - pt.x) ** 2 + (z - pt.z) ** 2;
          const d = Math.sqrt(d2);
          if (d < minDist) {
            minDist = d;
            nearestY = pt.y;
            nearestHalfW = pt.halfW;
          }
          const w = 1 / (d2 + 45);
          sumW += w;
          sumWY += w * pt.y;
        }
      }
    }

    // Far from track: fall back to global IDW so distant hills transition seamlessly without flat cliffs
    if (sumW === 0) {
      for (let k = 0; k < coarsePts.length; k++) {
        const pt = coarsePts[k];
        const d2 = (x - pt.x) ** 2 + (z - pt.z) ** 2;
        if (d2 < minDist * minDist) {
          minDist = Math.sqrt(d2);
          nearestY = pt.y;
          nearestHalfW = pt.halfW;
        }
        const w = 1 / (d2 + 250);
        sumW += w;
        sumWY += w * pt.y;
      }
    }

    let h = sumW > 0 ? sumWY / sumW : 0;

    // Subtle natural rolling hills only far away from the circuit (> 48m from asphalt)
    if (!isFlatTestCourse && minDist > 48) {
      const hillBlend = Math.min(1, (minDist - 48) / 140);
      const undulation =
        Math.sin(x * 0.008) * Math.cos(z * 0.008) * 6.5 +
        Math.sin(x * 0.021 + z * 0.017) * 2.5;
      h += undulation * hillBlend;
    }

    if (isFlatTestCourse) {
      return -0.35;
    }

    // STRICT ROAD CLEARANCE: guarantee terrain sits cleanly beneath road & shoulder so zero grass pokes through asphalt!
    const roadClearanceRadius = nearestHalfW + 14.0;
    if (minDist < roadClearanceRadius) {
      const t = Math.max(0, Math.min(1, (minDist - (nearestHalfW + 2.5)) / 11.5));
      const smooth = t * t * (3 - 2 * t);
      const safeUnderRoad = nearestY - 0.55;
      const safeShoulder = nearestY - 0.14;
      const targetMax = safeUnderRoad * (1 - smooth) + safeShoulder * smooth;
      h = Math.min(h, targetMax) * (1 - smooth * 0.35) + Math.min(h, targetMax) * (smooth * 0.35);
      // Right under the road corridor, lock tightly below road surface to prevent steep hillside spikes
      if (minDist < nearestHalfW + 4.0) {
        h = Math.min(h, nearestY - 0.45);
      }
    }

    return h;
  };

  // Build clean regular grid mesh (128x128 segments -> ~32k tris, 1 draw call, zero self-intersection!)
  const segX = 128;
  const segZ = 128;
  const cols = segX + 1;
  const rows = segZ + 1;
  const heights = new Float32Array(cols * rows);

  const geo = new THREE.PlaneGeometry(spanX, spanZ, segX, segZ);
  geo.rotateX(-Math.PI / 2);

  const posAttr = geo.attributes.position;
  const cxMid = (minX + maxX) * 0.5;
  const czMid = (minZ + maxZ) * 0.5;

  for (let iz = 0; iz < rows; iz++) {
    for (let ix = 0; ix < cols; ix++) {
      const idx = iz * cols + ix;
      const wx = posAttr.getX(idx) + cxMid;
      const wz = posAttr.getZ(idx) + czMid;
      const wy = computeHeightAt(wx, wz);
      heights[idx] = wy;
      posAttr.setXYZ(idx, wx, wy, wz);
    }
  }
  geo.computeVertexNormals();

  const tex = grassTex.clone();
  tex.needsUpdate = true;
  tex.repeat.set(spanX / 34, spanZ / 34);

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.94,
    metalness: 0.02,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;

  // Fast bilinear lookup into the baked terrain grid for placing trees & grandstands accurately
  const sampleY = (x, z) => {
    const u = ((x - minX) / spanX) * segX;
    const v = ((z - minZ) / spanZ) * segZ;
    const ix = Math.max(0, Math.min(segX - 1, Math.floor(u)));
    const iz = Math.max(0, Math.min(segZ - 1, Math.floor(v)));
    const fx = Math.max(0, Math.min(1, u - ix));
    const fz = Math.max(0, Math.min(1, v - iz));
    const h00 = heights[iz * cols + ix];
    const h10 = heights[iz * cols + ix + 1];
    const h01 = heights[(iz + 1) * cols + ix];
    const h11 = heights[(iz + 1) * cols + ix + 1];
    const h0 = h00 + (h10 - h00) * fx;
    const h1 = h01 + (h11 - h01) * fx;
    return h0 + (h1 - h0) * fz;
  };

  return { mesh, sampleY };
}

function _buildRoadRibbon(samples, roadTex) {
  const group = new THREE.Group();
  const N = samples.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  // Subtle dark embankment skirt (only 2.2m wide, sloping down -0.75m cleanly into heightfield terrain, excluding bridges)
  const bedPos = [];
  const bedIdx = [];
  let bedVert = 0;

  for (let i = 0; i <= N; i++) {
    const s = samples[i % N];
    const hw = s.width * 0.5;
    const tanB = Math.tan(s.bankRad || 0);
    const yLeft = s.y - hw * tanB;
    const yRight = s.y + hw * tanB;
    const dist = i === N ? samples[N - 1].dist + 6.5 : s.dist;
    const vCoord = dist / 14;

    positions.push(s.x + s.lx * hw, yLeft, s.z + s.lz * hw);
    positions.push(s.x - s.lx * hw, yRight, s.z - s.lz * hw);
    uvs.push(0, vCoord, 1, vCoord);

    if (i < N) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);

      const sNext = samples[(i + 1) % N];
      if (!s.isBridge && !sNext.isBridge) {
        const hwNext = sNext.width * 0.5;
        const tanBNext = Math.tan(sNext.bankRad || 0);
        const skirtOut = 2.6;
        for (const side of [1, -1]) {
          const base = bedVert;
          const edgeY0 = s.y - side * hw * tanB;
          const edgeY1 = sNext.y - side * hwNext * tanB;
          const groundY0 = s.y - hw * Math.abs(tanB) - 0.85;
          const groundY1 = sNext.y - hwNext * Math.abs(tanB) - 0.85;
          const outerOff0 = Math.abs(s.bankRad || 0) > 0.08 && side * (s.bankRad || 0) < 0 ? hw + 4.8 : hw + skirtOut;
          const outerOff1 = Math.abs(sNext.bankRad || 0) > 0.08 && side * (sNext.bankRad || 0) < 0 ? hwNext + 4.8 : hwNext + skirtOut;
          bedPos.push(
            s.x + s.lx * hw * side, edgeY0 - 0.02, s.z + s.lz * hw * side,
            s.x + s.lx * outerOff0 * side, Math.min(edgeY0 - 0.85, groundY0), s.z + s.lz * outerOff0 * side,
            sNext.x + sNext.lx * hwNext * side, edgeY1 - 0.02, sNext.z + sNext.lz * hwNext * side,
            sNext.x + sNext.lx * outerOff1 * side, Math.min(edgeY1 - 0.85, groundY1), sNext.z + sNext.lz * outerOff1 * side
          );
          if (side > 0) bedIdx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
          else bedIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
          bedVert += 4;
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: roadTex,
    roughness: 0.82,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const roadMesh = new THREE.Mesh(geo, mat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  if (bedPos.length > 0) {
    const bedGeo = new THREE.BufferGeometry();
    bedGeo.setAttribute('position', new THREE.Float32BufferAttribute(bedPos, 3));
    bedGeo.setIndex(bedIdx);
    bedGeo.computeVertexNormals();
    const bedMat = new THREE.MeshStandardMaterial({
      color: 0x3b4536,
      roughness: 0.95,
      side: THREE.DoubleSide,
    });
    const bedMesh = new THREE.Mesh(bedGeo, bedMat);
    bedMesh.receiveShadow = true;
    group.add(bedMesh);
  }

  return group;
}

function _buildBridgeStructures(samples) {
  const group = new THREE.Group();
  const N = samples.length;
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x9aa3b0, roughness: 0.8, metalness: 0.08, side: THREE.DoubleSide });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x363e4a, roughness: 0.55, metalness: 0.45 });
  const parapetMat = new THREE.MeshStandardMaterial({ color: 0xdce3ee, roughness: 0.65 });

  const positions = [];
  const indices = [];
  let vIdx = 0;
  const bridgeIndices = [];

  for (let i = 0; i < N; i++) {
    const s0 = samples[i];
    const s1 = samples[(i + 1) % N];
    if (!s0.isBridge && !s1.isBridge) continue;
    bridgeIndices.push(i);

    const hw = s0.width * 0.5 + 1.45;
    const deckBottom = -1.35;
    const parapetTop = 1.15;

    const addQuad = (p0, p1, p2, p3) => {
      const b = vIdx;
      positions.push(...p0, ...p1, ...p2, ...p3);
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      vIdx += 4;
    };

    const l0x = s0.x + s0.lx * hw, l0z = s0.z + s0.lz * hw;
    const r0x = s0.x - s0.lx * hw, r0z = s0.z - s0.lz * hw;
    const l1x = s1.x + s1.lx * hw, l1z = s1.z + s1.lz * hw;
    const r1x = s1.x - s1.lx * hw, r1z = s1.z - s1.lz * hw;

    addQuad([r0x, s0.y + deckBottom, r0z], [l0x, s0.y + deckBottom, l0z], [r1x, s1.y + deckBottom, r1z], [l1x, s1.y + deckBottom, l1z]);
    addQuad([l0x, s0.y + deckBottom, l0z], [l0x, s0.y + parapetTop, l0z], [l1x, s1.y + deckBottom, l1z], [l1x, s1.y + parapetTop, l1z]);
    addQuad([r0x, s0.y + parapetTop, r0z], [r0x, s0.y + deckBottom, r0z], [r1x, s1.y + parapetTop, r1z], [r1x, s1.y + deckBottom, r1z]);
  }

  if (positions.length > 0) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const deckMesh = new THREE.Mesh(geo, concreteMat);
    deckMesh.castShadow = true;
    deckMesh.receiveShadow = true;
    group.add(deckMesh);
  }

  if (bridgeIndices.length > 8) {
    const pierPositions = [
      bridgeIndices[Math.floor(bridgeIndices.length * 0.14)],
      bridgeIndices[Math.floor(bridgeIndices.length * 0.86)],
    ];
    for (const idx of pierPositions) {
      const s = samples[idx];
      const hw = s.width * 0.5 + 1.0;
      for (const side of [-1, 1]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(1.8, 16, 1.8), steelMat);
        pier.position.set(s.x + s.lx * hw * side, s.y - 9.0, s.z + s.lz * hw * side);
        pier.castShadow = true;
        group.add(pier);
      }
      const signBeam = new THREE.Mesh(new THREE.BoxGeometry(s.width + 2.8, 0.9, 0.7), parapetMat);
      signBeam.position.set(s.x, s.y + 4.8, s.z);
      signBeam.rotation.y = Math.atan2(s.tx, s.tz);
      group.add(signBeam);
    }
  }

  return group;
}

function _buildCurbs(samples, curbTex) {
  const N = samples.length;
  const positions = [];
  const uvs = [];
  const indices = [];
  let vIdx = 0;

  for (let i = 0; i < N; i++) {
    const s0 = samples[i];
    const s1 = samples[(i + 1) % N];
    if (Math.abs(s0.curvature) < 0.0028 && Math.abs(s1.curvature) < 0.0028) continue;

    const hw0 = s0.width * 0.5;
    const hw1 = s1.width * 0.5;
    const curbW = 1.15;
    const v0 = s0.dist / 3.2;
    const v1 = (i === N - 1 ? s0.dist + 6.5 : s1.dist) / 3.2;

    const tanB0 = Math.tan(s0.bankRad || 0);
    const tanB1 = Math.tan(s1.bankRad || 0);
    for (const side of [1, -1]) {
      // Skip apex curbs on the raised outer wall of high-banked oval turns
      if (side * (s0.bankRad || 0) < -0.18 || side * (s1.bankRad || 0) < -0.18) continue;
      const b = vIdx;
      const i0x = s0.x + s0.lx * (hw0 - 0.05) * side;
      const i0z = s0.z + s0.lz * (hw0 - 0.05) * side;
      const o0x = s0.x + s0.lx * (hw0 + curbW) * side;
      const o0z = s0.z + s0.lz * (hw0 + curbW) * side;

      const i1x = s1.x + s1.lx * (hw1 - 0.05) * side;
      const i1z = s1.z + s1.lz * (hw1 - 0.05) * side;
      const o1x = s1.x + s1.lx * (hw1 + curbW) * side;
      const o1z = s1.z + s1.lz * (hw1 + curbW) * side;

      const yi0 = s0.y - side * (hw0 - 0.05) * tanB0;
      const yo0 = s0.y - side * hw0 * tanB0;
      const yi1 = s1.y - side * (hw1 - 0.05) * tanB1;
      const yo1 = s1.y - side * hw1 * tanB1;

      positions.push(
        i0x, yi0 + 0.03, i0z,
        o0x, yo0 + 0.07, o0z,
        i1x, yi1 + 0.03, i1z,
        o1x, yo1 + 0.07, o1z
      );
      uvs.push(0, v0, 1, v0, 0, v1, 1, v1);

      if (side > 0) indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      else indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      vIdx += 4;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: curbTex,
    roughness: 0.72,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function _buildPitComplex(pitLane, mainSamples, pitBoxTex) {
  const group = new THREE.Group();
  const pts = pitLane.samples;
  if (!pts || pts.length < 4) return group;

  const pitSide = pitLane.pitSide;

  // 1. Pit Road Asphalt Ribbon + Pit Box Apron + Spline-Following Curved Pit Wall!
  const positions = [];
  const uvs = [];
  const indices = [];
  const boxPositions = [];
  const boxUvs = [];
  const boxIndices = [];
  let bIdx = 0;

  const wallPos = [];
  const wallIdx = [];
  let wVert = 0;

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const hw = p.width * 0.5;
    positions.push(p.x + p.lx * hw, p.y, p.z + p.lz * hw);
    positions.push(p.x - p.lx * hw, p.y, p.z - p.lz * hw);
    uvs.push(0, i * 0.5, 1, i * 0.5);

    if (i < pts.length - 1) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);

      const pNext = pts[i + 1];
      if (p.isPitBox && pNext.isPitBox) {
        const bw = hw * 0.9;
        const b = bIdx;
        boxPositions.push(
          p.x + p.lx * bw, p.y + 0.04, p.z + p.lz * bw,
          p.x - p.lx * bw, p.y + 0.04, p.z - p.lz * bw,
          pNext.x + pNext.lx * bw, pNext.y + 0.04, pNext.z + pNext.lz * bw,
          pNext.x - pNext.lx * bw, pNext.y + 0.04, pNext.z - pNext.lz * bw
        );
        boxUvs.push(0, 0, 1, 0, 0, 1, 1, 1);
        boxIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        bIdx += 4;
      }

      // Build Spline-Following Pit Wall ONLY along fully separated parallel pit section (blend > 0.95)
      if (p.blend > 0.95 && pNext.blend > 0.95) {
        const m0 = mainSamples[p.mainIndex];
        const m1 = mainSamples[pNext.mainIndex];
        const wallDist0 = m0.width * 0.5 + 3.0;
        const wallDist1 = m1.width * 0.5 + 3.0;
        const wHalfThick = 0.32;
        const wH = 1.12;

        // Inner & outer faces + top cap of concrete pit wall
        const c0x = m0.x + m0.lx * wallDist0 * pitSide;
        const c0z = m0.z + m0.lz * wallDist0 * pitSide;
        const c1x = m1.x + m1.lx * wallDist1 * pitSide;
        const c1z = m1.z + m1.lz * wallDist1 * pitSide;

        const addWallQuad = (q0, q1, q2, q3) => {
          const base = wVert;
          wallPos.push(...q0, ...q1, ...q2, ...q3);
          wallIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
          wVert += 4;
        };

        const i0x = c0x - m0.lx * wHalfThick, i0z = c0z - m0.lz * wHalfThick;
        const o0x = c0x + m0.lx * wHalfThick, o0z = c0z + m0.lz * wHalfThick;
        const i1x = c1x - m1.lx * wHalfThick, i1z = c1z - m1.lz * wHalfThick;
        const o1x = c1x + m1.lx * wHalfThick, o1z = c1z + m1.lz * wHalfThick;

        const yWall0 = m0.y - (m0.width * 0.5) * Math.tan(m0.bankRad || 0) * pitSide;
        const yWall1 = m1.y - (m1.width * 0.5) * Math.tan(m1.bankRad || 0) * pitSide;
        addWallQuad([i0x, yWall0, i0z], [i0x, yWall0 + wH, i0z], [i1x, yWall1, i1z], [i1x, yWall1 + wH, i1z]);
        addWallQuad([o0x, yWall0 + wH, o0z], [o0x, yWall0, o0z], [o1x, yWall1 + wH, o1z], [o1x, yWall1, o1z]);
        addWallQuad([i0x, yWall0 + wH, i0z], [o0x, yWall0 + wH, o0z], [i1x, yWall1 + wH, i1z], [o1x, yWall1 + wH, o1z]);
      }
    }
  }

  const pitGeo = new THREE.BufferGeometry();
  pitGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  pitGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  pitGeo.setIndex(indices);
  pitGeo.computeVertexNormals();
  const pitRoad = new THREE.Mesh(
    pitGeo,
    new THREE.MeshStandardMaterial({
      color: 0x2d323c,
      roughness: 0.85,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  pitRoad.receiveShadow = true;
  pitRoad.userData.isRoadSurface = true;
  group.add(pitRoad);

  if (boxPositions.length > 0) {
    const boxGeo = new THREE.BufferGeometry();
    boxGeo.setAttribute('position', new THREE.Float32BufferAttribute(boxPositions, 3));
    boxGeo.setAttribute('uv', new THREE.Float32BufferAttribute(boxUvs, 2));
    boxGeo.setIndex(boxIndices);
    boxGeo.computeVertexNormals();
    const pitBoxes = new THREE.Mesh(
      boxGeo,
      new THREE.MeshStandardMaterial({
        map: pitBoxTex,
        roughness: 0.78,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    pitBoxes.receiveShadow = true;
    pitBoxes.userData.isRoadSurface = true;
    group.add(pitBoxes);
  }

  if (wallPos.length > 0) {
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
    wallGeo.setIndex(wallIdx);
    wallGeo.computeVertexNormals();
    const wallMesh = new THREE.Mesh(
      wallGeo,
      new THREE.MeshStandardMaterial({ color: 0xdce3ee, roughness: 0.68, side: THREE.DoubleSide })
    );
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    group.add(wallMesh);
  }

  // 2. Modern Pit Garage Building Complex positioned cleanly outside the Pit Box apron
  const midPit = pts[Math.floor(pts.length * 0.5)];
  const heading = Math.atan2(midPit.tx, midPit.tz);
  const garageLen = Math.min(115, pts.length * 2.2);
  const garageGroup = new THREE.Group();
  const garageOffset = (pitLane.pitWidth * 0.5 + 8.5) * pitSide;
  garageGroup.position.set(
    midPit.x + midPit.lx * garageOffset,
    midPit.y - 0.15,
    midPit.z + midPit.lz * garageOffset
  );
  garageGroup.rotation.y = heading;

  const bldgMat = new THREE.MeshStandardMaterial({ color: 0xe6ecf4, roughness: 0.55, metalness: 0.12 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1c2432, roughness: 0.65, metalness: 0.25 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xe6192e, roughness: 0.45 });
  const bayMat = new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.8 });

  const bldg = new THREE.Mesh(new THREE.BoxGeometry(10.5, 6.4, garageLen), bldgMat);
  bldg.position.y = 3.1;
  bldg.castShadow = true;
  bldg.receiveShadow = true;
  garageGroup.add(bldg);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.7, garageLen + 2), roofMat);
  roof.position.y = 6.5;
  roof.castShadow = true;
  garageGroup.add(roof);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.65, garageLen + 0.4), accentMat);
  stripe.position.y = 5.4;
  garageGroup.add(stripe);

  const bayCount = Math.max(4, Math.floor(garageLen / 11));
  const baySpacing = garageLen / bayCount;
  for (let i = 0; i < bayCount; i++) {
    const bz = -garageLen * 0.5 + baySpacing * (i + 0.5);
    const bay = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.2, baySpacing * 0.64), bayMat);
    bay.position.set(-pitSide * 5.2, 1.6, bz);
    garageGroup.add(bay);
  }

  group.add(garageGroup);
  return group;
}

function _buildStartArea(samples, spec, circuitMeta, sampleTerrainY) {
  const group = new THREE.Group();
  const s0 = samples[0];
  const heading = Math.atan2(s0.tx, s0.tz);

  // Checkered Start/Finish Line (aligned flush with road banking!)
  const sfGroup = new THREE.Group();
  sfGroup.position.set(s0.x, s0.y + 0.04, s0.z);
  sfGroup.rotation.y = heading;
  sfGroup.rotation.z = -(s0.bankRad || 0);
  const sfWidth = (s0.width - 0.6) / Math.max(0.7, Math.cos(s0.bankRad || 0));
  const sfLine = new THREE.Mesh(
    new THREE.PlaneGeometry(sfWidth, 2.4),
    new THREE.MeshBasicMaterial({ map: createStartFinishTexture(), polygonOffset: true, polygonOffsetFactor: -4 })
  );
  sfLine.rotation.x = -Math.PI / 2;
  sfLine.userData.isRoadSurface = true;
  sfGroup.add(sfLine);
  group.add(sfGroup);

  // Overhead Start/Finish Gantry
  const gantry = new THREE.Group();
  const gantryLift = (s0.width * 0.5) * Math.abs(Math.tan(s0.bankRad || 0));
  gantry.position.set(s0.x, s0.y + gantryLift * 0.5, s0.z);
  gantry.rotation.y = heading;

  const poleMat = new THREE.MeshStandardMaterial({ color: 0xd6dde8, metalness: 0.55, roughness: 0.35 });
  const halfSpan = s0.width * 0.5 + 2.4;
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.75, 7.6, 0.75), poleMat);
    post.position.set(side * halfSpan, 3.7, 0);
    post.castShadow = true;
    gantry.add(post);
  }

  const bannerTex = createSignTexture(circuitMeta?.en?.toUpperCase().slice(0, 18) || 'START / FINISH', '#111722', '#e6192e');
  const beam = new THREE.Mesh(
    new THREE.BoxGeometry(halfSpan * 2 + 1.2, 1.8, 0.9),
    new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.45 })
  );
  beam.position.set(0, 6.8, 0);
  beam.castShadow = true;
  gantry.add(beam);

  const podMat = new THREE.MeshStandardMaterial({ color: 0x101318, roughness: 0.5 });
  const ledMat = new THREE.MeshBasicMaterial({ color: 0x2ee67a });
  for (let i = -2; i <= 2; i++) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.9, 0.35), podMat);
    pod.position.set(i * 1.15, 5.45, 0.35);
    gantry.add(pod);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), ledMat);
    led.position.set(i * 1.15, 5.3, 0.55);
    gantry.add(led);
  }
  group.add(gantry);

  // Main Grandstand opposite the pit lane (seated on terrain height)
  const standSide = -spec.pitSide;
  const standOffset = (s0.width * 0.5 + 18) * standSide;
  const stX = s0.x + s0.lx * standOffset;
  const stZ = s0.z + s0.lz * standOffset;
  const stY = Math.min(s0.y, sampleTerrainY(stX, stZ));

  const standGroup = new THREE.Group();
  standGroup.position.set(stX, stY, stZ);
  standGroup.rotation.y = heading;

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xbac3d0, roughness: 0.8 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xe6ecf4, roughness: 0.5 });
  const tierColors = [0xd62839, 0x1d4ed8, 0xf4f7fb, 0x2a3140];
  for (let tier = 0; tier < 4; tier++) {
    const row = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 1.35, 86),
      new THREE.MeshStandardMaterial({ color: tierColors[tier], roughness: 0.75 })
    );
    row.position.set(standSide * (tier * 2.3), 1.2 + tier * 1.3, 0);
    row.castShadow = true;
    standGroup.add(row);
  }
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(1.2, 8.2, 86), concreteMat);
  backWall.position.set(standSide * 8.6, 4.1, 0);
  standGroup.add(backWall);

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(12.5, 0.45, 88), roofMat);
  canopy.position.set(standSide * 3.5, 8.6, 0);
  canopy.rotation.z = -standSide * 0.1;
  canopy.castShadow = true;
  standGroup.add(canopy);

  group.add(standGroup);
  return group;
}

function _buildGuardrails(samples, pitLane) {
  const N = samples.length;
  const positions = [];
  const indices = [];
  let vIdx = 0;

  const pitMainSet = new Set(pitLane.samples.map((p) => p.mainIndex));

  for (const side of [1, -1]) {
    for (let i = 0; i < N; i++) {
      const s0 = samples[i];
      const s1 = samples[(i + 1) % N];
      if (s0.isBridge || s1.isBridge) continue;
      if (side === pitLane.pitSide && (pitMainSet.has(i) || pitMainSet.has((i + 1) % N))) continue;

      const isOuterBank0 = side * (s0.bankRad || 0) < -0.14;
      const isOuterBank1 = side * (s1.bankRad || 0) < -0.14;
      const off0 = s0.width * 0.5 + (isOuterBank0 ? 1.55 : 10.2);
      const off1 = s1.width * 0.5 + (isOuterBank1 ? 1.55 : 10.2);

      const x0 = s0.x + s0.lx * off0 * side;
      const z0 = s0.z + s0.lz * off0 * side;
      const x1 = s1.x + s1.lx * off1 * side;
      const z1 = s1.z + s1.lz * off1 * side;

      const tanB0 = Math.tan(s0.bankRad || 0);
      const tanB1 = Math.tan(s1.bankRad || 0);
      const yBase0 = isOuterBank0
        ? s0.y - side * (s0.width * 0.5 + 1.1) * tanB0
        : s0.y - (s0.width * 0.5) * Math.abs(tanB0);
      const yBase1 = isOuterBank1
        ? s1.y - side * (s1.width * 0.5 + 1.1) * tanB1
        : s1.y - (s1.width * 0.5) * Math.abs(tanB1);
      const wallTop0 = isOuterBank0 ? 1.45 : 1.05;
      const wallTop1 = isOuterBank1 ? 1.45 : 1.05;

      const b = vIdx;
      positions.push(
        x0, yBase0 + 0.05, z0,
        x0, yBase0 + wallTop0, z0,
        x1, yBase1 + 0.05, z1,
        x1, yBase1 + wallTop1, z1
      );
      indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      vIdx += 4;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0xb8c2d0,
    metalness: 0.65,
    roughness: 0.38,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(geo, mat);
}

function _buildInstancedScenery(samples, pitLane, sceneryStyle, sampleTerrainY) {
  const group = new THREE.Group();
  const N = samples.length;
  const dummy = new THREE.Object3D();

  const isClearOfTrack = (x, z, minClearance) => {
    const minSq = minClearance * minClearance;
    const step = Math.max(1, Math.floor(N / 320));
    for (let i = 0; i < N; i += step) {
      const s = samples[i];
      const dx = x - s.x;
      const dz = z - s.z;
      if (dx * dx + dz * dz < minSq) return false;
    }
    for (const p of pitLane.samples) {
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz < minSq) return false;
    }
    return true;
  };

  // 1. Instanced Tire Barriers at sharp corner outsides
  const tirePositions = [];
  for (let i = 0; i < N; i += 2) {
    const s = samples[i];
    if (s.isBridge || Math.abs(s.curvature) < 0.0055) continue;
    const outSide = s.curvature > 0 ? -1 : 1;
    const off = s.width * 0.5 + 8.8;
    const bx = s.x + s.lx * off * outSide;
    const bz = s.z + s.lz * off * outSide;
    if (!isClearOfTrack(bx, bz, s.width * 0.5 + 3.5)) continue;
    tirePositions.push({ x: bx, y: s.y + 0.42, z: bz, yaw: Math.atan2(s.tx, s.tz) });
  }

  if (tirePositions.length > 0) {
    const barrierGeo = new THREE.BoxGeometry(0.95, 0.95, 4.2);
    const barrierMat = new THREE.MeshStandardMaterial({ color: 0xe6192e, roughness: 0.65 });
    const instBarriers = new THREE.InstancedMesh(barrierGeo, barrierMat, tirePositions.length);
    tirePositions.forEach((p, idx) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      instBarriers.setMatrixAt(idx, dummy.matrix);
    });
    instBarriers.instanceMatrix.needsUpdate = true;
    group.add(instBarriers);
  }

  // 2. Instanced Trackside Sponsor Signboards (plus 1km distance boards along the 20km test course!)
  const signPositions = [];
  if (sceneryStyle === 'testcourse') {
    // Place crisp distance marker boards every 1,000m along the 20km main straight so supersonic speed feels visceral!
    const boardMatGeo = new THREE.BoxGeometry(0.4, 2.2, 7.2);
    for (let km = 1; km <= 19; km++) {
      const targetDist = km * 1000;
      const s = samples.find((pt) => pt.dist >= targetDist);
      if (!s) continue;
      const tex = createSignTexture(`${km} KM`, '#0c1322', km % 5 === 0 ? '#ff253b' : '#38d6ff');
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 });
      const off = s.width * 0.5 + 8.5;
      for (const side of [-1, 1]) {
        const mesh = new THREE.Mesh(boardMatGeo, mat);
        mesh.position.set(s.x + s.lx * off * side, s.y + 1.8, s.z + s.lz * off * side);
        mesh.rotation.y = Math.atan2(s.tx, s.tz) + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
        group.add(mesh);
      }
    }
  }
  const signStep = Math.max(12, Math.floor(N / 44));
  for (let i = 8; i < N; i += signStep) {
    const s = samples[i];
    if (s.isBridge) continue;
    const side = (i / signStep) % 2 === 0 ? 1 : -1;
    const off = s.width * 0.5 + 11.4;
    const sx = s.x + s.lx * off * side;
    const sz = s.z + s.lz * off * side;
    if (!isClearOfTrack(sx, sz, s.width * 0.5 + 6.0)) continue;
    signPositions.push({ x: sx, y: sampleTerrainY(sx, sz) + 1.35, z: sz, yaw: Math.atan2(s.tx, s.tz) });
  }

  if (signPositions.length > 0) {
    const signGeo = new THREE.BoxGeometry(0.35, 1.5, 6.2);
    const signTex = createSignTexture('UNIVERSAL RACING', '#131b2b', '#2298ff');
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 });
    const instSigns = new THREE.InstancedMesh(signGeo, signMat, signPositions.length);
    signPositions.forEach((p, idx) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      instSigns.setMatrixAt(idx, dummy.matrix);
    });
    instSigns.instanceMatrix.needsUpdate = true;
    group.add(instSigns);
  }

  // 3. Instanced Trees seated accurately on exact heightfield terrain height!
  const treeCountTarget = sceneryStyle === 'dry' ? 160 : sceneryStyle === 'open' ? 220 : 480;
  const treeTransforms = [];
  let seed = N * 13 + 7;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let attempt = 0; attempt < treeCountTarget * 3 && treeTransforms.length < treeCountTarget; attempt++) {
    const s = samples[Math.floor(rand() * N)];
    if (s.isBridge) continue;
    const side = rand() > 0.5 ? 1 : -1;
    const distOut = s.width * 0.5 + 24 + rand() * 72;
    const tx = s.x + s.lx * distOut * side;
    const tz = s.z + s.lz * distOut * side;
    if (!isClearOfTrack(tx, tz, s.width * 0.5 + 18)) continue;

    const sc = 0.75 + rand() * 0.95;
    const groundY = sampleTerrainY(tx, tz);
    treeTransforms.push({ x: tx, y: groundY - 0.3, z: tz, sc, yaw: rand() * Math.PI * 2 });
  }

  if (treeTransforms.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.32, 0.48, 3.6, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b382a, roughness: 0.9 });
    const canopyGeo = new THREE.ConeGeometry(2.8, 7.6, 7);
    const canopyColor = sceneryStyle === 'dry' ? 0x56693a : sceneryStyle === 'japan' ? 0x2a5732 : 0x244c2c;
    const canopyMat = new THREE.MeshStandardMaterial({ color: canopyColor, roughness: 0.88 });

    const instTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeTransforms.length);
    const instCanopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeTransforms.length);

    treeTransforms.forEach((t, idx) => {
      dummy.position.set(t.x, t.y + 1.8 * t.sc, t.z);
      dummy.rotation.set(0, t.yaw, 0);
      dummy.scale.set(t.sc, t.sc, t.sc);
      dummy.updateMatrix();
      instTrunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(t.x, t.y + 5.8 * t.sc, t.z);
      dummy.updateMatrix();
      instCanopies.setMatrixAt(idx, dummy.matrix);
    });

    instTrunks.instanceMatrix.needsUpdate = true;
    instCanopies.instanceMatrix.needsUpdate = true;
    group.add(instTrunks, instCanopies);
  }

  return group;
}
