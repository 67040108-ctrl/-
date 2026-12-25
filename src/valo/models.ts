import * as THREE from 'three';
import type { WeaponId } from './types';

export interface AgentRig {
  group: THREE.Group;
  bodyHitbox: THREE.Mesh;
  headHitbox: THREE.Mesh;
  legLeft: THREE.Mesh;
  legRight: THREE.Mesh;
  gunPivot: THREE.Group;
  visorMat: THREE.MeshStandardMaterial;
  armorMat: THREE.MeshStandardMaterial;
  muzzleFlash: THREE.Mesh;
}

// Multi-part composite 3D tactical agent model (distinct silhouette, crisp enemy/ally readability!)
export function buildAgentModel(isEnemy: boolean, shadowDisc: THREE.Texture): AgentRig {
  const group = new THREE.Group();

  const suitColor = isEnemy ? 0x2a1d24 : 0x1a2833;
  const accentColor = isEnemy ? 0xff4655 : 0x18e0c1;
  const armorColor = isEnemy ? 0x452832 : 0x25444d;

  const suitMat = new THREE.MeshStandardMaterial({ color: suitColor, roughness: 0.78, metalness: 0.1 });
  const armorMat = new THREE.MeshStandardMaterial({ color: armorColor, roughness: 0.42, metalness: 0.48 });
  const visorMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.5,
    roughness: 0.18,
    metalness: 0.6,
  });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x11151a, roughness: 0.7, metalness: 0.2 });
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x1f262e, roughness: 0.35, metalness: 0.78 });

  // Contact shadow disc grounded at Y=0.02
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 1.3),
    new THREE.MeshBasicMaterial({ map: shadowDisc, transparent: true, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  group.add(shadow);

  // Legs + Boots (animated stride!)
  const legGeo = new THREE.BoxGeometry(0.24, 0.78, 0.26);
  const legLeft = new THREE.Mesh(legGeo, suitMat);
  legLeft.position.set(-0.18, 0.44, 0);
  legLeft.castShadow = true;
  group.add(legLeft);
  const bootL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.34), bootMat);
  bootL.position.set(0, -0.34, 0.04);
  legLeft.add(bootL);

  const legRight = new THREE.Mesh(legGeo, suitMat);
  legRight.position.set(0.18, 0.44, 0);
  legRight.castShadow = true;
  group.add(legRight);
  const bootR = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.34), bootMat);
  bootR.position.set(0, -0.34, 0.04);
  legRight.add(bootR);

  // Torso & armored tactical vest
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.7, 0.36), armorMat);
  torso.position.set(0, 1.18, 0);
  torso.castShadow = true;
  group.add(torso);

  // Glowing chest harness rim for crisp Valorant-style enemy outline readability
  const chestStrip = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.39), visorMat);
  chestStrip.position.set(0, 1.36, 0);
  group.add(chestStrip);

  // Shoulder pauldrons
  const padGeo = new THREE.BoxGeometry(0.24, 0.22, 0.32);
  const padL = new THREE.Mesh(padGeo, armorMat);
  padL.position.set(-0.44, 1.4, 0);
  group.add(padL);
  const padR = new THREE.Mesh(padGeo, armorMat);
  padR.position.set(0.44, 1.4, 0);
  group.add(padR);

  // Helmet / Head with glowing visor!
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.4, 0.38), armorMat);
  head.position.set(0, 1.75, 0);
  head.castShadow = true;
  group.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.14), visorMat);
  visor.position.set(0, 1.78, 0.16);
  group.add(visor);

  // Tactical rifle held forward
  const gunPivot = new THREE.Group();
  gunPivot.position.set(0.32, 1.24, 0.28);
  const rifleBody = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.86), gunMat);
  rifleBody.position.z = 0.28;
  gunPivot.add(rifleBody);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 8), gunMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.03, 0.82);
  gunPivot.add(barrel);
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.1), gunMat);
  mag.position.set(0, -0.15, 0.34);
  mag.rotation.x = 0.2;
  gunPivot.add(mag);
  const accentBar = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.03, 0.45), visorMat);
  accentBar.position.set(0, 0.06, 0.3);
  gunPivot.add(accentBar);

  // Enemy muzzle flash cone
  const muzzleFlash = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.52, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.9 })
  );
  muzzleFlash.rotation.x = Math.PI / 2;
  muzzleFlash.position.set(0, 0.03, 1.15);
  muzzleFlash.visible = false;
  gunPivot.add(muzzleFlash);
  group.add(gunPivot);

  // Dedicated invisible hitboxes for razor-sharp FPS head/body raycasts
  const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });
  const bodyHitbox = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.48, 0.56), hitboxMat);
  bodyHitbox.position.set(0, 0.78, 0);
  bodyHitbox.userData.hitPart = 'body';
  group.add(bodyHitbox);

  const headHitbox = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.48, 0.5), hitboxMat);
  headHitbox.position.set(0, 1.76, 0);
  headHitbox.userData.hitPart = 'head';
  group.add(headHitbox);

  return { group, bodyHitbox, headHitbox, legLeft, legRight, gunPivot, visorMat, armorMat, muzzleFlash };
}

