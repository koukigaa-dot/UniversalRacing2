import * as THREE from 'three';

/**
 * Per-category wheel geometry & camera anchor metadata
 */
export const VEHICLE_VISUAL_SPECS = {
  kei: {
    wheelRadius: 0.28,
    frontTireWidth: 0.17,
    rearTireWidth: 0.17,
    hoodCam: [0, 1.38, 0.25],
    bumperCam: [0, 0.80, 1.72],
    chaseDist: 5.2,
    chaseHeight: 2.1,
  },
  compact: {
    wheelRadius: 0.31,
    frontTireWidth: 0.21,
    rearTireWidth: 0.21,
    hoodCam: [0, 1.24, 0.35],
    bumperCam: [0, 0.78, 1.98],
    chaseDist: 5.6,
    chaseHeight: 2.15,
  },
  sedan: {
    wheelRadius: 0.33,
    frontTireWidth: 0.23,
    rearTireWidth: 0.24,
    hoodCam: [0, 1.24, 0.42],
    bumperCam: [0, 0.80, 2.30],
    chaseDist: 6.1,
    chaseHeight: 2.25,
  },
  suv: {
    wheelRadius: 0.41,
    frontTireWidth: 0.28,
    rearTireWidth: 0.28,
    hoodCam: [0, 1.62, 0.45],
    bumperCam: [0, 0.98, 2.38],
    chaseDist: 6.6,
    chaseHeight: 2.65,
  },
  coupe: {
    wheelRadius: 0.33,
    frontTireWidth: 0.24,
    rearTireWidth: 0.26,
    hoodCam: [0, 1.15, 0.35],
    bumperCam: [0, 0.76, 2.22],
    chaseDist: 5.9,
    chaseHeight: 2.15,
  },
  sports: {
    wheelRadius: 0.34,
    frontTireWidth: 0.26,
    rearTireWidth: 0.30,
    hoodCam: [0, 1.06, 0.45],
    bumperCam: [0, 0.72, 2.24],
    chaseDist: 6.0,
    chaseHeight: 2.1,
  },
  gt3: {
    wheelRadius: 0.34,
    frontTireWidth: 0.30,
    rearTireWidth: 0.33,
    hoodCam: [0, 1.08, 0.40],
    bumperCam: [0, 0.70, 2.38],
    chaseDist: 6.2,
    chaseHeight: 2.15,
  },
  prototype: {
    wheelRadius: 0.35,
    frontTireWidth: 0.32,
    rearTireWidth: 0.35,
    hoodCam: [0, 1.02, 0.35],
    bumperCam: [0, 0.66, 2.48],
    chaseDist: 6.3,
    chaseHeight: 2.05,
  },
  formula: {
    wheelRadius: 0.34,
    frontTireWidth: 0.30,
    rearTireWidth: 0.38,
    hoodCam: [0, 1.14, -0.10], // Authentic F1 T-Cam above airbox/Halo!
    bumperCam: [0, 0.68, 2.68],
    chaseDist: 6.3,
    chaseHeight: 2.0,
  },
  fancar: {
    wheelRadius: 0.34,
    frontTireWidth: 0.32,
    rearTireWidth: 0.42,
    hoodCam: [0, 1.06, -0.06], // Fighter-jet canopy top cam
    bumperCam: [0, 0.64, 2.78],
    chaseDist: 6.45,
    chaseHeight: 1.95,
  },
};

export function getVehicleVisualSpec(categoryId) {
  return VEHICLE_VISUAL_SPECS[categoryId] || VEHICLE_VISUAL_SPECS.sports;
}

/**
 * Helper: Extrudes a 2D side profile (zForward, yHeight) centered along car width X.
 */
