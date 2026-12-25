import * as THREE from 'three';
import type { TacticalTextures } from './textures';

export interface ColliderBox {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface SiteZone {
  id: 'A' | 'B';
  x: number;
  z: number;
  halfW: number;
  halfD: number;
}

export interface TacticalMap {
  group: THREE.Group;
  colliders: ColliderBox[];
  shootMeshes: THREE.Object3D[];
  sites: SiteZone[];
  attackSpawns: THREE.Vector3[];
  defendSpawns: THREE.Vector3[];
  waypoints: Record<'A' | 'B' | 'MID', THREE.Vector3[]>;
}

export const ARENA_HALF_W = 34;
export const ARENA_HALF_D = 36;

export function buildTacticalMap(textures: TacticalTextures): TacticalMap {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const shootMeshes: THREE.Object3D[] = [];

  const wallMat = new THREE.MeshStandardMaterial({
    map: textures.wall,
    roughness: 0.88,
    metalness: 0.04,
  });
  const wallDarkMat = new THREE.MeshStandardMaterial({
    color: 0x626b75,
    roughness: 0.78,
    metalness: 0.16,
  });
  const crateMat = new THREE.MeshStandardMaterial({
    map: textures.crate,
    roughness: 0.42,
    metalness: 0.62,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    roughness: 0.84,
    metalness: 0.05,
  });
  const terracottaMat = new THREE.MeshStandardMaterial({
    color: 0xa44a32,
    roughness: 0.9,
    metalness: 0.02,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x20323c,
    roughness: 0.45,
    metalness: 0.55,
  });

  // 1. Extended outdoor ground plane + main plaza floor (no floating box in void!)
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(320, 320),
    new THREE.MeshStandardMaterial({ color: 0xb99d7a, roughness: 0.96, metalness: 0 })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.04;
  outerGround.receiveShadow = true;
  group.add(outerGround);

  const floorMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA_HALF_W * 2 + 2, ARENA_HALF_D * 2 + 2),
    new THREE.MeshStandardMaterial({
      map: textures.floor,
      roughness: 0.82,
      metalness: 0.05,
    })
  );
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  floorMesh.userData.isWorld = true;
  group.add(floorMesh);
  shootMeshes.push(floorMesh);

  // Helper to add a solid box with collider & optional trim roof cap
  const addSolid = (
    id: string,
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    withCap = false,
    yBase = 0
  ) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, yBase + h * 0.5, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.isWorld = true;
    group.add(mesh);
    shootMeshes.push(mesh);

    if (withCap) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.36, d + 0.35), terracottaMat);
      cap.position.set(x, yBase + h + 0.16, z);
      cap.castShadow = true;
      cap.receiveShadow = true;
      group.add(cap);
    }

    colliders.push({
      id,
      minX: x - w * 0.5,
      maxX: x + w * 0.5,
      minY: yBase,
      maxY: yBase + h,
      minZ: z - d * 0.5,
      maxZ: z + d * 0.5,
    });
  };

  // 2. Perimeter Tactical Walls (with architectural height & terracotta caps)
  addSolid('north_wall', 0, -ARENA_HALF_D, ARENA_HALF_W * 2 + 2, 7.5, 2, wallMat, true);
  addSolid('south_wall', 0, ARENA_HALF_D, ARENA_HALF_W * 2 + 2, 7.5, 2, wallMat, true);
  addSolid('west_wall', -ARENA_HALF_W, 0, 2, 7.5, ARENA_HALF_D * 2 + 2, wallMat, true);
  addSolid('east_wall', ARENA_HALF_W, 0, 2, 7.5, ARENA_HALF_D * 2 + 2, wallMat, true);

  // 3. Three-Lane Tactical Partition Walls (Creating A Main, Mid, B Main + Connectors!)
  // Left (A-Side) spine wall with openings at z=-16..-6 (A Heaven/Def), z=-1..+5 (A Link), z=+14..+24 (A Main)
  addSolid('spine_a_1', -10, -24, 1.8, 5.2, 10, wallMat, true);
  addSolid('spine_a_2', -10, -6.5, 1.8, 5.2, 10, wallMat, true);
  addSolid('spine_a_3', -10, 12.5, 1.8, 5.2, 10, wallMat, true);

  // Right (B-Side) spine wall mirrored
  addSolid('spine_b_1', 10, -24, 1.8, 5.2, 10, wallMat, true);
  addSolid('spine_b_2', 10, -6.5, 1.8, 5.2, 10, wallMat, true);
  addSolid('spine_b_3', 10, 12.5, 1.8, 5.2, 10, wallMat, true);

  // Site A front/back choke walls
  addSolid('a_choke_l', -26.5, 10, 12, 5.2, 1.8, wallMat, true);
  addSolid('a_def_bar', -23, -16, 12, 4.6, 1.8, wallDarkMat, false);

  // Site B front/back choke walls
  addSolid('b_choke_r', 26.5, 10, 12, 5.2, 1.8, wallMat, true);
  addSolid('b_def_bar', 23, -16, 12, 4.6, 1.8, wallDarkMat, false);

  // Mid iconic center pillar / arch & courtyard planters
  addSolid('mid_pillar_l', -4.2, -1.5, 2.2, 6.2, 2.2, wallDarkMat, false);
  addSolid('mid_pillar_r', 4.2, -1.5, 2.2, 6.2, 2.2, wallDarkMat, false);
  const archBeam = new THREE.Mesh(new THREE.BoxGeometry(11.6, 1.6, 2.6), wallMat);
  archBeam.position.set(0, 5.9, -1.5);
  archBeam.castShadow = true;
  group.add(archBeam);
  const archTrim = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.36, 3.0), trimMat);
  archTrim.position.set(0, 6.75, -1.5);
  group.add(archTrim);

  // Spawn barrier covers
  addSolid('att_cover_l', -6.5, 22, 4.5, 2.0, 1.4, woodMat);
  addSolid('att_cover_r', 6.5, 22, 4.5, 2.0, 1.4, woodMat);
  addSolid('def_cover_c', 0, -21, 5.2, 2.0, 1.4, crateMat);

  // 4. Site A Radianite Crates & Cover Stack (West X=-21, Z=-4)
  addSolid('a_rad_1', -21.5, -4, 2.6, 2.6, 2.6, crateMat);
  addSolid('a_rad_2', -21.5, -6.7, 2.1, 1.4, 2.1, crateMat);
  addSolid('a_rad_top', -21.5, -4, 1.8, 1.6, 1.8, crateMat, false, 2.6);
  addSolid('a_wood_1', -15.5, 2.5, 2.2, 1.5, 2.2, woodMat);
  addSolid('a_wood_2', -28.5, -9, 2.4, 2.2, 2.4, woodMat);

  // 5. Site B Radianite Crates & Generator Core (East X=+21, Z=-4)
  addSolid('b_rad_1', 21.5, -3.5, 2.8, 2.6, 2.8, crateMat);
  addSolid('b_rad_2', 24.3, -3.5, 2.0, 1.5, 2.0, crateMat);
  addSolid('b_rad_top', 21.5, -3.5, 1.9, 1.6, 1.9, crateMat, false, 2.6);
  addSolid('b_wood_1', 15.8, 2.5, 2.2, 1.5, 2.2, woodMat);
  addSolid('b_wood_2', 28.5, -9, 2.4, 2.2, 2.4, woodMat);

  // Mid tactical crates for head-glitch duels
  addSolid('mid_crate_1', 0, 8.5, 2.4, 1.35, 1.8, crateMat);
  addSolid('mid_crate_2', -4.5, -11, 2.1, 1.6, 2.1, woodMat);
  addSolid('mid_crate_3', 4.5, -11, 2.1, 1.6, 2.1, woodMat);

  // Decorative glowing Radianite beacon poles at sites A & B
  const addBeacon = (x: number, z: number) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 4.6, 8), trimMat);
    pole.position.set(x, 2.3, z);
    pole.castShadow = true;
    group.add(pole);
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      new THREE.MeshStandardMaterial({
        color: 0x18e0c1,
        emissive: 0x18e0c1,
        emissiveIntensity: 1.8,
        roughness: 0.2,
        metalness: 0.3,
      })
    );
    orb.position.set(x, 4.9, z);
    group.add(orb);
  };
  addBeacon(-21.5, -12.5);
  addBeacon(21.5, -12.5);

  // 6. Site A & B painted ground zone decals (offset Y=+0.025 + polygonOffset so zero Z-fighting!)
  const makeZone = (id: 'A' | 'B', x: number, z: number, tex: THREE.Texture) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(11.5, 11.5),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.03, z);
    group.add(mesh);
    return { id, x, z, halfW: 5.75, halfD: 5.75 };
  };

  const sites: SiteZone[] = [
    makeZone('A', -21.5, -3.5, textures.siteA),
    makeZone('B', 21.5, -3.5, textures.siteB),
  ];

  // 7. Distant Mediterranean Skyline Silhouettes outside arena for natural horizon depth
  const skylineMat = new THREE.MeshStandardMaterial({ color: 0xc2b29c, roughness: 0.92, metalness: 0.02 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x8f4632, roughness: 0.9, metalness: 0.02 });
  const buildings = [
    { x: -48, z: -28, w: 14, h: 18, d: 18 },
    { x: -46, z: 12, w: 16, h: 13, d: 22 },
    { x: 48, z: -22, w: 15, h: 21, d: 19 },
    { x: 46, z: 18, w: 14, h: 14, d: 20 },
    { x: -18, z: -52, w: 22, h: 16, d: 14 },
    { x: 20, z: -54, w: 18, h: 22, d: 14 },
    { x: 0, z: 54, w: 30, h: 14, d: 12 },
  ];
  for (const b of buildings) {
    const bm = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), skylineMat);
    bm.position.set(b.x, b.h * 0.5, b.z);
    group.add(bm);
    const rm = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.8, 1.0, b.d + 0.8), roofMat);
    rm.position.set(b.x, b.h + 0.5, b.z);
    group.add(rm);
  }

  // Stylized cypress / olive tree silhouettes outside walls
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b6647, roughness: 0.88 });
  [
    [-39, -10], [-39, 25], [39, -8], [39, 28], [-28, -44], [28, -44],
  ].forEach(([tx, tz]) => {
    const t = new THREE.Group();
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 4, 7), trunkMat);
    tr.position.y = 2;
    t.add(tr);
    const foliage = new THREE.Mesh(new THREE.ConeGeometry(2.2, 8.5, 8), leafMat);
    foliage.position.y = 7;
    t.add(foliage);
    t.position.set(tx, 0, tz);
    group.add(t);
  });

  const attackSpawns = [
    new THREE.Vector3(0, 0, 29),
    new THREE.Vector3(-4.5, 0, 29.5),
    new THREE.Vector3(4.5, 0, 29.5),
  ];
  const defendSpawns = [
    new THREE.Vector3(0, 0, -29),
    new THREE.Vector3(-5, 0, -28.5),
    new THREE.Vector3(5, 0, -28.5),
  ];

  const waypoints = {
    A: [
      new THREE.Vector3(-19, 0, 20),
      new THREE.Vector3(-16, 0, 9),
      new THREE.Vector3(-21.5, 0, -3.5),
      new THREE.Vector3(-17, 0, -14),
    ],
    B: [
      new THREE.Vector3(19, 0, 20),
      new THREE.Vector3(16, 0, 9),
      new THREE.Vector3(21.5, 0, -3.5),
      new THREE.Vector3(17, 0, -14),
    ],
    MID: [
      new THREE.Vector3(0, 0, 16),
      new THREE.Vector3(0, 0, 4),
      new THREE.Vector3(0, 0, -8),
      new THREE.Vector3(0, 0, -17),
    ],
  };

  return { group, colliders, shootMeshes, sites, attackSpawns, defendSpawns, waypoints };
}