export interface ViewModelRig {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  flashMesh: THREE.Mesh;
}

// First-person multi-part weapon viewmodel
export function buildViewModel(weaponId: WeaponId): ViewModelRig {
  const group = new THREE.Group();

  const accentHex =
    weaponId === 'vandal'
      ? 0xff4655
      : weaponId === 'phantom'
        ? 0x18e0c1
        : weaponId === 'operator'
          ? 0xfbbf24
          : weaponId === 'spectre'
            ? 0x38bdf8
            : 0x94a3b8;

  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x1c232b, roughness: 0.34, metalness: 0.82 });
  const gunBodyMat = new THREE.MeshStandardMaterial({ color: 0x2a333e, roughness: 0.46, metalness: 0.58 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.9,
    roughness: 0.25,
    metalness: 0.65,
  });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x1b2026, roughness: 0.82, metalness: 0.1 });

  const isPistol = weaponId === 'classic';
  const isSniper = weaponId === 'operator';
  const bodyLen = isPistol ? 0.34 : isSniper ? 0.92 : weaponId === 'spectre' ? 0.52 : 0.66;

  // Receiver
  const receiver = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, isPistol ? 0.095 : 0.115, bodyLen),
    gunBodyMat
  );
  receiver.position.set(0, 0, -bodyLen * 0.45);
  group.add(receiver);

  // Top rail
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.025, bodyLen * 0.82), darkSteel);
  rail.position.set(0, 0.068, -bodyLen * 0.44);
  group.add(rail);

  // Accent strip running along flank
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.02, bodyLen * 0.7), accentMat);
  strip.position.set(0, 0.015, -bodyLen * 0.45);
  group.add(strip);

  // Barrel & muzzle brake / suppressor
  const barrelLen = isPistol ? 0.08 : isSniper ? 0.42 : weaponId === 'phantom' ? 0.28 : 0.22;
  const barrelRadius = weaponId === 'phantom' ? 0.026 : 0.018;
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(barrelRadius, barrelRadius, barrelLen, 10),
    darkSteel
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.02, -bodyLen - barrelLen * 0.4 + 0.05);
  group.add(barrel);

  // Magazine
  if (!isPistol) {
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.16, 0.085), darkSteel);
    mag.position.set(0, -0.11, -bodyLen * 0.55);
    mag.rotation.x = -0.22;
    group.add(mag);
  }

  // Optic scope / Holo sight
  if (isSniper) {
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.28, 12), darkSteel);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.115, -0.35);
    group.add(scope);
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.028, 12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    lens.position.set(0, 0.115, -0.205);
    group.add(lens);
  } else if (!isPistol) {
    const sightFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.09), darkSteel);
    sightFrame.position.set(0, 0.092, -0.25);
    group.add(sightFrame);
    const holoDot = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 0.018), new THREE.MeshBasicMaterial({ color: accentHex }));
    holoDot.position.set(0, 0.095, -0.204);
    group.add(holoDot);
  }

  // Right tactical hand / grip
  const handR = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.1, 0.16), gloveMat);
  handR.position.set(0.01, -0.1, -0.06);
  group.add(handR);

  // Left support hand (for rifles/SMG)
  if (!isPistol) {
    const handL = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.08, 0.16), gloveMat);
    handL.position.set(-0.04, -0.065, -bodyLen * 0.72);
    group.add(handL);
  }

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.02, -bodyLen - barrelLen + 0.02);
  group.add(muzzlePoint);

  const flashMesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.095, 0),
    new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.95 })
  );
  flashMesh.position.copy(muzzlePoint.position);
  flashMesh.scale.set(1.1, 1.1, 1.9);
  flashMesh.visible = false;
  group.add(flashMesh);

  return { group, muzzlePoint, flashMesh };
}

export function buildSpikeModel(): { group: THREE.Group; coreMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1c2329, roughness: 0.35, metalness: 0.85 });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xff4655,
    emissive: 0xff4655,
    emissiveIntensity: 1.8,
    roughness: 0.15,
    metalness: 0.4,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.22, 6), baseMat);
  base.position.y = 0.11;
  base.castShadow = true;
  group.add(base);

  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.56, 8), coreMat);
  core.position.y = 0.42;
  group.add(core);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.035, 8, 16), coreMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.55;
  group.add(ring);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.28, 6), baseMat);
  cap.position.y = 0.82;
  group.add(cap);

  return { group, coreMat };
}