function extrudeSideProfile(points, width, bevel = 0.05) {
  const shape = new THREE.Shape();
  points.forEach(([z, y], idx) => {
    if (idx === 0) shape.moveTo(z, y);
    else shape.lineTo(z, y);
  });
  shape.closePath();

  const innerW = Math.max(0.05, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerW,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.translate(0, 0, -innerW / 2);
  geo.rotateY(-Math.PI / 2); // +X_2d -> +Z_world (Forward), +Y -> +Y, depth -> X_world
  geo.computeVertexNormals();
  return geo;
}

function addBox(parent, w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0, castShadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addCyl(parent, rt, rb, h, segs, x, y, z, mat, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addStandardLights(group, halfX, headY, headZ, tailY, tailZ, mats, lightW = 0.34, lightH = 0.12) {
  for (const s of [-1, 1]) {
    addBox(group, lightW, lightH, 0.07, s * halfX, headY, headZ, mats.headlight, 0, 0, 0, false);
    addBox(group, lightW * 1.12, lightH, 0.07, s * halfX, tailY, tailZ, mats.brakeLight, 0, 0, 0, false);
  }
}

function addSideMirrors(group, halfX, y, z, mats) {
  for (const s of [-1, 1]) {
    addBox(group, 0.16, 0.09, 0.13, s * halfX, y, z, mats.body, 0, 0, 0);
    addBox(group, 0.09, 0.04, 0.05, s * (halfX - 0.08), y - 0.03, z, mats.trim, 0, 0, 0, false);
  }
}

function addExhausts(group, positionsX, y, z, mats, radius = 0.045) {
  for (const x of positionsX) {
    addCyl(group, radius, radius, 0.18, 12, x, y, z, mats.chrome, Math.PI / 2, 0, 0);
  }
}

/**
 * Builds a complete procedural 3D body for any of the 10 vehicle categories.
 * Returns { group, bodyMaterial, brakeLightMaterial, fanRotor }.
 */
export function buildVehicleBody(categoryId, bodyColorHex) {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(bodyColorHex),
    metalness: 0.56,
    roughness: 0.22,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x161920,
    metalness: 0.35,
    roughness: 0.42,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1c2028,
    metalness: 0.2,
    roughness: 0.72,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0b1322,
    metalness: 0.92,
    roughness: 0.08,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdbe3ee,
    metalness: 0.94,
    roughness: 0.14,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe6f6ff,
    emissiveIntensity: 1.6,
    roughness: 0.1,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0xe6192e,
    emissive: 0xff1e35,
    emissiveIntensity: 0.7,
    roughness: 0.2,
  });

  const mats = {
    body: bodyMat,
    carbon: carbonMat,
    trim: trimMat,
    glass: glassMat,
    chrome: chromeMat,
    headlight: headlightMat,
    brakeLight: brakeLightMat,
  };

  let fanRotor = null;
  switch (categoryId) {
    case 'kei':
      buildKeiCar(group, mats);
      break;
    case 'compact':
      buildCompactCar(group, mats);
      break;
    case 'sedan':
      buildSedan(group, mats);
      break;
    case 'suv':
      buildSUV(group, mats);
      break;
    case 'coupe':
      buildCoupe(group, mats);
      break;
    case 'sports':
      buildSportsCar(group, mats);
      break;
    case 'gt3':
      buildGT3(group, mats);
      break;
    case 'prototype':
      buildPrototype(group, mats);
      break;
    case 'formula':
      buildFormula(group, mats);
      break;
    case 'fancar':
      fanRotor = buildFanCar(group, mats);
      break;
    default:
      buildSportsCar(group, mats);
      break;
  }

  return { group, bodyMaterial: bodyMat, brakeLightMaterial: brakeLightMat, fanRotor };
}

/* ==================== 1. KEI CAR (軽自動車) ==================== */
function buildKeiCar(g, m) {
  // Tall boxy Kei hatch silhouette (3.38m long, 1.46m wide)
  const lower = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-1.66, 0.24],
        [1.64, 0.24],
        [1.68, 0.56],
        [1.56, 0.88],
        [1.06, 0.96],
        [0.64, 1.54],
        [-1.46, 1.54],
        [-1.66, 0.94],
      ],
      1.42,
      0.06
    ),
    m.body
  );
  lower.castShadow = true;
  lower.receiveShadow = true;
  g.add(lower);

  // Dark greenhouse window wrap
  const cabinGlass = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-1.44, 0.96],
        [0.98, 0.96],
        [0.62, 1.48],
        [-1.38, 1.48],
      ],
      1.44,
      0.015
    ),
    m.glass
  );
  g.add(cabinGlass);

  // Front grille & bumper trim
  addBox(g, 0.86, 0.22, 0.08, 0, 0.46, 1.66, m.trim);
  addBox(g, 1.38, 0.14, 0.10, 0, 0.28, -1.64, m.trim);
  addStandardLights(g, 0.50, 0.72, 1.65, 0.76, -1.66, m, 0.26, 0.16);
  addSideMirrors(g, 0.79, 1.02, 0.65, m);
  addExhausts(g, [-0.42], 0.24, -1.68, m, 0.032);
}

/* ==================== 2. COMPACT CAR (コンパクトカー) ==================== */
function buildCompactCar(g, m) {
  // Hot hatchback silhouette (3.92m long, 1.68m wide)
  const body = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-1.92, 0.22],
        [1.92, 0.22],
        [1.96, 0.52],
        [1.80, 0.80],
        [1.02, 0.90],
        [0.42, 1.38],
        [-1.32, 1.38],
        [-1.78, 0.95],
        [-1.94, 0.60],
      ],
      1.64,
      0.06
    ),
    m.body
  );
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const glass = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-1.44, 0.90],
        [0.94, 0.90],
        [0.42, 1.33],
        [-1.24, 1.33],
      ],
      1.66,
      0.015
    ),
    m.glass
  );
  g.add(glass);

  // Roof hatch spoiler + sporty lower grille
  addBox(g, 1.48, 0.07, 0.26, 0, 1.40, -1.42, m.carbon, 0.12, 0, 0);
  addBox(g, 1.12, 0.22, 0.08, 0, 0.40, 1.94, m.trim);
  addBox(g, 1.44, 0.18, 0.10, 0, 0.28, -1.92, m.carbon);
  addStandardLights(g, 0.58, 0.68, 1.90, 0.78, -1.89, m, 0.34, 0.12);
  addSideMirrors(g, 0.88, 0.96, 0.52, m);
  addExhausts(g, [-0.46, 0.46], 0.25, -1.96, m, 0.042);
}

