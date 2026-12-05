import * as THREE from 'three';

// Gran Turismo / Motorsport sidewall compound stripe colors
const COMPOUND_STRIPE_COLOR = {
  CH: 0x9aa4b2,
  CM: 0x9aa4b2,
  CS: 0x9aa4b2,
  SH: 0xd0d8e4,
  SM: 0xd0d8e4,
  SS: 0xd0d8e4,
  RH: 0xf4f7fb, // Racing Hard: White
  RM: 0xffc82e, // Racing Medium: Yellow
  RS: 0xe6192e, // Racing Soft: Red
  RW: 0x1c9eff, // Racing Rain: Blue
};

/**
 * Creates a standalone 3D wheel assembly separated into:
 * - stationaryGroup: Brake caliper (follows steer, stroke, camber, toe — does NOT spin)
 * - spinGroup: Tire casing, sidewall stripe, brake disc, and swappable 3D rim design
 *
 * Orientation: Wheel axle lies along local X axis; +X is Left (outward for Left wheels),
 * -X is Right (outward for Right wheels).
 */
export function createWheelAssembly({
  wheelId = 'spoke5',
  radius = 0.34,
  width = 0.27,
  side = 1, // +1 = Left wheel (outer face toward +X), -1 = Right wheel (outer face toward -X)
  tireId = 'RS',
}) {
  const stationaryGroup = new THREE.Group();
  const spinGroup = new THREE.Group();

  const rimRadius = radius * 0.66;
  const outerFaceX = side * (width * 0.5);

  // 1. Tire rubber casing (cylindrical tread + subtle chamfered sidewalls via LatheGeometry)
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x15171c,
    roughness: 0.88,
    metalness: 0.05,
  });

  const halfW = width * 0.5;
  const shoulderW = halfW * 0.84;
  const profile = [
    new THREE.Vector2(rimRadius * 0.98, -halfW),
    new THREE.Vector2(radius * 0.94, -halfW),
    new THREE.Vector2(radius, -shoulderW),
    new THREE.Vector2(radius, shoulderW),
    new THREE.Vector2(radius * 0.94, halfW),
    new THREE.Vector2(rimRadius * 0.98, halfW),
  ];
  const tireGeo = new THREE.LatheGeometry(profile, 28);
  tireGeo.rotateZ(-Math.PI / 2); // align lathe Y axis onto X axle
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  spinGroup.add(tireMesh);

  // Compound color racing sidewall ring on outer face
  const stripeColor = COMPOUND_STRIPE_COLOR[tireId] || 0xe6192e;
  const isRacingTire = tireId.startsWith('R');
  if (isRacingTire) {
    const ringGeo = new THREE.RingGeometry(rimRadius * 1.12, rimRadius * 1.22, 32);
    ringGeo.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: stripeColor, side: THREE.DoubleSide });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.x = outerFaceX + side * 0.002;
    spinGroup.add(ringMesh);
  }

  // 2. Inner metallic rim barrel
  const barrelMat = new THREE.MeshStandardMaterial({
    color: wheelId === 'mesh' ? 0xd4b26a : wheelId === 'aerodisc' ? 0x262c36 : 0xd5dde8,
    metalness: 0.85,
    roughness: 0.22,
  });
  const lipMat = new THREE.MeshStandardMaterial({
    color: 0xeaf0f8,
    metalness: 0.92,
    roughness: 0.14,
  });

  const barrelGeo = new THREE.CylinderGeometry(rimRadius, rimRadius, width * 0.88, 24, 1, true);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, new THREE.MeshStandardMaterial({ color: 0x222730, metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide }));
  spinGroup.add(barrel);

  // Outer rim lip ring
  const lipGeo = new THREE.TorusGeometry(rimRadius * 0.97, radius * 0.032, 10, 28);
  lipGeo.rotateY(Math.PI / 2);
  const lip = new THREE.Mesh(lipGeo, lipMat);
  lip.position.x = outerFaceX * 0.92;
  spinGroup.add(lip);

  // 3. Vented brake rotor (spins with wheel) + Stationary red brake caliper
  const rotorGeo = new THREE.CylinderGeometry(rimRadius * 0.74, rimRadius * 0.74, 0.028, 20);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotorMat = new THREE.MeshStandardMaterial({ color: 0x8f98a6, metalness: 0.85, roughness: 0.36 });
  const rotor = new THREE.Mesh(rotorGeo, rotorMat);
  rotor.position.x = -side * (width * 0.08);
  spinGroup.add(rotor);

  const caliperGeo = new THREE.BoxGeometry(0.075, rimRadius * 0.56, rimRadius * 0.34);
  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xe6192e, metalness: 0.45, roughness: 0.32 });
  const caliper = new THREE.Mesh(caliperGeo, caliperMat);
  caliper.position.set(-side * (width * 0.05), 0, -rimRadius * 0.52);
  stationaryGroup.add(caliper);

  // 4. Center Hub Cap
  const hubDepth = wheelId === 'deepdish' ? outerFaceX * 0.25 : outerFaceX * 0.62;
  const hubGeo = new THREE.CylinderGeometry(rimRadius * 0.25, rimRadius * 0.28, width * 0.24, 16);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, barrelMat);
  hub.position.x = hubDepth;
  spinGroup.add(hub);

  // Center lock nut accent
  const nutGeo = new THREE.CylinderGeometry(rimRadius * 0.11, rimRadius * 0.11, 0.05, 6);
  nutGeo.rotateZ(Math.PI / 2);
  const nutMat = new THREE.MeshStandardMaterial({
    color: side > 0 ? 0xe6192e : 0x1e88ff,
    metalness: 0.75,
    roughness: 0.25,
  });
  const nut = new THREE.Mesh(nutGeo, nutMat);
  nut.position.x = hubDepth + side * (width * 0.13);
  spinGroup.add(nut);

  // 5. Swappable Rim Spoke Design
  const faceX = wheelId === 'deepdish' ? outerFaceX * 0.36 : outerFaceX * 0.72;

  if (wheelId === 'spoke5') {
    const spokeLen = rimRadius * 0.86;
    const spokeGeo = new THREE.BoxGeometry(0.032, spokeLen, rimRadius * 0.17);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(spokeGeo, barrelMat);
      spoke.position.set(faceX, Math.cos(a) * spokeLen * 0.48, Math.sin(a) * spokeLen * 0.48);
      spoke.rotation.x = a;
      spinGroup.add(spoke);
    }
  } else if (wheelId === 'spoke10') {
    const spokeLen = rimRadius * 0.90;
    const spokeGeo = new THREE.BoxGeometry(0.026, spokeLen, rimRadius * 0.085);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const spoke = new THREE.Mesh(spokeGeo, barrelMat);
      spoke.position.set(faceX, Math.cos(a) * spokeLen * 0.48, Math.sin(a) * spokeLen * 0.48);
      spoke.rotation.x = a;
      spinGroup.add(spoke);
    }
  } else if (wheelId === 'mesh') {
    // Classic BBS / Y-spoke motorsport racing mesh (6 pairs of Y-spokes)
    const spokeLen = rimRadius * 0.88;
    const spokeGeo = new THREE.BoxGeometry(0.024, spokeLen, rimRadius * 0.07);
    for (let i = 0; i < 6; i++) {
      const baseA = (i / 6) * Math.PI * 2;
      for (const offset of [-0.14, 0.14]) {
        const a = baseA + offset;
        const spoke = new THREE.Mesh(spokeGeo, barrelMat);
        spoke.position.set(
          faceX,
          Math.cos(baseA + offset * 0.65) * spokeLen * 0.48,
          Math.sin(baseA + offset * 0.65) * spokeLen * 0.48
        );
        spoke.rotation.x = a;
        spinGroup.add(spoke);
      }
    }
  } else if (wheelId === 'deepdish') {
    // Stepped deep outer barrel + 6 sculpted concave spokes
    const stepGeo = new THREE.CylinderGeometry(rimRadius * 0.96, rimRadius * 0.92, width * 0.36, 24, 1, true);
    stepGeo.rotateZ(Math.PI / 2);
    const step = new THREE.Mesh(stepGeo, lipMat);
    step.position.x = outerFaceX * 0.68;
    spinGroup.add(step);

    const spokeLen = rimRadius * 0.86;
    const spokeGeo = new THREE.BoxGeometry(0.04, spokeLen, rimRadius * 0.16);
    const darkSpokeMat = new THREE.MeshStandardMaterial({ color: 0x3b4454, metalness: 0.8, roughness: 0.25 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spoke = new THREE.Mesh(spokeGeo, darkSpokeMat);
      spoke.position.set(faceX, Math.cos(a) * spokeLen * 0.48, Math.sin(a) * spokeLen * 0.48);
      spoke.rotation.x = a;
      spinGroup.add(spoke);
    }
  } else if (wheelId === 'aerodisc') {
    // Turbofan aero cover disc + radial vanes
    const discGeo = new THREE.CylinderGeometry(rimRadius * 0.95, rimRadius * 0.95, 0.024, 28);
    discGeo.rotateZ(Math.PI / 2);
    const disc = new THREE.Mesh(discGeo, barrelMat);
    disc.position.x = outerFaceX * 0.84;
    spinGroup.add(disc);

    const vaneGeo = new THREE.BoxGeometry(0.028, rimRadius * 0.36, rimRadius * 0.055);
    const vaneMat = new THREE.MeshStandardMaterial({ color: 0xe6192e, metalness: 0.5, roughness: 0.35 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const vane = new THREE.Mesh(vaneGeo, i % 4 === 0 ? vaneMat : lipMat);
      vane.position.set(
        outerFaceX * 0.88,
        Math.cos(a) * rimRadius * 0.72,
        Math.sin(a) * rimRadius * 0.72
      );
      vane.rotation.x = a + 0.35;
      spinGroup.add(vane);
    }
  }

  return { stationaryGroup, spinGroup };
}
