import * as THREE from 'three';

export interface TacticalTextures {
  floor: THREE.CanvasTexture;
  wall: THREE.CanvasTexture;
  crate: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  siteA: THREE.CanvasTexture;
  siteB: THREE.CanvasTexture;
  sky: THREE.CanvasTexture;
  shadowDisc: THREE.CanvasTexture;
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}

export function createTacticalTextures(renderer: THREE.WebGLRenderer): TacticalTextures {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  // 1. Sun-bleached sandstone plaza floor tiles
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 512;
  floorCanvas.height = 512;
  const fctx = floorCanvas.getContext('2d')!;
  fctx.fillStyle = '#c8bfb0';
  fctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const shade = 186 + Math.floor((Math.random() - 0.5) * 18);
      fctx.fillStyle = `rgb(${shade + 12}, ${shade + 4}, ${shade - 10})`;
      fctx.fillRect(x * 128 + 3, y * 128 + 3, 122, 122);
    }
  }
  // Subtle surface grain
  for (let i = 0; i < 2200; i++) {
    fctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(60,48,36,0.07)';
    fctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
  }
  // Grout seams
  fctx.strokeStyle = 'rgba(78,68,56,0.45)';
  fctx.lineWidth = 4;
  for (let i = 0; i <= 512; i += 128) {
    fctx.beginPath(); fctx.moveTo(i, 0); fctx.lineTo(i, 512); fctx.stroke();
    fctx.beginPath(); fctx.moveTo(0, i); fctx.lineTo(512, i); fctx.stroke();
  }
  const floor = finalizeTex(floorCanvas, maxAniso, 16, 16);

  // 2. Mediterranean tactical plaster wall with base dado & top cornice strip
  const wallCanvas = document.createElement('canvas');
  wallCanvas.width = 512;
  wallCanvas.height = 512;
  const wctx = wallCanvas.getContext('2d')!;
  wctx.fillStyle = '#ddd3c1';
  wctx.fillRect(0, 0, 512, 512);
  // Subtle lower concrete wainscot
  wctx.fillStyle = '#8b8e93';
  wctx.fillRect(0, 385, 512, 127);
  wctx.fillStyle = '#606670';
  wctx.fillRect(0, 382, 512, 6);
  // Accent teal tactical stripe (Valorant architectural signature)
  wctx.fillStyle = '#1f5e66';
  wctx.fillRect(0, 358, 512, 14);
  // Top trim
  wctx.fillStyle = '#a89a83';
  wctx.fillRect(0, 0, 512, 24);
  // Plaster wear speckles
  for (let i = 0; i < 2000; i++) {
    wctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,250,240,0.08)' : 'rgba(65,55,44,0.06)';
    wctx.fillRect(Math.random() * 512, Math.random() * 512, 4, 4);
  }
  const wall = finalizeTex(wallCanvas, maxAniso, 2, 1);

  // 3. Radianite steel shipping crate (iconic deep teal + hazard stripes + cyan glow vent)
  const crateCanvas = document.createElement('canvas');
  crateCanvas.width = 256;
  crateCanvas.height = 256;
  const cctx = crateCanvas.getContext('2d')!;
  cctx.fillStyle = '#174e59';
  cctx.fillRect(0, 0, 256, 256);
  // Beveled frame
  cctx.strokeStyle = '#0e2f36';
  cctx.lineWidth = 18;
  cctx.strokeRect(9, 9, 238, 238);
  // Diagonal inner ribs
  cctx.fillStyle = '#1c5f6b';
  cctx.fillRect(28, 28, 200, 200);
  cctx.strokeStyle = '#0d3138';
  cctx.lineWidth = 8;
  for (let i = 48; i < 220; i += 34) {
    cctx.beginPath(); cctx.moveTo(32, i); cctx.lineTo(224, i); cctx.stroke();
  }
  // Radiant cyan energy strip
  cctx.fillStyle = '#18e0c1';
  cctx.fillRect(36, 114, 184, 16);
  cctx.fillStyle = '#f59e0b';
  for (let x = 20; x < 240; x += 28) {
    cctx.fillRect(x, 224, 14, 16);
  }
  const crate = finalizeTex(crateCanvas, maxAniso, 1, 1);

  // 4. Warm wood/terracotta cover box
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 256;
  woodCanvas.height = 256;
  const wdctx = woodCanvas.getContext('2d')!;
  wdctx.fillStyle = '#9c6644';
  wdctx.fillRect(0, 0, 256, 256);
  wdctx.strokeStyle = '#5c3721';
  wdctx.lineWidth = 14;
  wdctx.strokeRect(7, 7, 242, 242);
  wdctx.lineWidth = 10;
  wdctx.beginPath();
  wdctx.moveTo(14, 14); wdctx.lineTo(242, 242);
  wdctx.moveTo(242, 14); wdctx.lineTo(14, 242);
  wdctx.stroke();
  const wood = finalizeTex(woodCanvas, maxAniso, 1, 1);

  // 5. Site A & B painted ground decals
  const makeSiteTex = (letter: 'A' | 'B', color: string) => {
    const sc = document.createElement('canvas');
    sc.width = 512;
    sc.height = 512;
    const sctx = sc.getContext('2d')!;
    sctx.clearRect(0, 0, 512, 512);
    // Crisp border hazard zone
    sctx.strokeStyle = color;
    sctx.lineWidth = 18;
    sctx.strokeRect(18, 18, 476, 476);
    sctx.fillStyle = 'rgba(24, 224, 193, 0.08)';
    sctx.fillRect(28, 28, 456, 456);
    // Big bold stencil site letter
    sctx.fillStyle = color;
    sctx.font = '800 260px "Chakra Petch", sans-serif';
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.fillText(letter, 256, 266);
    const tex = new THREE.CanvasTexture(sc);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return tex;
  };
  const siteA = makeSiteTex('A', 'rgba(255, 200, 55, 0.85)');
  const siteB = makeSiteTex('B', 'rgba(255, 200, 55, 0.85)');

  // 6. Bright clear tactical sky gradient dome texture
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 512;
  skyCanvas.height = 512;
  const kctx = skyCanvas.getContext('2d')!;
  const sg = kctx.createLinearGradient(0, 0, 0, 512);
  sg.addColorStop(0, '#1f5aa6');
  sg.addColorStop(0.45, '#68a4dd');
  sg.addColorStop(0.68, '#cfe4f2');
  sg.addColorStop(1, '#e8d7bd');
  kctx.fillStyle = sg;
  kctx.fillRect(0, 0, 512, 512);
  const sky = finalizeTex(skyCanvas, maxAniso);

  // 7. Contact shadow disc
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 128;
  shCanvas.height = 128;
  const shctx = shCanvas.getContext('2d')!;
  const shg = shctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  shg.addColorStop(0, 'rgba(0,0,0,0.48)');
  shg.addColorStop(1, 'rgba(0,0,0,0)');
  shctx.fillStyle = shg;
  shctx.fillRect(0, 0, 128, 128);
  const shadowDisc = finalizeTex(shCanvas, maxAniso);

  return { floor, wall, crate, wood, siteA, siteB, sky, shadowDisc };
}