/* ==================== 3. SEDAN (セダン) ==================== */
function buildSedan(g, m) {
  // 3-box sports sedan (4.56m long, 1.78m wide)
  const body = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-2.24, 0.22],
        [2.24, 0.22],
        [2.28, 0.54],
        [2.12, 0.80],
        [1.10, 0.88],
        [0.44, 1.36],
        [-0.95, 1.36],
        [-1.58, 0.94],
        [-2.20, 0.88],
        [-2.26, 0.56],
      ],
      1.74,
      0.06
    ),
    m.body
  );
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const glass = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-1.44, 0.90],
        [1.02, 0.90],
        [0.44, 1.31],
        [-0.92, 1.31],
      ],
      1.76,
      0.015
    ),
    m.glass
  );
  g.add(glass);

  // Subtle trunk lip spoiler & chrome grille trim
  addBox(g, 1.56, 0.05, 0.16, 0, 0.92, -2.18, m.carbon, 0.14, 0, 0);
  addBox(g, 1.06, 0.26, 0.08, 0, 0.52, 2.26, m.trim);
  addBox(g, 1.12, 0.04, 0.09, 0, 0.65, 2.27, m.chrome, 0, 0, 0, false);
  addBox(g, 1.56, 0.18, 0.12, 0, 0.27, -2.23, m.trim);
  addStandardLights(g, 0.64, 0.66, 2.22, 0.74, -2.23, m, 0.36, 0.11);
  addSideMirrors(g, 0.94, 0.96, 0.56, m);
  addExhausts(g, [-0.56, -0.45, 0.45, 0.56], 0.25, -2.28, m, 0.038);
}

/* ==================== 4. SUV (SUV) ==================== */
function buildSUV(g, m) {
  // High-clearance muscular SUV (4.68m long, 1.92m wide, tall stance)
  const body = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-2.28, 0.38],
        [2.28, 0.38],
        [2.34, 0.72],
        [2.22, 1.10],
        [1.18, 1.18],
        [0.64, 1.78],
        [-1.84, 1.76],
        [-2.24, 1.24],
        [-2.30, 0.72],
      ],
      1.86,
      0.07
    ),
    m.body
  );
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Dark lower body cladding & skid plates
  addBox(g, 1.88, 0.16, 4.48, 0, 0.42, 0, m.trim);
  addBox(g, 1.16, 0.18, 0.12, 0, 0.46, 2.30, m.chrome);
  addBox(g, 1.16, 0.18, 0.12, 0, 0.46, -2.28, m.chrome);

  // Glasshouse
  const glass = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-1.98, 1.20],
        [1.10, 1.20],
        [0.64, 1.72],
        [-1.78, 1.70],
      ],
      1.88,
      0.015
    ),
    m.glass
  );
  g.add(glass);

  // Roof rails
  for (const s of [-0.66, 0.66]) {
    addBox(g, 0.06, 0.07, 2.15, s, 1.82, -0.56, m.chrome);
  }

  // Bold front grille
  addBox(g, 1.16, 0.38, 0.09, 0, 0.86, 2.30, m.trim);
  addStandardLights(g, 0.72, 0.96, 2.27, 1.06, -2.26, m, 0.34, 0.14);
  addSideMirrors(g, 1.02, 1.26, 0.68, m);
  addExhausts(g, [-0.58, 0.58], 0.40, -2.32, m, 0.05);
}

/* ==================== 5. COUPE (クーペ) ==================== */
function buildCoupe(g, m) {
  // Long-nose sweeping fastback coupe (4.42m long, 1.80m wide)
  const body = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-2.16, 0.20],
        [2.16, 0.20],
        [2.22, 0.48],
        [2.02, 0.74],
        [0.86, 0.84],
        [0.18, 1.26],
        [-0.74, 1.25],
        [-1.82, 0.90],
        [-2.18, 0.82],
        [-2.20, 0.46],
      ],
      1.78,
      0.06
    ),
    m.body
  );
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Sculpted rear haunches
  for (const s of [-1, 1]) {
    addBox(g, 0.14, 0.36, 1.32, s * 0.88, 0.54, -1.24, m.body);
  }

  const glass = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-1.58, 0.85],
        [0.78, 0.85],
        [0.18, 1.21],
        [-0.72, 1.20],
      ],
      1.74,
      0.015
    ),
    m.glass
  );
  g.add(glass);

  // Ducktail lip + front lip + rear diffuser
  addBox(g, 1.62, 0.08, 0.22, 0, 0.88, -2.14, m.body, 0.24, 0, 0);
  addBox(g, 1.76, 0.06, 0.22, 0, 0.20, 2.16, m.carbon);
  addBox(g, 1.54, 0.18, 0.14, 0, 0.24, -2.16, m.carbon);
  addStandardLights(g, 0.66, 0.62, 2.14, 0.72, -2.18, m, 0.38, 0.10);
  addSideMirrors(g, 0.96, 0.90, 0.40, m);
  addExhausts(g, [-0.52, 0.52], 0.22, -2.22, m, 0.048);
}

