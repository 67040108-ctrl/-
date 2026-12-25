import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TacticalAudio } from './audio';
import { buildTacticalMap, type ColliderBox, type TacticalMap } from './map';
import { buildAgentModel, buildSpikeModel, buildViewModel, type AgentRig, type ViewModelRig } from './models';
import { createTacticalTextures, type TacticalTextures } from './textures';
import {
  BUY_TIME_SEC,
  DEFUSE_TIME_SEC,
  type Difficulty,
  type GamePhase,
  type HudState,
  type KillFeedItem,
  LIVE_TIME_SEC,
  type MatchStats,
  type MinimapActor,
  PLANT_TIME_SEC,
  ROUNDS_TO_WIN,
  type ShieldTier,
  SPIKE_FUSE_SEC,
  type TeamSide,
  type WeaponId,
  WEAPONS,
} from './types';

// Pre-allocated math helpers (zero GC inside render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

const BOT_NAMES_ALLY = ['SOVA-TH', 'JETT-BKK'];
const BOT_NAMES_ENEMY = ['VIPER-X', 'REYNA-09', 'OMEN-Z'];

interface BotActor {
  id: string;
  name: string;
  team: 'ally' | 'enemy';
  side: TeamSide;
  rig: AgentRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  weapon: WeaponId;
  lane: 'A' | 'B' | 'MID';
  wpIndex: number;
  fireCooldown: number;
  blindTimer: number;
  hitFlashTimer: number;
  walkCycle: number;
  strafeDir: number;
  strafeTimer: number;
  spottedTimer: number;
  plantTimer: number;
  muzzleFlashTimer: number;
}

interface TracerFX {
  line: THREE.Line;
  life: number;
}

interface ImpactFX {
  mesh: THREE.Mesh;
  life: number;
  vy: number;
}

interface SmokeOrb {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  radius: number;
  life: number;
}

interface FlashOrb {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
  fromPlayer: boolean;
}