/* ==================== 6. SPORTS CAR (スポーツカー) ==================== */
function buildSportsCar(g, m) {
  // Mid-engine supercar wedge (4.48m long, 1.92m wide, ultra-low 1.15m roof)
  const body = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-2.20, 0.18],
        [2.20, 0.18],
        [2.26, 0.40],
        [1.92, 0.66],
        [0.98, 0.76],
        [0.24, 1.16],
        [-0.68, 1.15],
        [-1.78, 0.84],
        [-2.22, 0.78],
        [-2.24, 0.42],
      ],
      1.86,
      0.06
    ),
    m.body
  );
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Teardrop canopy
  const glass = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-1.36, 0.79],
        [0.90, 0.78],
        [0.24, 1.12],
        [-0.64, 1.11],
      ],
      1.54,
      0.03
    ),
    m.glass
  );
  g.add(glass);

  // Side air intakes
  for (const s of [-1, 1]) {
    addBox(g, 0.14, 0.34, 0.86, s * 0.92, 0.50, -0.52, m.carbon);
    // Wing pylons
    addBox(g, 0.06, 0.26, 0.24, s * 0.56, 0.94, -1.96, m.carbon);
  }

  // Sleek carbon rear wing + front splitter + rear diffuser
  addBox(g, 1.88, 0.06, 0.30, 0, 1.07, -2.02, m.carbon, 0.07, 0, 0);
  addBox(g, 1.88, 0.05, 0.30, 0, 0.16, 2.18, m.carbon);
  addBox(g, 1.66, 0.22, 0.24, 0, 0.24, -2.18, m.carbon);

  // Engine bay louvres
  for (let i = 0; i < 4; i++) {
    addBox(g, 0.96, 0.03, 0.12, 0, 0.92 - i * 0.03, -1.02 - i * 0.22, m.carbon, 0.2, 0, 0);
  }

  addStandardLights(g, 0.68, 0.56, 2.14, 0.66, -2.22, m, 0.42, 0.09);
  addSideMirrors(g, 1.02, 0.84, 0.34, m);
  addExhausts(g, [-0.16, 0.16], 0.36, -2.26, m, 0.052);
}

/* ==================== 7. GT3 RACE CAR (GT3) ==================== */
function buildGT3(g, m) {
  // Widebody endurance racer (4.68m long, 2.02m wide, aggressive aero)
  const body = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-2.24, 0.16],
        [2.26, 0.16],
        [2.32, 0.42],
        [1.96, 0.68],
        [0.98, 0.80],
        [0.24, 1.20],
        [-0.80, 1.19],
        [-1.82, 0.88],
        [-2.24, 0.82],
        [-2.26, 0.40],
      ],
      1.96,
      0.05
    ),
    m.body
  );
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Flared GT3 widebody fenders & carbon side skirts
  for (const s of [-1, 1]) {
    addBox(g, 0.16, 0.42, 1.15, s * 0.98, 0.48, 1.28, m.body);
    addBox(g, 0.18, 0.44, 1.25, s * 0.99, 0.50, -1.26, m.body);
    addBox(g, 0.12, 0.08, 2.1, s * 1.01, 0.15, 0, m.carbon);
    // Front dive planes (canards)
    addBox(g, 0.18, 0.03, 0.38, s * 0.98, 0.34, 2.12, m.carbon, -0.18, s * 0.15, 0);
  }

  // Windshield & cabin
  const glass = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-1.44, 0.82],
        [0.92, 0.82],
        [0.24, 1.16],
        [-0.78, 1.15],
      ],
      1.58,
      0.025
    ),
    m.glass
  );
  g.add(glass);

  // Roof air scoop
  addBox(g, 0.32, 0.14, 0.62, 0, 1.24, -0.32, m.carbon);

  // Extended front carbon splitter & huge rear diffuser with strakes
  addBox(g, 2.04, 0.05, 0.50, 0, 0.13, 2.26, m.carbon);
  addBox(g, 1.84, 0.28, 0.34, 0, 0.22, -2.22, m.carbon);
  for (const fx of [-0.62, -0.30, 0.30, 0.62]) {
    addBox(g, 0.03, 0.24, 0.36, fx, 0.22, -2.28, m.carbon);
  }

  // Massive swan-neck GT3 rear wing + endplates
  addBox(g, 2.06, 0.07, 0.40, 0, 1.22, -2.22, m.carbon, 0.10, 0, 0);
  for (const s of [-1, 1]) {
    addBox(g, 0.05, 0.46, 0.28, s * 0.44, 0.98, -2.10, m.carbon);
    addBox(g, 0.04, 0.36, 0.54, s * 1.03, 1.18, -2.22, m.body);
  }

  // Yellow GT endurance headlights + wide LED tail bar
  const gtHeadMat = new THREE.MeshStandardMaterial({ color: 0xffe46b, emissive: 0xffd238, emissiveIntensity: 1.6 });
  for (const s of [-1, 1]) {
    addBox(g, 0.40, 0.11, 0.07, s * 0.72, 0.56, 2.22, gtHeadMat, 0, 0, 0, false);
  }
  addBox(g, 1.72, 0.09, 0.07, 0, 0.68, -2.25, m.brakeLight, 0, 0, 0, false);
  addSideMirrors(g, 1.08, 0.88, 0.32, m);
  addExhausts(g, [-0.42, 0.42], 0.26, -2.32, m, 0.055);
}

/* ==================== 8. PROTOTYPE (プロトタイプ / LMP) ==================== */
function buildPrototype(g, m) {
  // Low Le Mans Hypercar / LMP1 (4.76m long, 1.98m wide, teardrop cockpit + pontoon fenders + shark fin)
  // Flat carbon underfloor plank
  addBox(g, 1.96, 0.10, 4.62, 0, 0.16, 0.02, m.carbon);

  // Central monocoque nose & engine spine
  const spine = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-2.30, 0.18],
        [2.42, 0.18],
        [2.32, 0.46],
        [1.56, 0.68],
        [0.72, 1.05],
        [-0.36, 1.05],
        [-2.24, 0.76],
      ],
      0.92,
      0.05
    ),
    m.body
  );
  spine.castShadow = true;
  spine.receiveShadow = true;
  g.add(spine);

  // Closed bubble teardrop canopy
  const canopy = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-0.46, 0.68],
        [1.14, 0.66],
        [0.64, 1.06],
        [-0.30, 1.04],
      ],
      0.96,
      0.05
    ),
    m.glass
  );
  g.add(canopy);

  // Sculpted Left & Right wheel-arch pontoons
  for (const s of [-1, 1]) {
    const pontoon = new THREE.Mesh(
      extrudeSideProfile(
        [
          [-2.24, 0.20],
          [2.30, 0.20],
          [2.26, 0.56],
          [1.68, 0.82],
          [0.92, 0.76],
          [0.40, 0.62],
          [-0.58, 0.64],
          [-1.34, 0.82],
          [-2.18, 0.78],
        ],
        0.54,
        0.04
      ),
      m.body
    );
    pontoon.position.x = s * 0.70;
    pontoon.castShadow = true;
    pontoon.receiveShadow = true;
    g.add(pontoon);

    // Pontoon headlights
    addBox(g, 0.22, 0.14, 0.08, s * 0.72, 0.58, 2.26, m.headlight, 0, 0, 0, false);
  }

  // Signature LMP Shark Fin from roof airbox to rear wing
  const sharkFin = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-2.22, 0.72],
        [-0.28, 0.74],
        [-0.34, 1.14],
        [-2.18, 1.06],
      ],
      0.06,
      0.005
    ),
    m.body
  );
  sharkFin.castShadow = true;
  g.add(sharkFin);

  // Full-width low-slung prototype rear wing + vertical endplates
  addBox(g, 1.98, 0.07, 0.44, 0, 1.04, -2.26, m.carbon, 0.09, 0, 0);
  for (const s of [-1, 1]) {
    addBox(g, 0.04, 0.62, 0.58, s * 0.98, 0.78, -2.24, m.carbon);
  }

  // Full-width LED rear brake light strip + Venturi diffuser
  addBox(g, 1.88, 0.07, 0.06, 0, 0.66, -2.26, m.brakeLight, 0, 0, 0, false);
  addBox(g, 1.86, 0.26, 0.36, 0, 0.24, -2.26, m.carbon);
}