function detectSoftwareGl(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export class ValoEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: TacticalTextures;
  private map: TacticalMap;
  private audio: TacticalAudio;
  private raycaster = new THREE.Raycaster();
  private isSoftwareGl: boolean;

  private onHudUpdate: (hud: HudState) => void;
  private onMatchEnd: (won: boolean, stats: MatchStats, aces: number) => void;

  private frameId = 0;
  private disposed = false;
  private lastNow = performance.now();
  private hudEmitTimer = 0;
  private elapsed = 0;

  // Game State
  private phase: GamePhase = 'TITLE';
  private round = 1;
  private allyScore = 0;
  private enemyScore = 0;
  private roundTimer = BUY_TIME_SEC;
  private roundEndTimer = 0;
  private side: TeamSide = 'attack';
  private difficulty: Difficulty = 'normal';
  private sensitivity = 1.0;
  private buyOpen = false;

  // Player State
  private px = 0;
  private py = 0;
  private pz = 29;
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private yaw = 0; // 0 looks toward -Z
  private pitch = 0;
  private onGround = true;
  private crouching = false;
  private walking = false;
  private hp = 100;
  private shield: ShieldTier = 0;
  private maxShield: ShieldTier = 0;
  private credits = 800;
  private playerAlive = true;
  private stepAccum = 0;
  private viewBob = 0;

  // Weapon & Combat State
  private weapon: WeaponId = 'classic';
  private primaryWeapon: WeaponId | null = null;
  private ammoMap: Record<WeaponId, number> = {
    classic: WEAPONS.classic.magSize,
    spectre: WEAPONS.spectre.magSize,
    phantom: WEAPONS.phantom.magSize,
    vandal: WEAPONS.vandal.magSize,
    operator: WEAPONS.operator.magSize,
  };
  private reloading = false;
  private reloadTimer = 0;
  private fireCooldown = 0;
  private spreadBloom = 0;
  private recoilPitch = 0;
  private ads = false;
  private firingHeld = false;
  private singleShotQueued = false;
  private viewModel: ViewModelRig | null = null;
  private viewFlashTimer = 0;
  private viewKickZ = 0;

  // Abilities
  private flashCharges = 1;
  private smokeCharges = 1;
  private dashCooldown = 0;
  private dashTimer = 0;
  private dashDir = new THREE.Vector3();
  private ultPoints = 1;
  private ultMax = 5;
  private overdriveTimer = 0;

  // Visual / Feedback overlays
  private blindAlpha = 0;
  private damageFlash = 0;
  private healFlash = 0;
  private hitmarker: 'none' | 'body' | 'head' = 'none';
  private hitmarkerTimer = 0;
  private killStreak = 0;
  private killBannerId = 0;
  private killBannerText = '';
  private roundBannerTitle = '';
  private roundBannerSub = '';
  private roundBannerTone: 'win' | 'loss' | 'neutral' = 'neutral';
  private acesThisMatch = 0;

  // Spike
  private spikeState: 'carried' | 'planted' | 'defused' | 'detonated' = 'carried';
  private spikeSite: 'A' | 'B' | null = null;
  private spikePos = new THREE.Vector3();
  private spikeTimer = SPIKE_FUSE_SEC;
  private spikeBeepAccum = 0;
  private spikeObj: { group: THREE.Group; coreMat: THREE.MeshStandardMaterial };
  private plantProgress = 0;
  private holdingInteract = false;

  // Entities & FX
  private bots: BotActor[] = [];
  private tracers: TracerFX[] = [];
  private impacts: ImpactFX[] = [];
  private smokes: SmokeOrb[] = [];
  private flashes: FlashOrb[] = [];
  private killfeed: KillFeedItem[] = [];
  private killfeedId = 1;

  // Stats
  private stats: MatchStats = {
    kills: 0,
    deaths: 0,
    headshots: 0,
    shotsFired: 0,
    shotsHit: 0,
    plants: 0,
    defuses: 0,
    bestStreak: 0,
  };

  // Input state
  private keys: Record<string, boolean> = {};
  private pointerLocked = false;
  private dragLooking = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  constructor(
    container: HTMLElement,
    onHudUpdate: (hud: HudState) => void,
    onMatchEnd: (won: boolean, stats: MatchStats, aces: number) => void
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onMatchEnd = onMatchEnd;
    this.audio = new TacticalAudio();
    this.isSoftwareGl = detectSoftwareGl();

    // Renderer setup per Three.js skill directive
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    container.appendChild(this.renderer.domElement);

    // Scene, Fog, Sky, Environment
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcfe0ec);
    this.scene.fog = new THREE.Fog(0xd8ccb8, 48, 128);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 220);
    this.scene.add(this.camera);

    // Textures & Arena Map
    this.textures = createTacticalTextures(this.renderer);
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(145, 24, 16),
      new THREE.MeshBasicMaterial({ map: this.textures.sky, side: THREE.BackSide, fog: false })
    );
    this.scene.add(skyDome);

    this.map = buildTacticalMap(this.textures);
    this.scene.add(this.map.group);

    // Warm/Cool 3-Point Outdoor Tactical Lighting Rig
    const hemi = new THREE.HemisphereLight(0xbce0fd, 0xb89670, 0.85);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d6, 2.05);
    sun.position.set(32, 48, 28);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 140;
    const d = 44;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x7dd3fc, 0.48);
    rim.position.set(-28, 18, -32);
    this.scene.add(rim);

    // Spike prop
    this.spikeObj = buildSpikeModel();
    this.spikeObj.group.visible = false;
    this.scene.add(this.spikeObj.group);

    // Weapon viewmodel
    this.equipViewModel('classic');

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHud();
    this.scheduleNextTick();
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('contextmenu', this.handleContextMenu);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'LIVE' || this.phase === 'BUY') e.preventDefault();
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    this.keys[e.code] = true;

    if (this.phase === 'TITLE' || this.phase === 'MATCH_END') return;

    if (e.code === 'KeyB') {
      if (this.phase === 'BUY') {
        this.setBuyOpen(!this.buyOpen);
      }
      return;
    }

    if (e.code === 'Escape' && this.buyOpen) {
      this.setBuyOpen(false);
      return;
    }

    if (this.buyOpen) return;

    if (e.code === 'Digit1' && this.primaryWeapon) this.switchWeapon(this.primaryWeapon);
    if (e.code === 'Digit2') this.switchWeapon('classic');
    if (e.code === 'KeyR') this.startReload();
    if (e.code === 'KeyQ' && this.phase === 'LIVE' && this.playerAlive) this.castFlash();
    if (e.code === 'KeyE' && this.phase === 'LIVE' && this.playerAlive) this.castSmoke();
    if (e.code === 'KeyC' && this.phase === 'LIVE' && this.playerAlive) this.castDash();
    if (e.code === 'KeyX' && this.phase === 'LIVE' && this.playerAlive) this.castUltimate();
    if (e.code === 'KeyF' || e.code === 'Digit4') this.holdingInteract = true;
    if (e.code === 'ShiftLeft') this.walking = true;
    if (e.code === 'ControlLeft') this.crouching = true;
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
    if (e.code === 'KeyF' || e.code === 'Digit4') this.holdingInteract = false;
    if (e.code === 'ShiftLeft') this.walking = false;
    if (e.code === 'ControlLeft') this.crouching = false;
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'BUY' && this.phase !== 'LIVE') return;
    if (this.buyOpen || !this.playerAlive) return;

    const sens = 0.0022 * this.sensitivity * (this.ads && this.weapon === 'operator' ? 0.45 : this.ads ? 0.72 : 1);
    if (this.pointerLocked) {
      this.yaw -= e.movementX * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -1.35, 1.35);
    } else if (this.dragLooking) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.yaw -= dx * sens * 1.4;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens * 1.4, -1.35, 1.35);
    }
  };

  private handleMouseDown = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('[data-ui="true"]')) return;
    if (this.phase !== 'BUY' && this.phase !== 'LIVE') return;
    if (this.buyOpen) return;

    this.audio.unlock();
    if (!this.pointerLocked) {
      this.requestPointerLock();
      this.dragLooking = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }

    if (e.button === 0) {
      this.firingHeld = true;
      this.singleShotQueued = true;
    } else if (e.button === 2) {
      this.ads = !this.ads;
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.firingHeld = false;
      this.dragLooking = false;
    }
  };

  public requestPointerLock(): void {
    try {
      const dom = this.renderer.domElement;
      if (dom.requestPointerLock) {
        void dom.requestPointerLock();
      }
    } catch {
      // ignore in sandboxed iframes
    }
  }

  public setSettings(sensitivity: number, volume: number, muted: boolean): void {
    this.sensitivity = sensitivity;
    this.audio.setVolume(volume);
    this.audio.setMuted(muted);
  }

  public setBuyOpen(open: boolean): void {
    this.buyOpen = open;
    if (open && document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    } else if (!open && (this.phase === 'BUY' || this.phase === 'LIVE')) {
      this.requestPointerLock();
    }
    this.emitHud();
  }

  public startMatch(side: TeamSide, difficulty: Difficulty): void {
    this.audio.unlock();
    this.side = side;
    this.difficulty = difficulty;
    this.round = 1;
    this.allyScore = 0;
    this.enemyScore = 0;
    this.credits = 800;
    this.primaryWeapon = null;
    this.weapon = 'classic';
    this.shield = 0;
    this.maxShield = 0;
    this.flashCharges = 1;
    this.smokeCharges = 1;
    this.ultPoints = 1;
    this.acesThisMatch = 0;
    this.killfeed = [];
    this.stats = {
      kills: 0,
      deaths: 0,
      headshots: 0,
      shotsFired: 0,
      shotsHit: 0,
      plants: 0,
      defuses: 0,
      bestStreak: 0,
    };

    this.setupRound();
    this.requestPointerLock();
    this.emitHud();
  }

  public returnToTitle(): void {
    this.phase = 'TITLE';
    this.buyOpen = false;
    this.clearBots();
    this.clearFX();
    this.spikeObj.group.visible = false;
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
    if (this.viewModel) this.viewModel.group.visible = false;
    this.emitHud();
  }

  public skipBuyPhase(): void {
    if (this.phase === 'BUY') {
      this.phase = 'LIVE';
      this.roundTimer = LIVE_TIME_SEC;
      this.buyOpen = false;
      this.requestPointerLock();
      this.emitHud();
    }
  }

  public buyItem(kind: WeaponId | 'shield25' | 'shield50' | 'flash' | 'smoke'): boolean {
    if (this.phase !== 'BUY') return false;
    if (kind === 'shield25') {
      if (this.credits < 400 || this.maxShield >= 25) return false;
      this.credits -= 400;
      this.shield = 25;
      this.maxShield = 25;
    } else if (kind === 'shield50') {
      const cost = this.maxShield === 25 ? 600 : 1000;
      if (this.credits < cost || this.maxShield >= 50) return false;
      this.credits -= cost;
      this.shield = 50;
      this.maxShield = 50;
    } else if (kind === 'flash') {
      if (this.credits < 250 || this.flashCharges >= 2) return false;
      this.credits -= 250;
      this.flashCharges++;
    } else if (kind === 'smoke') {
      if (this.credits < 200 || this.smokeCharges >= 2) return false;
      this.credits -= 200;
      this.smokeCharges++;
    } else {
      const spec = WEAPONS[kind];
      if (this.credits < spec.cost || this.primaryWeapon === kind) return false;
      this.credits -= spec.cost;
      this.primaryWeapon = kind;
      this.ammoMap[kind] = spec.magSize;
      this.switchWeapon(kind);
    }
    this.audio.playBuy();
    this.emitHud();
    return true;
  }

  private setupRound(): void {
    this.clearFX();
    this.clearBots();

    this.phase = 'BUY';
    this.roundTimer = BUY_TIME_SEC;
    this.buyOpen = false;
    this.hp = 100;
    this.shield = this.maxShield;
    this.playerAlive = true;
    this.reloading = false;
    this.reloadTimer = 0;
    this.ads = false;
    this.spreadBloom = 0;
    this.recoilPitch = 0;
    this.blindAlpha = 0;
    this.damageFlash = 0;
    this.healFlash = 0;
    this.killStreak = 0;
    this.dashCooldown = 0;
    this.dashTimer = 0;
    this.overdriveTimer = 0;
    this.plantProgress = 0;
    this.spikeState = 'carried';
    this.spikeSite = null;
    this.spikeTimer = SPIKE_FUSE_SEC;
    this.spikeObj.group.visible = false;

    // Refill magazines & give 1 free smoke per round
    (Object.keys(WEAPONS) as WeaponId[]).forEach((id) => {
      this.ammoMap[id] = WEAPONS[id].magSize;
    });
    this.smokeCharges = Math.max(this.smokeCharges, 1);
    this.flashCharges = Math.max(this.flashCharges, 1);

    const activeWeapon = this.primaryWeapon ?? 'classic';
    this.equipViewModel(activeWeapon);
    this.weapon = activeWeapon;

    // Position player at spawn facing mid/enemy
    const mySpawns = this.side === 'attack' ? this.map.attackSpawns : this.map.defendSpawns;
    const foeSpawns = this.side === 'attack' ? this.map.defendSpawns : this.map.attackSpawns;
    this.px = mySpawns[0].x;
    this.py = 0;
    this.pz = mySpawns[0].z;
    this.pvx = 0;
    this.pvy = 0;
    this.pvz = 0;
    this.yaw = this.side === 'attack' ? 0 : Math.PI;
    this.pitch = 0;

    // Spawn 2 allied bots + 3 enemy bots (crisp 3v3 tactical firefights!)
    const lanes: Array<'A' | 'B' | 'MID'> = ['A', 'B', 'MID'];
    const botWeapon: WeaponId = this.round === 1 ? 'classic' : this.round === 2 ? 'spectre' : 'vandal';

    BOT_NAMES_ALLY.forEach((name, idx) => {
      const sp = mySpawns[idx + 1] ?? mySpawns[0];
      const rig = buildAgentModel(false, this.textures.shadowDisc);
      rig.group.position.copy(sp);
      this.scene.add(rig.group);
      this.bots.push({
        id: `ally_${idx}`,
        name,
        team: 'ally',
        side: this.side,
        rig,
        x: sp.x,
        y: 0,
        z: sp.z,
        yaw: this.side === 'attack' ? 0 : Math.PI,
        hp: this.round >= 3 ? 125 : 100,
        maxHp: this.round >= 3 ? 125 : 100,
        alive: true,
        weapon: this.round >= 3 ? 'phantom' : botWeapon,
        lane: lanes[idx % 2],
        wpIndex: this.side === 'attack' ? 0 : 2,
        fireCooldown: 0.4,
        blindTimer: 0,
        hitFlashTimer: 0,
        walkCycle: Math.random() * 6,
        strafeDir: Math.random() < 0.5 ? -1 : 1,
        strafeTimer: 1.5,
        spottedTimer: 0,
        plantTimer: 0,
        muzzleFlashTimer: 0,
      });
    });

    const foeSide: TeamSide = this.side === 'attack' ? 'defend' : 'attack';
    BOT_NAMES_ENEMY.forEach((name, idx) => {
      const sp = foeSpawns[idx] ?? foeSpawns[0];
      const rig = buildAgentModel(true, this.textures.shadowDisc);
      rig.group.position.copy(sp);
      rig.bodyHitbox.userData.botId = `enemy_${idx}`;
      rig.headHitbox.userData.botId = `enemy_${idx}`;
      this.scene.add(rig.group);
      this.bots.push({
        id: `enemy_${idx}`,
        name,
        team: 'enemy',
        side: foeSide,
        rig,
        x: sp.x,
        y: 0,
        z: sp.z,
        yaw: foeSide === 'attack' ? 0 : Math.PI,
        hp: this.round >= 3 ? 125 : 100,
        maxHp: this.round >= 3 ? 125 : 100,
        alive: true,
        weapon: botWeapon,
        lane: lanes[idx],
        wpIndex: foeSide === 'attack' ? 0 : 2,
        fireCooldown: 0.6,
        blindTimer: 0,
        hitFlashTimer: 0,
        walkCycle: Math.random() * 6,
        strafeDir: Math.random() < 0.5 ? -1 : 1,
        strafeTimer: 1.4,
        spottedTimer: 0,
        plantTimer: 0,
        muzzleFlashTimer: 0,
      });
    });
  }

  private equipViewModel(id: WeaponId): void {
    if (this.viewModel) {
      this.camera.remove(this.viewModel.group);
    }
    this.viewModel = buildViewModel(id);
    this.viewModel.group.position.set(0.28, -0.25, -0.34);
    this.viewModel.group.visible = this.phase !== 'TITLE';
    this.camera.add(this.viewModel.group);
  }

  private switchWeapon(id: WeaponId): void {
    if (this.weapon === id) return;
    this.weapon = id;
    this.reloading = false;
    this.reloadTimer = 0;
    this.ads = false;
    this.equipViewModel(id);
    this.emitHud();
  }

  private startReload(): void {
    const spec = WEAPONS[this.weapon];
    if (this.reloading || this.ammoMap[this.weapon] >= spec.magSize) return;
    this.reloading = true;
    this.reloadTimer = spec.reloadTime;
    this.ads = false;
    this.audio.playReload();
  }

  private castFlash(): void {
    if (this.flashCharges <= 0) return;
    this.flashCharges--;
    this.camera.getWorldDirection(_v1);
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 1),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    mesh.position.copy(this.camera.position).addScaledVector(_v1, 0.8);
    this.scene.add(mesh);
    this.flashes.push({
      mesh,
      pos: mesh.position.clone(),
      vel: _v1.clone().multiplyScalar(22).add(new THREE.Vector3(0, 3.2, 0)),
      fuse: 0.72,
      fromPlayer: true,
    });
    this.audio.playDash();
  }

  private castSmoke(): void {
    if (this.smokeCharges <= 0) return;
    this.smokeCharges--;
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const hits = this.raycaster.intersectObjects(this.map.shootMeshes, false);
    const target = hits.length > 0 && hits[0].distance < 26
      ? hits[0].point.clone()
      : this.camera.position.clone().addScaledVector(this.camera.getWorldDirection(_v1), 14);
    target.y = Math.max(0.2, target.y);

    const radius = 3.8;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 20, 16),
      new THREE.MeshStandardMaterial({
        color: 0x3b4d63,
        emissive: 0x163847,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.9,
        roughness: 0.9,
        metalness: 0.05,
        depthWrite: false,
      })
    );
    mesh.position.set(target.x, radius * 0.55, target.z);
    this.scene.add(mesh);
    this.smokes.push({ mesh, pos: mesh.position.clone(), radius, life: 11.5 });
    this.audio.playSmoke();
  }

  private castDash(): void {
    if (this.dashCooldown > 0) return;
    this.dashCooldown = 7.5;
    this.dashTimer = 0.22;
    const moveZ = (this.keys['KeyS'] ? 1 : 0) - (this.keys['KeyW'] ? 1 : 0);
    const moveX = (this.keys['KeyD'] ? 1 : 0) - (this.keys['KeyA'] ? 1 : 0);
    this.dashDir.set(moveX, 0, moveZ);
    if (this.dashDir.lengthSq() < 0.01) this.dashDir.set(0, 0, -1);
    this.dashDir.normalize().applyAxisAngle(_up, this.yaw);
    this.audio.playDash();
  }

  private castUltimate(): void {
    if (this.ultPoints < this.ultMax || this.overdriveTimer > 0) return;
    this.ultPoints = 0;
    this.overdriveTimer = 10.5;
    this.hp = Math.min(100, this.hp + 35);
    this.healFlash = 0.6;
    this.audio.playKillChime(5);
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => this.tick(), 65);
        }
      };
      this.frameId = window.setTimeout(poll, 6);
    } else {
      this.frameId = window.requestAnimationFrame(() => this.tick());
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min((now - this.lastNow) / 1000, 0.05);
    this.lastNow = now;
    this.elapsed += dt;

    if (this.phase === 'TITLE') {
      // Smooth scenic camera sweep over the tactical arena
      const ang = this.elapsed * 0.14;
      this.camera.position.set(Math.cos(ang) * 28, 12.5, Math.sin(ang) * 26);
      this.camera.lookAt(0, 2.2, -2);
    } else {
      this.updateGame(dt);
    }

    this.renderer.render(this.scene, this.camera);

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.06) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }

    this.scheduleNextTick();
  }

  private updateGame(dt: number): void {
    // Decay feedback flashes
    this.blindAlpha = Math.max(0, this.blindAlpha - dt * 0.6);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
    this.healFlash = Math.max(0, this.healFlash - dt * 1.8);
    this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
    if (this.hitmarkerTimer <= 0) this.hitmarker = 'none';
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
    this.viewFlashTimer = Math.max(0, this.viewFlashTimer - dt);
    this.viewKickZ = THREE.MathUtils.damp(this.viewKickZ, 0, 14, dt);
    this.spreadBloom = THREE.MathUtils.damp(this.spreadBloom, 0, 8.5, dt);
    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 9.0, dt);

    // Round phase timer
    if (this.phase === 'BUY') {
      this.roundTimer -= dt;
      if (this.roundTimer <= 0) {
        this.phase = 'LIVE';
        this.roundTimer = LIVE_TIME_SEC;
        this.buyOpen = false;
        this.requestPointerLock();
      }
    } else if (this.phase === 'LIVE') {
      if (this.spikeState === 'planted') {
        this.spikeTimer -= dt;
        const rate = this.spikeTimer < 5 ? 0.16 : this.spikeTimer < 12 ? 0.35 : 0.78;
        this.spikeBeepAccum += dt;
        if (this.spikeBeepAccum >= rate) {
          this.spikeBeepAccum = 0;
          this.audio.playSpikeBeep(this.spikeTimer < 8);
        }
        this.spikeObj.coreMat.emissiveIntensity = 1.4 + Math.sin(this.elapsed * (this.spikeTimer < 8 ? 22 : 10)) * 0.8;

        if (this.spikeTimer <= 0) {
          this.spikeState = 'detonated';
          this.finishRound(this.side === 'attack', 'SPIKE ระเบิดแล้ว!', 'ฝั่งบุกทำลายไซต์สำเร็จ');
        }
      } else {
        this.roundTimer -= dt;
        if (this.roundTimer <= 0) {
          this.finishRound(this.side === 'defend', 'หมดเวลา!', 'ฝั่งรับป้องกันไซต์สำเร็จ');
        }
      }
    } else if (this.phase === 'ROUND_END') {
      this.roundEndTimer -= dt;
      if (this.roundEndTimer <= 0) {
        if (this.allyScore >= ROUNDS_TO_WIN || this.enemyScore >= ROUNDS_TO_WIN) {
          this.phase = 'MATCH_END';
          if (document.pointerLockElement === this.renderer.domElement) {
            document.exitPointerLock();
          }
          const won = this.allyScore > this.enemyScore;
          this.onMatchEnd(won, { ...this.stats }, this.acesThisMatch);
        } else {
          this.round++;
          this.setupRound();
        }
      }
    }

    // Update Player Movement & Gunplay
    if (this.playerAlive) {
      this.updatePlayerMovement(dt);
      this.updateWeapon(dt);
      this.updateSpikeInteraction(dt);
    } else {
      // Spectate ally or high overview
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, 11.5, 3, dt);
      if (this.viewModel) this.viewModel.group.visible = false;
    }

    // Update AI Bots
    this.updateBots(dt);

    // Update Abilities & FX
    this.updateAbilitiesFX(dt);
    this.updateCombatFX(dt);

    // Check elimination victory conditions during LIVE
    if (this.phase === 'LIVE') {
      const enemiesAlive = this.bots.filter((b) => b.team === 'enemy' && b.alive).length;
      const alliesAlive =
        (this.playerAlive ? 1 : 0) + this.bots.filter((b) => b.team === 'ally' && b.alive).length;

      if (enemiesAlive === 0 && (this.side === 'attack' || this.spikeState !== 'planted')) {
        this.finishRound(true, 'กำจัดศัตรูหมดทีม!', 'ฝ่ายเราคว้าชัยรอบนี้');
      } else if (alliesAlive === 0 && (this.side === 'defend' || this.spikeState !== 'planted')) {
        this.finishRound(false, 'ทีมเราถูกกำจัดหมด', 'ฝ่ายศัตรูคว้ารอบนี้ไป');
      }
    }
  }

  private updatePlayerMovement(dt: number): void {
    const moveZ = this.buyOpen ? 0 : (this.keys['KeyS'] ? 1 : 0) - (this.keys['KeyW'] ? 1 : 0);
    const moveX = this.buyOpen ? 0 : (this.keys['KeyD'] ? 1 : 0) - (this.keys['KeyA'] ? 1 : 0);

    const speedBoost = this.overdriveTimer > 0 ? 1.24 : 1;
    const baseSpeed = (this.crouching ? 4.2 : this.walking ? 5.1 : 8.2) * speedBoost;

    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.pvx = this.dashDir.x * 23;
      this.pvz = this.dashDir.z * 23;
    } else {
      _v1.set(moveX, 0, moveZ);
      if (_v1.lengthSq() > 0.01) {
        _v1.normalize().applyAxisAngle(_up, this.yaw);
        this.pvx = THREE.MathUtils.damp(this.pvx, _v1.x * baseSpeed, 16, dt);
        this.pvz = THREE.MathUtils.damp(this.pvz, _v1.z * baseSpeed, 16, dt);
      } else {
        this.pvx = THREE.MathUtils.damp(this.pvx, 0, 14, dt);
        this.pvz = THREE.MathUtils.damp(this.pvz, 0, 14, dt);
      }
    }

    // Jump & gravity
    if (this.keys['Space'] && this.onGround && !this.buyOpen) {
      this.pvy = 7.4;
      this.onGround = false;
    }
    this.pvy -= 21 * dt;

    // Move & resolve horizontal AABB collisions
    const nextX = this.px + this.pvx * dt;
    if (!this.collidesHorizontal(nextX, this.pz, 0.48, this.py)) {
      this.px = nextX;
    } else {
      this.pvx = 0;
    }
    const nextZ = this.pz + this.pvz * dt;
    if (!this.collidesHorizontal(this.px, nextZ, 0.48, this.py)) {
      this.pz = nextZ;
    } else {
      this.pvz = 0;
    }

    // Vertical floor / crate top collision
    const floorY = this.getFloorHeightAt(this.px, this.pz, 0.42, this.py);
    this.py += this.pvy * dt;
    if (this.py <= floorY) {
      this.py = floorY;
      this.pvy = 0;
      this.onGround = true;
    } else {
      this.onGround = false;
    }

    // Keep players behind center line slightly during Buy Phase
    if (this.phase === 'BUY') {
      if (this.side === 'attack') this.pz = Math.max(this.pz, 20.5);
      else this.pz = Math.min(this.pz, -20.5);
    }

    // Footstep sound & camera bob
    const hSpeed = Math.hypot(this.pvx, this.pvz);
    if (this.onGround && hSpeed > 1.2) {
      this.viewBob += dt * hSpeed * 1.45;
      if (!this.walking && !this.crouching) {
        this.stepAccum += dt * hSpeed;
        if (this.stepAccum > 3.1) {
          this.stepAccum = 0;
          this.audio.playFootstep();
        }
      }
    }

    const eyeH = this.crouching ? 1.15 : 1.66;
    const bobY = this.onGround ? Math.sin(this.viewBob) * 0.032 * Math.min(1, hSpeed / 7) : 0;
    this.camera.position.set(this.px, this.py + eyeH + bobY, this.pz);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = THREE.MathUtils.clamp(this.pitch + this.recoilPitch, -1.42, 1.42);
    this.camera.rotation.z = 0;

    // Smooth FOV zoom for ADS / Dash / Overdrive
    const spec = WEAPONS[this.weapon];
    const targetFov = this.ads
      ? spec.adsFov
      : this.dashTimer > 0
        ? 86
        : this.overdriveTimer > 0
          ? 79
          : 74;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 14, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private updateWeapon(dt: number): void {
    const spec = WEAPONS[this.weapon];
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.ammoMap[this.weapon] = spec.magSize;
      }
    }

    const wantFire = spec.auto ? this.firingHeld : this.singleShotQueued;
    this.singleShotQueued = false;

    if (
      wantFire &&
      !this.buyOpen &&
      !this.reloading &&
      this.fireCooldown <= 0 &&
      (this.phase === 'LIVE' || this.phase === 'BUY')
    ) {
      if (this.ammoMap[this.weapon] <= 0) {
        this.startReload();
      } else {
        this.firePlayerWeapon();
      }
    }

    // Update viewmodel position/sway/reload tilt
    if (this.viewModel) {
      const hideForScope = this.ads && this.weapon === 'operator';
      this.viewModel.group.visible = !hideForScope && this.phase !== 'TITLE';
      this.viewModel.flashMesh.visible = this.viewFlashTimer > 0;
      const swayX = this.ads ? 0 : 0.28 + Math.cos(this.viewBob * 0.5) * 0.008;
      const swayY = (this.ads ? -0.17 : -0.25) + Math.abs(Math.sin(this.viewBob * 0.5)) * 0.009;
      const reloadDip = this.reloading ? -0.22 : 0;
      this.viewModel.group.position.set(swayX, swayY + reloadDip, (this.ads ? -0.28 : -0.34) + this.viewKickZ);
      this.viewModel.group.rotation.x = this.reloading ? -0.6 : this.viewKickZ * 1.4;
    }
  }

  private firePlayerWeapon(): void {
    const spec = WEAPONS[this.weapon];
    this.ammoMap[this.weapon]--;
    const rateBoost = this.overdriveTimer > 0 ? 1.32 : 1;
    this.fireCooldown = 1 / (spec.fireRate * rateBoost);
    this.viewFlashTimer = 0.045;
    this.viewKickZ = this.weapon === 'operator' ? 0.14 : 0.065;
    this.stats.shotsFired++;

    this.audio.playShot(this.weapon, false);

    // Compute dynamic spread based on movement, crouch, ADS, and bloom
    const moveSpeed = Math.hypot(this.pvx, this.pvz);
    const moveErr = moveSpeed > 1.8 && !this.walking ? spec.moveSpread : 0;
    const crouchMul = this.crouching ? 0.65 : 1;
    const adsMul = this.ads ? 0.45 : 1;
    const totalSpread = Math.min(spec.maxSpread, (spec.baseSpread + moveErr + this.spreadBloom) * crouchMul * adsMul);

    const sx = (Math.random() - 0.5) * totalSpread * 2;
    const sy = (Math.random() - 0.5) * totalSpread * 2;

    this.raycaster.setFromCamera(new THREE.Vector2(sx, sy), this.camera);
    this.raycaster.far = spec.range;

    // Gather shootable targets: world meshes + enemy bot hitboxes
    const targets: THREE.Object3D[] = [...this.map.shootMeshes];
    for (const b of this.bots) {
      if (b.team === 'enemy' && b.alive) {
        targets.push(b.rig.headHitbox, b.rig.bodyHitbox);
      }
    }

    const hits = this.raycaster.intersectObjects(targets, false);
    const muzzlePos = new THREE.Vector3();
    if (this.viewModel && this.viewModel.group.visible) {
      this.viewModel.muzzlePoint.getWorldPosition(muzzlePos);
    } else {
      muzzlePos.copy(this.camera.position).add(new THREE.Vector3(0, -0.1, 0));
    }

    let endPoint = this.camera.position.clone().addScaledVector(this.raycaster.ray.direction, spec.range);

    if (hits.length > 0) {
      const hit = hits[0];
      endPoint = hit.point.clone();

      const botId = hit.object.userData.botId as string | undefined;
      const hitPart = hit.object.userData.hitPart as 'head' | 'body' | undefined;
      if (botId && hitPart && this.phase === 'LIVE') {
        const bot = this.bots.find((b) => b.id === botId);
        if (bot && bot.alive) {
          const isHead = hitPart === 'head';
          const dmg = isHead ? spec.headDmg : spec.bodyDmg;
          this.damageBot(bot, dmg, isHead, this.weapon, 'YOU', 'ally');
          this.stats.shotsHit++;
          this.hitmarker = isHead ? 'head' : 'body';
          this.hitmarkerTimer = 0.2;
          this.audio.playHit(isHead);
          this.spawnImpact(hit.point, isHead ? 0xff4655 : 0xfbbf24);
        }
      } else {
        this.spawnImpact(hit.point, 0xf3e5c7);
      }
    }

    this.spawnTracer(muzzlePos, endPoint, this.overdriveTimer > 0 ? 0xfbbf24 : 0xfff3c4);

    // Apply recoil climb & bloom
    this.spreadBloom = Math.min(spec.maxSpread, this.spreadBloom + spec.recoilPerShot);
    this.recoilPitch = Math.min(0.11, this.recoilPitch + spec.recoilPerShot * 0.85);
    if (this.ammoMap[this.weapon] <= 0) this.startReload();
  }

  private damageBot(
    bot: BotActor,
    dmg: number,
    headshot: boolean,
    weapon: WeaponId,
    killerName: string,
    killerTeam: 'ally' | 'enemy'
  ): void {
    bot.hp -= dmg;
    bot.hitFlashTimer = 0.14;
    bot.spottedTimer = 3.0;

    if (bot.hp <= 0 && bot.alive) {
      bot.alive = false;
      bot.rig.group.visible = false;
      this.killfeed.unshift({
        id: this.killfeedId++,
        killer: killerName,
        killerTeam,
        victim: bot.name,
        victimTeam: bot.team,
        weapon,
        headshot,
        time: this.elapsed,
      });
      if (this.killfeed.length > 5) this.killfeed.pop();

      if (killerName === 'YOU') {
        this.stats.kills++;
        if (headshot) this.stats.headshots++;
        this.killStreak++;
        this.stats.bestStreak = Math.max(this.stats.bestStreak, this.killStreak);
        this.credits += 300;
        this.ultPoints = Math.min(this.ultMax, this.ultPoints + 1);

        const totalEnemies = this.bots.filter((b) => b.team === 'enemy').length;
        const label =
          this.killStreak >= totalEnemies
            ? 'ACE!'
            : this.killStreak === 1
              ? headshot
                ? 'HEADSHOT!'
                : 'ELIMINATED'
              : `${this.killStreak}K!`;
        if (this.killStreak >= totalEnemies) this.acesThisMatch++;
        this.killBannerId++;
        this.killBannerText = label;
        this.audio.playKillChime(this.killStreak);
      }
    }
  }

  private updateSpikeInteraction(dt: number): void {
    if (this.phase !== 'LIVE') {
      this.plantProgress = 0;
      return;
    }

    const nearSite = this.getSiteAt(this.px, this.pz);
    const canPlant = this.side === 'attack' && this.spikeState === 'carried' && nearSite !== null;
    const distSpike = Math.hypot(this.px - this.spikePos.x, this.pz - this.spikePos.z);
    const canDefuse = this.side === 'defend' && this.spikeState === 'planted' && distSpike < 3.4;

    if (this.holdingInteract && canPlant && nearSite) {
      this.plantProgress += dt / PLANT_TIME_SEC;
      if (this.plantProgress >= 1) {
        this.plantSpike(nearSite, this.px, this.pz);
        this.stats.plants++;
        this.credits += 300;
        this.ultPoints = Math.min(this.ultMax, this.ultPoints + 1);
      }
    } else if (this.holdingInteract && canDefuse) {
      this.plantProgress += dt / DEFUSE_TIME_SEC;
      if (this.plantProgress >= 1) {
        this.spikeState = 'defused';
        this.stats.defuses++;
        this.credits += 300;
        this.plantProgress = 0;
        this.finishRound(true, 'กู้ SPIKE สำเร็จ!', 'ฝ่ายรับคว้าชัยรอบนี้');
      }
    } else {
      this.plantProgress = 0;
    }
  }

  private plantSpike(site: 'A' | 'B', x: number, z: number): void {
    this.spikeState = 'planted';
    this.spikeSite = site;
    this.spikePos.set(x, 0, z);
    this.spikeObj.group.position.set(x, 0, z);
    this.spikeObj.group.visible = true;
    this.spikeTimer = SPIKE_FUSE_SEC;
    this.spikeBeepAccum = 0;
    this.plantProgress = 0;
    this.audio.playSpikeBeep(true);
    this.roundBannerTitle = `วาง SPIKE ที่ไซต์ ${site}`;
    this.roundBannerSub = 'ป้องกันไว้จนกว่าระเบิด!';
    this.roundBannerTone = 'neutral';
  }

  private updateBots(dt: number): void {
    const diffMul = this.difficulty === 'radiant' ? 1.45 : this.difficulty === 'normal' ? 1.0 : 0.65;

    for (const bot of this.bots) {
      if (!bot.alive) continue;

      bot.blindTimer = Math.max(0, bot.blindTimer - dt);
      bot.hitFlashTimer = Math.max(0, bot.hitFlashTimer - dt);
      bot.fireCooldown = Math.max(0, bot.fireCooldown - dt);
      bot.spottedTimer = Math.max(0, bot.spottedTimer - dt);
      bot.muzzleFlashTimer = Math.max(0, bot.muzzleFlashTimer - dt);
      bot.rig.muzzleFlash.visible = bot.muzzleFlashTimer > 0;

      // Hit flash feedback on visor/armor
      if (bot.hitFlashTimer > 0) {
        bot.rig.armorMat.emissive.setHex(0xffffff);
        bot.rig.armorMat.emissiveIntensity = 0.6;
      } else if (bot.blindTimer > 0) {
        bot.rig.armorMat.emissive.setHex(0xfef08a);
        bot.rig.armorMat.emissiveIntensity = 0.45;
      } else {
        bot.rig.armorMat.emissive.setHex(0x000000);
        bot.rig.armorMat.emissiveIntensity = 0;
      }

      if (this.phase !== 'LIVE') continue;

      // Target selection: nearest visible opposing actor
      let targetPos: THREE.Vector3 | null = null;
      let targetDist = Infinity;
      let targetBot: BotActor | null = null;
      let targetIsPlayer = false;

      if (bot.blindTimer <= 0) {
        if (bot.team === 'enemy' && this.playerAlive) {
          const d = Math.hypot(this.px - bot.x, this.pz - bot.z);
          if (d < 42 && this.hasLineOfSight(bot.x, bot.z, this.px, this.pz)) {
            targetPos = _v1.set(this.px, 1.3, this.pz);
            targetDist = d;
            targetIsPlayer = true;
          }
        }
        for (const other of this.bots) {
          if (!other.alive || other.team === bot.team) continue;
          const d = Math.hypot(other.x - bot.x, other.z - bot.z);
          if (d < targetDist && d < 38 && this.hasLineOfSight(bot.x, bot.z, other.x, other.z)) {
            targetPos = _v2.set(other.x, 1.3, other.z);
            targetDist = d;
            targetBot = other;
            targetIsPlayer = false;
          }
        }
      }

      if (targetPos) {
        // Engage target with tactical strafe & fire!
        const dx = targetPos.x - bot.x;
        const dz = targetPos.z - bot.z;
        bot.yaw = Math.atan2(dx, dz);
        bot.spottedTimer = 1.6;

        bot.strafeTimer -= dt;
        if (bot.strafeTimer <= 0) {
          bot.strafeTimer = 0.7 + Math.random() * 0.9;
          bot.strafeDir *= -1;
        }
        const sx = Math.cos(bot.yaw) * bot.strafeDir * 3.1 * dt;
        const sz = -Math.sin(bot.yaw) * bot.strafeDir * 3.1 * dt;
        if (!this.collidesHorizontal(bot.x + sx, bot.z + sz, 0.5, 0)) {
          bot.x += sx;
          bot.z += sz;
          bot.walkCycle += dt * 7;
        }

        if (bot.fireCooldown <= 0) {
          const spec = WEAPONS[bot.weapon];
          bot.fireCooldown = Math.max(0.28, (1 / spec.fireRate) * (2.6 / diffMul));
          bot.muzzleFlashTimer = 0.06;
          this.audio.playShot(bot.weapon, true);

          const start = _v3.set(bot.x, 1.32, bot.z);
          this.spawnTracer(start, targetPos, bot.team === 'enemy' ? 0xff4655 : 0x18e0c1);

          const hitChance = Math.max(0.14, Math.min(0.62, (0.42 - targetDist * 0.008) * diffMul));
          if (Math.random() < hitChance) {
            const isHead = Math.random() < 0.15 * diffMul;
            const dmg = Math.round((isHead ? spec.headDmg : spec.bodyDmg) * (bot.team === 'enemy' ? 0.45 * diffMul : 0.7));
            if (targetIsPlayer) {
              this.damagePlayer(dmg);
            } else if (targetBot) {
              this.damageBot(targetBot, dmg, isHead, bot.weapon, bot.name, bot.team);
            }
          }
        }
      } else {
        // Patrol / Push waypoint toward Site A, B, or planted Spike!
        let goal: THREE.Vector3;
        if (this.spikeState === 'planted') {
          goal = this.spikePos;
        } else {
          const laneWps = this.map.waypoints[bot.lane];
          goal = laneWps[THREE.MathUtils.clamp(bot.wpIndex, 0, laneWps.length - 1)];
          if (Math.hypot(goal.x - bot.x, goal.z - bot.z) < 2.5) {
            if (bot.side === 'attack') bot.wpIndex = Math.min(laneWps.length - 1, bot.wpIndex + 1);
            else bot.wpIndex = Math.max(0, bot.wpIndex - 1);
          }
        }

        // If enemy attacker bot reaches site with unplanted Spike -> plant it!
        if (
          bot.team === 'enemy' &&
          bot.side === 'attack' &&
          this.spikeState === 'carried' &&
          this.getSiteAt(bot.x, bot.z)
        ) {
          bot.plantTimer += dt;
          if (bot.plantTimer >= PLANT_TIME_SEC + 0.6) {
            const s = this.getSiteAt(bot.x, bot.z)!;
            this.plantSpike(s, bot.x, bot.z);
          }
        } else {
          const dx = goal.x - bot.x;
          const dz = goal.z - bot.z;
          const d = Math.hypot(dx, dz) || 1;
          if (d > 1.8) {
            const spd = 4.9 * dt;
            const nx = bot.x + (dx / d) * spd;
            const nz = bot.z + (dz / d) * spd;
            if (!this.collidesHorizontal(nx, bot.z, 0.5, 0)) bot.x = nx;
            if (!this.collidesHorizontal(bot.x, nz, 0.5, 0)) bot.z = nz;
            bot.yaw = Math.atan2(dx, dz);
            bot.walkCycle += dt * 8;
          }
        }
      }

      // Sync visual 3D rig
      bot.rig.group.position.set(bot.x, bot.y, bot.z);
      bot.rig.group.rotation.y = bot.yaw;
      const swing = Math.sin(bot.walkCycle) * 0.45;
      bot.rig.legLeft.rotation.x = swing;
      bot.rig.legRight.rotation.x = -swing;
    }
  }

  private damagePlayer(dmg: number): void {
    if (!this.playerAlive || this.phase !== 'LIVE') return;
    let rem = dmg;
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, Math.ceil(rem * 0.66)) as ShieldTier;
      this.shield = Math.max(0, this.shield - absorbed) as ShieldTier;
      rem -= absorbed;
    }
    this.hp = Math.max(0, this.hp - rem);
    this.damageFlash = 0.72;
    if (this.hp <= 0) {
      this.playerAlive = false;
      this.stats.deaths++;
      this.primaryWeapon = null;
      this.maxShield = 0;
      this.shield = 0;
      this.killfeed.unshift({
        id: this.killfeedId++,
        killer: 'ENEMY',
        killerTeam: 'enemy',
        victim: 'YOU',
        victimTeam: 'ally',
        weapon: 'vandal',
        headshot: dmg > 55,
        time: this.elapsed,
      });
      if (this.killfeed.length > 5) this.killfeed.pop();
    }
  }

  private hasLineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
    _rayOrigin.set(ax, 1.45, az);
    _rayDir.set(bx - ax, 0, bz - az);
    const len = _rayDir.length();
    if (len < 0.1) return true;
    _rayDir.divideScalar(len);

    // Block vision through active Smoke domes!
    for (const sm of this.smokes) {
      const proj = THREE.MathUtils.clamp((sm.pos.x - ax) * _rayDir.x + (sm.pos.z - az) * _rayDir.z, 0, len);
      const cx = ax + _rayDir.x * proj;
      const cz = az + _rayDir.z * proj;
      if (Math.hypot(cx - sm.pos.x, cz - sm.pos.z) < sm.radius * 0.88) {
        return false;
      }
    }

    this.raycaster.set(_rayOrigin, _rayDir);
    this.raycaster.far = len;
    const hits = this.raycaster.intersectObjects(this.map.shootMeshes, false);
    return hits.length === 0;
  }

  private updateAbilitiesFX(dt: number): void {
    // Smokes fade
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const sm = this.smokes[i];
      sm.life -= dt;
      if (sm.life < 1.2) {
        (sm.mesh.material as THREE.MeshStandardMaterial).opacity = Math.max(0, (sm.life / 1.2) * 0.9);
      }
      if (sm.life <= 0) {
        this.scene.remove(sm.mesh);
        sm.mesh.geometry.dispose();
        (sm.mesh.material as THREE.Material).dispose();
        this.smokes.splice(i, 1);
      }
    }

    // Flash orbs pop!
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const fl = this.flashes[i];
      fl.fuse -= dt;
      fl.vel.y -= 14 * dt;
      fl.pos.addScaledVector(fl.vel, dt);
      fl.pos.y = Math.max(0.3, fl.pos.y);
      fl.mesh.position.copy(fl.pos);
      if (fl.fuse <= 0) {
        this.audio.playFlash();
        // Blind enemies within 16m!
        for (const bot of this.bots) {
          if (bot.alive && bot.team === 'enemy' && Math.hypot(bot.x - fl.pos.x, bot.z - fl.pos.z) < 16) {
            bot.blindTimer = 2.6;
          }
        }
        // Slight self-flash if player stares right next to it
        if (Math.hypot(this.px - fl.pos.x, this.pz - fl.pos.z) < 6) {
          this.blindAlpha = 0.55;
        }
        this.scene.remove(fl.mesh);
        fl.mesh.geometry.dispose();
        (fl.mesh.material as THREE.Material).dispose();
        this.flashes.splice(i, 1);
      }
    }
  }

  private updateCombatFX(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      (tr.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, tr.life * 8);
      if (tr.life <= 0) {
        this.scene.remove(tr.line);
        tr.line.geometry.dispose();
        (tr.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const im = this.impacts[i];
      im.life -= dt;
      im.mesh.position.y += im.vy * dt;
      im.vy -= 9 * dt;
      im.mesh.scale.setScalar(Math.max(0.1, im.life * 2.5));
      if (im.life <= 0) {
        this.scene.remove(im.mesh);
        im.mesh.geometry.dispose();
        (im.mesh.material as THREE.Material).dispose();
        this.impacts.splice(i, 1);
      }
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number): void {
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.85 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: 0.1 });
  }

  private spawnImpact(point: THREE.Vector3, colorHex: number): void {
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshBasicMaterial({ color: colorHex })
    );
    mesh.position.copy(point);
    this.scene.add(mesh);
    this.impacts.push({ mesh, life: 0.28, vy: 2.2 + Math.random() * 2 });
  }

  private finishRound(won: boolean, title: string, sub: string): void {
    if (this.phase === 'ROUND_END' || this.phase === 'MATCH_END') return;
    this.phase = 'ROUND_END';
    this.roundEndTimer = 3.2;
    if (won) {
      this.allyScore++;
      this.credits += 3000;
      this.roundBannerTone = 'win';
    } else {
      this.enemyScore++;
      this.credits += 1900;
      this.roundBannerTone = 'loss';
    }
    this.roundBannerTitle = title;
    this.roundBannerSub = sub;
    this.audio.playRoundEnd(won);
    this.emitHud();
  }

  private getSiteAt(x: number, z: number): 'A' | 'B' | null {
    for (const s of this.map.sites) {
      if (Math.abs(x - s.x) <= s.halfW && Math.abs(z - s.z) <= s.halfD) return s.id;
    }
    return null;
  }

  private collidesHorizontal(x: number, z: number, radius: number, playerY: number): boolean {
    const stepAllowance = 0.45;
    for (const c of this.map.colliders) {
      if (playerY + stepAllowance >= c.maxY || playerY + 1.65 <= c.minY) continue;
      if (this.overlapsXZ(x, z, radius, c)) return true;
    }
    return false;
  }

  private getFloorHeightAt(x: number, z: number, radius: number, currentY: number): number {
    let bestY = 0;
    for (const c of this.map.colliders) {
      if (this.overlapsXZ(x, z, radius, c) && c.maxY <= currentY + 0.55) {
        bestY = Math.max(bestY, c.maxY);
      }
    }
    return bestY;
  }

  private overlapsXZ(x: number, z: number, r: number, c: ColliderBox): boolean {
    return x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ;
  }

  private clearBots(): void {
    for (const b of this.bots) {
      this.scene.remove(b.rig.group);
    }
    this.bots = [];
  }

  private clearFX(): void {
    this.tracers.forEach((t) => this.scene.remove(t.line));
    this.tracers = [];
    this.impacts.forEach((im) => this.scene.remove(im.mesh));
    this.impacts = [];
    this.smokes.forEach((sm) => this.scene.remove(sm.mesh));
    this.smokes = [];
    this.flashes.forEach((fl) => this.scene.remove(fl.mesh));
    this.flashes = [];
  }

  private emitHud(): void {
    const spec = WEAPONS[this.weapon];
    const moveSpeed = Math.hypot(this.pvx, this.pvz);
    const minimap: MinimapActor[] = [];
    if (this.playerAlive) {
      minimap.push({ x: this.px, z: this.pz, yaw: this.yaw, kind: 'player' });
    }
    for (const b of this.bots) {
      if (!b.alive) continue;
      if (b.team === 'ally') {
        minimap.push({ x: b.x, z: b.z, yaw: b.yaw, kind: 'ally' });
      } else if (b.spottedTimer > 0) {
        minimap.push({ x: b.x, z: b.z, yaw: b.yaw, kind: 'enemy' });
      }
    }
    if (this.spikeState === 'planted') {
      minimap.push({ x: this.spikePos.x, z: this.spikePos.z, yaw: 0, kind: 'spike' });
    }
    for (const sm of this.smokes) {
      minimap.push({ x: sm.pos.x, z: sm.pos.z, yaw: 0, kind: 'smoke' });
    }

    const nearSite = this.getSiteAt(this.px, this.pz);
    const distSpike = Math.hypot(this.px - this.spikePos.x, this.pz - this.spikePos.z);
    let plantPrompt: 'none' | 'plant' | 'defuse' = 'none';
    if (this.phase === 'LIVE' && this.playerAlive) {
      if (this.side === 'attack' && this.spikeState === 'carried' && nearSite) plantPrompt = 'plant';
      else if (this.side === 'defend' && this.spikeState === 'planted' && distSpike < 3.4) plantPrompt = 'defuse';
    }

    const alliesAlive = (this.playerAlive ? 1 : 0) + this.bots.filter((b) => b.team === 'ally' && b.alive).length;
    const enemiesAlive = this.bots.filter((b) => b.team === 'enemy' && b.alive).length;

    this.onHudUpdate({
      phase: this.phase,
      round: this.round,
      maxWins: ROUNDS_TO_WIN,
      allyScore: this.allyScore,
      enemyScore: this.enemyScore,
      roundTimer: this.spikeState === 'planted' ? this.spikeTimer : this.roundTimer,
      side: this.side,
      difficulty: this.difficulty,
      pointerLocked: this.pointerLocked,
      buyOpen: this.buyOpen,
      hp: Math.round(this.hp),
      shield: this.shield,
      maxShield: this.maxShield,
      credits: this.credits,
      weapon: this.weapon,
      primaryWeapon: this.primaryWeapon,
      ammo: this.ammoMap[this.weapon],
      magSize: spec.magSize,
      reloading: this.reloading,
      reloadProgress: this.reloading ? 1 - this.reloadTimer / spec.reloadTime : 0,
      ads: this.ads,
      isScoped: this.ads && this.weapon === 'operator',
      crosshairSpread: Math.min(24, 4 + this.spreadBloom * 320 + (moveSpeed > 2 ? 7 : 0)),
      flashCharges: this.flashCharges,
      smokeCharges: this.smokeCharges,
      dashReady: this.dashCooldown <= 0,
      dashCooldown: Math.ceil(this.dashCooldown),
      ultPoints: this.ultPoints,
      ultMax: this.ultMax,
      overdriveActive: this.overdriveTimer > 0,
      overdriveTimer: Math.ceil(this.overdriveTimer),
      blindAlpha: this.blindAlpha,
      damageFlash: this.damageFlash,
      healFlash: this.healFlash,
      hitmarker: this.hitmarker,
      killStreak: this.killStreak,
      killBannerId: this.killBannerId,
      killBannerText: this.killBannerText,
      spikeState: this.spikeState,
      spikeSite: this.spikeSite,
      spikeTimer: this.spikeTimer,
      plantPrompt,
      plantProgress: this.plantProgress,
      nearSite,
      roundBannerTitle: this.roundBannerTitle,
      roundBannerSub: this.roundBannerSub,
      roundBannerTone: this.roundBannerTone,
      alliesAlive,
      enemiesAlive,
      allyTotal: 3,
      enemyTotal: 3,
      killfeed: [...this.killfeed],
      minimap,
      stats: { ...this.stats },
      matchWon: this.allyScore > this.enemyScore,
    });
  }

  public dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.audio.destroy();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