/* ==================== 9. FORMULA CAR (フォーミュラカー) ==================== */
function buildFormula(g, m) {
  // Open-wheel single-seater (5.2m long, narrow monocoque, exposed wishbones, Halo, front/rear wings)
  // Carbon floor plank
  addBox(g, 1.24, 0.06, 2.48, 0, 0.15, -0.32, m.carbon);

  // Central narrow needle-nose monocoque & engine cover
  const mono = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-2.16, 0.20],
        [2.44, 0.24],
        [2.44, 0.36],
        [1.10, 0.64],
        [0.42, 0.68],
        [0.10, 0.60], // open cockpit dip
        [-0.42, 0.64],
        [-0.56, 1.02], // roll hoop airbox
        [-1.30, 0.92],
        [-2.16, 0.56],
      ],
      0.58,
      0.04
    ),
    m.body
  );
  mono.castShadow = true;
  mono.receiveShadow = true;
  g.add(mono);

  // Sculpted sidepods with radiator inlets
  for (const s of [-1, 1]) {
    addBox(g, 0.42, 0.36, 1.65, s * 0.48, 0.38, -0.45, m.body);
    addBox(g, 0.34, 0.26, 0.10, s * 0.48, 0.40, 0.38, m.carbon); // sidepod radiator intake
    addBox(g, 0.06, 0.10, 1.75, s * 0.68, 0.18, -0.45, m.carbon); // floor bargeboard edge
  }

  // Open cockpit interior + Driver Helmet + Halo safety bar
  addBox(g, 0.42, 0.20, 0.62, 0, 0.56, -0.10, m.trim);
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.155, 16, 14),
    new THREE.MeshStandardMaterial({ color: 0xf4f7fb, metalness: 0.4, roughness: 0.2 })
  );
  helmet.position.set(0, 0.74, -0.14);
  helmet.castShadow = true;
  g.add(helmet);

  // Visor band
  addBox(g, 0.22, 0.06, 0.10, 0, 0.75, -0.02, m.glass, 0, 0, 0, false);

  // Halo titanium hoop & central pillar
  const haloMat = m.carbon;
  const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.026, 8, 20, Math.PI * 1.15), haloMat);
  haloRing.rotation.x = Math.PI / 2;
  haloRing.rotation.z = -Math.PI * 0.075;
  haloRing.position.set(0, 0.85, -0.08);
  g.add(haloRing);
  addBox(g, 0.035, 0.24, 0.05, 0, 0.74, 0.22, haloMat, -0.35, 0, 0);

  // Airbox intake opening
  addBox(g, 0.22, 0.18, 0.12, 0, 0.95, -0.46, m.carbon);

  // Multi-element Front Wing + Endplates
  addBox(g, 1.94, 0.05, 0.36, 0, 0.18, 2.38, m.carbon, 0.06, 0, 0);
  addBox(g, 1.88, 0.04, 0.22, 0, 0.26, 2.26, m.body, 0.18, 0, 0);
  for (const s of [-1, 1]) {
    addBox(g, 0.04, 0.24, 0.48, s * 0.96, 0.26, 2.34, m.body);
    addBox(g, 0.05, 0.16, 0.18, s * 0.16, 0.24, 2.28, m.carbon); // nose wing pylons
  }

  // Tall Dual-element Rear Wing + Endplates + Central Rain/Brake Light
  addBox(g, 1.12, 0.06, 0.36, 0, 0.96, -2.26, m.carbon, 0.14, 0, 0);
  addBox(g, 1.12, 0.05, 0.20, 0, 1.07, -2.32, m.body, 0.26, 0, 0);
  addBox(g, 0.06, 0.48, 0.22, 0, 0.70, -2.18, m.carbon); // central pylon
  for (const s of [-1, 1]) {
    addBox(g, 0.04, 0.64, 0.48, s * 0.56, 0.80, -2.26, m.body);
  }
  // FIA rain/brake LED beacon at rear crash structure
  addBox(g, 0.08, 0.16, 0.08, 0, 0.38, -2.22, m.brakeLight, 0, 0, 0, false);

  // Exposed Double-Wishbone Carbon Suspension Arms connecting chassis to all 4 open wheels!
  const armMat = m.carbon;
  const frontZ = 1.575;
  const rearZ = -1.575;
  for (const s of [-1, 1]) {
    // Front upper & lower wishbones
    addBox(g, 0.64, 0.025, 0.045, s * 0.54, 0.42, frontZ + 0.06, armMat, 0, s * 0.12, 0);
    addBox(g, 0.64, 0.025, 0.045, s * 0.54, 0.42, frontZ - 0.14, armMat, 0, -s * 0.18, 0);
    addBox(g, 0.66, 0.028, 0.05, s * 0.54, 0.25, frontZ, armMat);

    // Rear upper & lower wishbones
    addBox(g, 0.62, 0.025, 0.045, s * 0.52, 0.42, rearZ + 0.10, armMat, 0, -s * 0.14, 0);
    addBox(g, 0.62, 0.025, 0.045, s * 0.52, 0.42, rearZ - 0.10, armMat, 0, s * 0.14, 0);
    addBox(g, 0.64, 0.028, 0.05, s * 0.52, 0.25, rearZ, armMat);
  }
}

/* ==================== 10. X2014 FAN CAR (Red Bull X2014 Fan Car Style) ==================== */
function buildFanCar(g, m) {
  // Futuristic ground-effect prototype (~5.1m long, 2.08m wide, enclosed wheel pods, jet canopy, active rear suction fan)
  const accentRed = new THREE.MeshStandardMaterial({
    color: 0xd91c34,
    metalness: 0.45,
    roughness: 0.28,
  });
  const accentGold = new THREE.MeshStandardMaterial({
    color: 0xf4c41c,
    metalness: 0.55,
    roughness: 0.26,
  });
  const fanTitanium = new THREE.MeshStandardMaterial({
    color: 0xaab7c8,
    metalness: 0.88,
    roughness: 0.22,
  });
  const fanDuctMat = new THREE.MeshStandardMaterial({
    color: 0x090b10,
    metalness: 0.25,
    roughness: 0.85,
  });
  const fanRingGlow = new THREE.MeshStandardMaterial({
    color: 0x26b4ff,
    emissive: 0x1aa4ff,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });

  // 1. Sealed carbon Venturi ground-effect underfloor + side skirts
  addBox(g, 1.56, 0.06, 3.85, 0, 0.13, -0.18, m.carbon);
  for (const s of [-1, 1]) {
    addBox(g, 0.06, 0.11, 2.85, s * 0.80, 0.15, -0.18, m.carbon); // Venturi seal skirts
    addBox(g, 0.04, 0.03, 2.75, s * 0.82, 0.22, -0.18, accentRed); // Red racing side pin-stripe
  }

  // 2. Sculpted needle-nose central monocoque fuselage & rear fan cowling
  const fuselage = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-2.36, 0.16],
        [2.56, 0.18],
        [2.60, 0.30],
        [1.92, 0.54],
        [1.06, 0.68],
        [0.44, 0.94],
        [-0.56, 0.94],
        [-1.38, 0.86],
        [-2.32, 0.72],
        [-2.38, 0.42],
      ],
      0.66,
      0.045
    ),
    m.body
  );
  fuselage.castShadow = true;
  fuselage.receiveShadow = true;
  g.add(fuselage);

  // Gold & Red nose spear accent
  addBox(g, 0.34, 0.04, 0.82, 0, 0.37, 2.08, accentGold, 0.25, 0, 0);
  addBox(g, 0.46, 0.04, 0.52, 0, 0.50, 1.48, accentRed, 0.17, 0, 0);

  // 3. Fighter-jet enclosed bubble teardrop canopy
  const canopy = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-0.64, 0.66],
        [1.12, 0.62],
        [0.54, 0.98],
        [-0.42, 0.97],
      ],
      0.70,
      0.045
    ),
    m.glass
  );
  canopy.castShadow = true;
  g.add(canopy);

  // Sleek roof air intake scoop + sweeping dorsal shark fin
  addBox(g, 0.24, 0.12, 0.36, 0, 0.98, -0.58, m.carbon);
  const sharkFin = new THREE.Mesh(
    extrudeSideProfile(
      [
        [-2.28, 0.70],
        [-0.56, 0.74],
        [-0.62, 1.04],
        [-2.24, 0.98],
      ],
      0.055,
      0.005
    ),
    m.body
  );
  sharkFin.castShadow = true;
  g.add(sharkFin);
  addBox(g, 0.06, 0.06, 1.56, 0, 0.99, -1.42, accentRed, 0.03, 0, 0);

  // 4. Sculpted waist sidepods with deep undercut radiator inlets
  for (const s of [-1, 1]) {
    const sidepod = new THREE.Mesh(
      extrudeSideProfile(
        [
          [-1.30, 0.18],
          [0.54, 0.20],
          [0.44, 0.56],
          [-0.24, 0.62],
          [-1.26, 0.58],
        ],
        0.44,
        0.04
      ),
      m.body
    );
    sidepod.position.x = s * 0.56;
    sidepod.castShadow = true;
    sidepod.receiveShadow = true;
    g.add(sidepod);
    addBox(g, 0.36, 0.28, 0.10, s * 0.56, 0.38, 0.52, m.carbon); // sidepod intake mouth
  }

  // 5. Iconic Fully-Faired Front & Rear Wheel Pods (leaves clean outer wheel face cutaway)
  const frontZ = 1.56;
  const rearZ = -1.56;
  for (const s of [-1, 1]) {
    // Front wheel aerodynamic cowl pod (arched over top + tapered nose & trailing wake cone)
    const frontPod = new THREE.Mesh(
      extrudeSideProfile(
        [
          [frontZ - 0.52, 0.20],
          [frontZ + 0.68, 0.18],
          [frontZ + 0.54, 0.52],
          [frontZ + 0.14, 0.76],
          [frontZ - 0.24, 0.74],
          [frontZ - 0.56, 0.44],
        ],
        0.40,
        0.035
      ),
      m.body
    );
    frontPod.position.x = s * 0.90;
    frontPod.castShadow = true;
    frontPod.receiveShadow = true;
    g.add(frontPod);

    // Front wheel pod aero bridge arm + LED daytime running blade
    addBox(g, 0.56, 0.07, 0.30, s * 0.56, 0.34, frontZ, m.carbon, 0.06, s * 0.10, 0);
    addBox(g, 0.14, 0.07, 0.08, s * 0.90, 0.46, frontZ + 0.56, m.headlight, 0, 0, 0, false);

    // Rear wheel sculpted fairing pod merging smoothly into rear wing endplate & diffuser
    const rearPod = new THREE.Mesh(
      extrudeSideProfile(
        [
          [-2.34, 0.18],
          [rearZ + 0.64, 0.20],
          [rearZ + 0.42, 0.68],
          [rearZ + 0.02, 0.80],
          [-1.92, 0.76],
          [-2.34, 0.58],
        ],
        0.48,
        0.04
      ),
      m.body
    );
    rearPod.position.x = s * 0.91;
    rearPod.castShadow = true;
    rearPod.receiveShadow = true;
    g.add(rearPod);

    // Red accent stripe along top of each rear pod
    addBox(g, 0.12, 0.03, 0.92, s * 0.91, 0.79, rearZ - 0.18, accentRed, -0.05, 0, 0);
  }

  // 6. Low Twin-Element Swept Front Wing
  addBox(g, 2.08, 0.045, 0.34, 0, 0.15, 2.42, m.carbon, 0.05, 0, 0);
  addBox(g, 1.92, 0.038, 0.20, 0, 0.23, 2.28, accentRed, 0.16, 0, 0);
  for (const s of [-1, 1]) {
    addBox(g, 0.04, 0.24, 0.50, s * 1.04, 0.24, 2.34, m.carbon);
    addBox(g, 0.05, 0.18, 0.22, s * 0.18, 0.22, 2.34, m.carbon);
  }

  // 7. Wide Low Twin-Element Rear Wing + Integrated Outer Endplates + Twin Vertical LED Tail Blades
  addBox(g, 2.06, 0.055, 0.38, 0, 0.92, -2.30, m.carbon, 0.10, 0, 0);
  addBox(g, 2.06, 0.045, 0.22, 0, 1.01, -2.38, m.body, 0.22, 0, 0);
  for (const s of [-1, 1]) {
    addBox(g, 0.045, 0.62, 0.58, s * 1.04, 0.74, -2.26, m.carbon);
    addBox(g, 0.06, 0.32, 0.07, s * 0.88, 0.56, -2.36, m.brakeLight, 0, 0, 0, false); // Twin vertical LED brake blades
  }

  // 8. SIGNATURE ACTIVE REAR SUCTION FAN TURBINE (Spins dynamically with engine RPM!)
  const fanZ = -2.37;
  const fanY = 0.44;
  // Deep dark fan duct interior
  addCyl(g, 0.30, 0.30, 0.26, 24, 0, fanY, fanZ + 0.08, fanDuctMat, Math.PI / 2, 0, 0);
  // Outer titanium-carbon cylindrical fan shroud ring
  const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.042, 12, 28), m.carbon);
  shroud.position.set(0, fanY, fanZ);
  shroud.castShadow = true;
  g.add(shroud);
  // Subtle inner metallic rim highlight
  const innerRim = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.012, 8, 24), fanRingGlow);
  innerRim.position.set(0, fanY, fanZ - 0.02);
  g.add(innerRim);

  // Spinning 10-blade fan rotor group
  const fanRotor = new THREE.Group();
  fanRotor.position.set(0, fanY, fanZ - 0.01);

  // Central aerodynamic spinner cone
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, 0.14, 16), fanTitanium);
  hub.rotation.x = Math.PI / 2;
  fanRotor.add(hub);

  const bladeCount = 10;
  for (let i = 0; i < bladeCount; i++) {
    const angle = (i / bladeCount) * Math.PI * 2;
    const bladeHolder = new THREE.Group();
    bladeHolder.rotation.z = angle;

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.22, 0.016), fanTitanium);
    blade.position.set(0, 0.165, 0);
    blade.rotation.y = 0.48; // realistic axial-fan blade pitch angle
    bladeHolder.add(blade);
    fanRotor.add(bladeHolder);
  }
  g.add(fanRotor);

  // Venturi diffuser channels flanking the central suction fan
  for (const s of [-1, 1]) {
    addBox(g, 0.44, 0.20, 0.30, s * 0.56, 0.22, -2.28, m.carbon);
    addBox(g, 0.03, 0.18, 0.32, s * 0.46, 0.21, -2.32, m.carbon);
    addBox(g, 0.03, 0.18, 0.32, s * 0.68, 0.21, -2.32, m.carbon);
  }

  return fanRotor;
}
