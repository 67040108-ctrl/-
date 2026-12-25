import { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Flame,
  Shield,
  Volume2,
  VolumeX,
  Wind,
  Zap,
  Cloud,
  Skull,
  ShoppingBag,
} from 'lucide-react';
import { ValoEngine } from './valo/engine';
import { ARENA_HALF_D, ARENA_HALF_W } from './valo/map';
import { loadCareer, loadSettings, saveCareer, saveSettings } from './valo/storage';
import {
  type CareerStats,
  type Difficulty,
  type HudState,
  type TeamSide,
  type WeaponId,
  WEAPONS,
} from './valo/types';

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ValoEngine | null>(null);

  const initSettings = useRef(loadSettings());
  const [side, setSide] = useState<TeamSide>(initSettings.current.side);
  const [difficulty, setDifficulty] = useState<Difficulty>(initSettings.current.difficulty);
  const [sensitivity, setSensitivity] = useState<number>(initSettings.current.sensitivity);
  const [volume, setVolume] = useState<number>(initSettings.current.volume);
  const [muted, setMuted] = useState(false);
  const [career, setCareer] = useState<CareerStats>(() => loadCareer());

  const [hud, setHud] = useState<HudState>({
    phase: 'TITLE',
    round: 1,
    maxWins: 5,
    allyScore: 0,
    enemyScore: 0,
    roundTimer: 7.5,
    side: 'attack',
    difficulty: 'normal',
    pointerLocked: false,
    buyOpen: false,
    hp: 100,
    shield: 0,
    maxShield: 0,
    credits: 800,
    weapon: 'classic',
    primaryWeapon: null,
    ammo: 12,
    magSize: 12,
    reloading: false,
    reloadProgress: 0,
    ads: false,
    isScoped: false,
    crosshairSpread: 6,
    flashCharges: 1,
    smokeCharges: 1,
    dashReady: true,
    dashCooldown: 0,
    ultPoints: 1,
    ultMax: 5,
    overdriveActive: false,
    overdriveTimer: 0,
    blindAlpha: 0,
    damageFlash: 0,
    healFlash: 0,
    hitmarker: 'none',
    killStreak: 0,
    killBannerId: 0,
    killBannerText: '',
    spikeState: 'carried',
    spikeSite: null,
    spikeTimer: 34,
    plantPrompt: 'none',
    plantProgress: 0,
    nearSite: null,
    roundBannerTitle: '',
    roundBannerSub: '',
    roundBannerTone: 'neutral',
    alliesAlive: 3,
    enemiesAlive: 3,
    allyTotal: 3,
    enemyTotal: 3,
    killfeed: [],
    minimap: [],
    stats: {
      kills: 0,
      deaths: 0,
      headshots: 0,
      shotsFired: 0,
      shotsHit: 0,
      plants: 0,
      defuses: 0,
      bestStreak: 0,
    },
    matchWon: false,
  });

  useEffect(() => {
    saveSettings({
      side,
      difficulty,
      sensitivity,
      volume,
      crosshairColor: initSettings.current.crosshairColor,
    });
    engineRef.current?.setSettings(sensitivity, volume, muted);
  }, [side, difficulty, sensitivity, volume, muted]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new ValoEngine(
      el,
      (snapshot) => setHud(snapshot),
      (won, stats, aces) => {
        setCareer((prev) => {
          const next: CareerStats = {
            matches: prev.matches + 1,
            wins: prev.wins + (won ? 1 : 0),
            kills: prev.kills + stats.kills,
            headshots: prev.headshots + stats.headshots,
            aces: prev.aces + aces,
          };
          saveCareer(next);
          return next;
        });
      }
    );
    engine.setSettings(initSettings.current.sensitivity, initSettings.current.volume, false);
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = () => {
    engineRef.current?.startMatch(side, difficulty);
  };

  const handleHome = () => {
    engineRef.current?.returnToTitle();
  };

  const activeSpec = WEAPONS[hud.weapon];
  const inMatch = hud.phase === 'BUY' || hud.phase === 'LIVE' || hud.phase === 'ROUND_END';
  const hsPct = hud.stats.kills > 0 ? Math.round((hud.stats.headshots / hud.stats.kills) * 100) : 0;
  const accPct = hud.stats.shotsFired > 0 ? Math.round((hud.stats.shotsHit / hud.stats.shotsFired) * 100) : 0;

  // Minimap coordinate mapping
  const mmSize = 136;
  const mapToMm = (x: number, z: number) => ({
    mx: ((x + ARENA_HALF_W) / (ARENA_HALF_W * 2)) * mmSize,
    my: ((z + ARENA_HALF_D) / (ARENA_HALF_D * 2)) * mmSize,
  });

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0f1923] text-[#ece8e1]">
      {/* Isolated WebGL Three.js Canvas Mount */}
      <div ref={mountRef} className="fixed inset-0 z-0" />

      {/* Screen feedback overlays (Damage / Heal / Flashbang) */}
      {hud.damageFlash > 0.02 && (
        <div
          className="pointer-events-none fixed inset-0 z-10"
          style={{
            boxShadow: `inset 0 0 110px 42px rgba(255, 46, 67, ${hud.damageFlash * 0.72})`,
          }}
        />
      )}
      {hud.healFlash > 0.02 && (
        <div
          className="pointer-events-none fixed inset-0 z-10"
          style={{
            boxShadow: `inset 0 0 100px 30px rgba(24, 224, 193, ${hud.healFlash * 0.5})`,
          }}
        />
      )}
      {hud.blindAlpha > 0.02 && (
        <div
          className="pointer-events-none fixed inset-0 z-40 bg-[#fef9c3]"
          style={{ opacity: Math.min(0.95, hud.blindAlpha) }}
        />
      )}

      {/* Operator Scope Overlay */}
      {inMatch && hud.isScoped && !hud.buyOpen && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
          <div
            className="h-full w-full"
            style={{
              background:
                'radial-gradient(circle at center, transparent 0%, transparent 28%, rgba(8,12,16,0.96) 30%, #05080c 100%)',
            }}
          />
          <div className="fixed inset-x-0 top-1/2 h-[1px] bg-[#18e0c1]/70" />
          <div className="fixed inset-y-0 left-1/2 w-[1px] bg-[#18e0c1]/70" />
          <div className="fixed h-2 w-2 rounded-full bg-[#ff4655]" />
        </div>
      )}

      {/* Dynamic Valorant Crosshair & Hitmarker */}
      {inMatch && !hud.buyOpen && !hud.isScoped && hud.hp > 0 && (
        <div className="pointer-events-none fixed left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2">
          <div className="relative h-1 w-1">
            {/* Center dot */}
            <div className="h-1 w-1 rounded-full bg-[#18e0c1] shadow-[0_0_2px_#000]" />
            {/* 4 dynamic expanding lines */}
            <div
              className="absolute left-1/2 -translate-x-1/2 w-[2px] h-[7px] bg-[#18e0c1] shadow-[0_0_2px_#000]"
              style={{ bottom: `${hud.crosshairSpread}px` }}
            />
            <div
              className="absolute left-1/2 -translate-x-1/2 w-[2px] h-[7px] bg-[#18e0c1] shadow-[0_0_2px_#000]"
              style={{ top: `${hud.crosshairSpread}px` }}
            />
            <div
              className="absolute top-1/2 -translate-y-1/2 h-[2px] w-[7px] bg-[#18e0c1] shadow-[0_0_2px_#000]"
              style={{ right: `${hud.crosshairSpread}px` }}
            />
            <div
              className="absolute top-1/2 -translate-y-1/2 h-[2px] w-[7px] bg-[#18e0c1] shadow-[0_0_2px_#000]"
              style={{ left: `${hud.crosshairSpread}px` }}
            />

            {/* Hitmarker ticks */}
            {hud.hitmarker !== 'none' && (
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rotate-45">
                {[0, 90, 180, 270].map((deg) => (
                  <div
                    key={deg}
                    className={`absolute left-1/2 top-1/2 w-[2.5px] ${
                      hud.hitmarker === 'head' ? 'h-3 bg-[#ff4655]' : 'h-2.5 bg-white'
                    }`}
                    style={{
                      transform: `translate(-50%, -50%) rotate(${deg}deg) translateY(-10px)`,
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ACTIVE MATCH HUD */}
      {inMatch && (
        <>
          {/* Top-Center Scoreboard */}
          <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-center pt-2.5 px-4">
            <div className="flex items-center gap-3 rounded-lg bg-[#0f1923]/92 border border-white/12 px-4 py-1.5 shadow-lg">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-[#18e0c1] whitespace-nowrap">
                  {hud.alliesAlive}/{hud.allyTotal}
                </span>
                <span className="font-mono-num text-2xl font-extrabold text-[#18e0c1] leading-none">
                  {hud.allyScore}
                </span>
              </div>

              <div className="flex flex-col items-center px-3 border-x border-white/10 min-w-[92px]">
                <span
                  className={`font-mono-num text-lg font-bold leading-none ${
                    hud.spikeState === 'planted'
                      ? 'text-[#ff4655]'
                      : hud.phase === 'BUY'
                        ? 'text-[#fbbf24]'
                        : 'text-[#ece8e1]'
                  }`}
                >
                  {hud.spikeState === 'planted'
                    ? `${Math.ceil(hud.roundTimer)}s`
                    : formatClock(hud.roundTimer)}
                </span>
                <span className="mt-0.5 text-[10px] font-semibold text-[#cbd5e1] whitespace-nowrap">
                  {hud.spikeState === 'planted'
                    ? `SPIKE @ ${hud.spikeSite}`
                    : hud.phase === 'BUY'
                      ? `ซื้อของ · รอบ ${hud.round}`
                      : `รอบ ${hud.round} · เป้า ${hud.maxWins}`}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="font-mono-num text-2xl font-extrabold text-[#ff4655] leading-none">
                  {hud.enemyScore}
                </span>
                <span className="text-[11px] font-semibold text-[#ff4655] whitespace-nowrap">
                  {hud.enemiesAlive}/{hud.enemyTotal}
                </span>
              </div>
            </div>
          </header>

          {/* Top-Left Live Tactical Minimap */}
          <div className="pointer-events-none fixed left-3 top-3 z-20 hidden sm:block">
            <div className="rounded-lg bg-[#0f1923]/90 border border-white/12 p-1.5 shadow-lg">
              <svg width={mmSize} height={mmSize} viewBox={`0 0 ${mmSize} ${mmSize}`} className="block bg-[#192632] rounded">
                {/* Site A & B painted zones */}
                <rect x={14} y={50} width={22} height={22} fill="rgba(255,200,55,0.22)" stroke="#fbbf24" strokeWidth="1" />
                <text x={25} y={64} textAnchor="middle" fill="#fde047" fontSize="10" fontWeight="700">A</text>
                <rect x={100} y={50} width={22} height={22} fill="rgba(255,200,55,0.22)" stroke="#fbbf24" strokeWidth="1" />
                <text x={111} y={64} textAnchor="middle" fill="#fde047" fontSize="10" fontWeight="700">B</text>
                {/* Main lane divider walls */}
                <rect x={46} y={14} width={3} height={96} fill="#334155" />
                <rect x={87} y={14} width={3} height={96} fill="#334155" />

                {/* Smokes */}
                {hud.minimap.filter((m) => m.kind === 'smoke').map((m, i) => {
                  const { mx, my } = mapToMm(m.x, m.z);
                  return <circle key={`sm_${i}`} cx={mx} cy={my} r={8} fill="rgba(148,163,184,0.62)" />;
                })}

                {/* Spike */}
                {hud.minimap.filter((m) => m.kind === 'spike').map((m, i) => {
                  const { mx, my } = mapToMm(m.x, m.z);
                  return <polygon key={`sp_${i}`} points={`${mx},${my - 5} ${mx + 5},${my + 4} ${mx - 5},${my + 4}`} fill="#ff4655" />;
                })}

                {/* Allies */}
                {hud.minimap.filter((m) => m.kind === 'ally').map((m, i) => {
                  const { mx, my } = mapToMm(m.x, m.z);
                  return <circle key={`al_${i}`} cx={mx} cy={my} r={3.5} fill="#18e0c1" />;
                })}

                {/* Spotted Enemies */}
                {hud.minimap.filter((m) => m.kind === 'enemy').map((m, i) => {
                  const { mx, my } = mapToMm(m.x, m.z);
                  return <circle key={`en_${i}`} cx={mx} cy={my} r={3.8} fill="#ff4655" stroke="#fff" strokeWidth="0.8" />;
                })}

                {/* Player Arrow */}
                {hud.minimap.filter((m) => m.kind === 'player').map((m, i) => {
                  const { mx, my } = mapToMm(m.x, m.z);
                  const deg = (-m.yaw * 180) / Math.PI;
                  return (
                    <g key={`pl_${i}`} transform={`translate(${mx},${my}) rotate(${deg})`}>
                      <polygon points="0,-6 4.5,4 0,2 -4.5,4" fill="#fef08a" stroke="#0f1923" strokeWidth="0.8" />
                    </g>
                  );
                })}
              </svg>
              <div className="mt-1 flex items-center justify-between text-[10px] text-[#94a3b8] px-0.5">
                <span>{hud.side === 'attack' ? 'ฝ่ายบุก' : 'ฝ่ายรับ'}</span>
                <span className="font-mono-num">¤ {hud.credits}</span>
              </div>
            </div>
          </div>

          {/* Top-Right Killfeed & Mute */}
          <div className="fixed right-3 top-3 z-20 flex flex-col items-end gap-1.5" data-ui="true">
            <div className="flex items-center gap-1.5">
              {hud.phase === 'BUY' && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.setBuyOpen(!hud.buyOpen)}
                  className="flex items-center gap-1.5 rounded bg-[#fbbf24] px-2.5 py-1.5 text-xs font-bold text-[#0f1923] hover:brightness-110 cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  ซื้อของ [B]
                </button>
              )}
              <button
                type="button"
                onClick={() => setMuted((v) => !v)}
                aria-label="เปิดปิดเสียง"
                className="flex h-8 w-8 items-center justify-center rounded bg-[#0f1923]/90 border border-white/12 text-[#ece8e1] hover:bg-[#1f2c3a] cursor-pointer"
              >
                {muted ? <VolumeX className="h-4 w-4 text-[#94a3b8]" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>

            {hud.killfeed.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-1.5 rounded bg-[#0f1923]/88 border border-white/10 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap"
              >
                <span className={item.killerTeam === 'ally' ? 'text-[#18e0c1]' : 'text-[#ff4655]'}>
                  {item.killer}
                </span>
                <span className="text-[#94a3b8] text-[10px] font-mono-num">
                  {item.weapon.toUpperCase()}
                </span>
                {item.headshot && <Crosshair className="h-3 w-3 text-[#ff4655]" />}
                <span className={item.victimTeam === 'ally' ? 'text-[#18e0c1]' : 'text-[#ff4655]'}>
                  {item.victim}
                </span>
              </div>
            ))}
          </div>

          {/* Buy Phase Start Now Hint */}
          {hud.phase === 'BUY' && !hud.buyOpen && (
            <div className="fixed left-1/2 top-20 z-20 -translate-x-1/2 flex items-center gap-3 rounded-lg bg-[#0f1923]/92 border border-[#fbbf24]/50 px-4 py-2 text-xs" data-ui="true">
              <span className="text-[#fde68a] font-semibold whitespace-nowrap">
                ช่วงซื้อของ · กด [B] เปิดร้านค้า
              </span>
              <button
                type="button"
                onClick={() => engineRef.current?.skipBuyPhase()}
                className="rounded bg-[#ff4655] px-3 py-1 font-bold text-white hover:brightness-110 cursor-pointer whitespace-nowrap"
              >
                ลุยเลย!
              </button>
            </div>
          )}

          {/* Plant / Defuse Prompt */}
          {hud.plantPrompt !== 'none' && !hud.buyOpen && (
            <div className="pointer-events-none fixed left-1/2 bottom-28 z-20 -translate-x-1/2 flex flex-col items-center gap-1.5">
              <div className="rounded bg-[#0f1923]/90 border border-[#fbbf24]/50 px-3 py-1 text-xs font-bold text-[#fde047] whitespace-nowrap">
                {hud.plantPrompt === 'plant'
                  ? `กด [F] ค้างเพื่อวาง SPIKE ที่ไซต์ ${hud.nearSite}`
                  : 'กด [F] ค้างเพื่อกู้ SPIKE'}
              </div>
              {hud.plantProgress > 0 && (
                <div className="h-2 w-48 rounded bg-black/70 overflow-hidden border border-white/20">
                  <div
                    className="h-full bg-[#ff4655]"
                    style={{ width: `${Math.min(100, hud.plantProgress * 100)}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Kill Banner Popup (1K .. ACE!) */}
          {hud.killBannerId > 0 && hud.killBannerText && (
            <div
              key={hud.killBannerId}
              className="pointer-events-none fixed left-1/2 bottom-24 z-30 animate-kill-banner flex flex-col items-center"
            >
              <div className="flex items-center gap-2 rounded bg-[#ff4655] px-4 py-1 text-sm font-display font-bold tracking-wider text-white shadow-lg">
                <Skull className="h-4 w-4" />
                {hud.killBannerText}
              </div>
            </div>
          )}

          {/* Round End Banner */}
          {hud.phase === 'ROUND_END' && (
            <div className="pointer-events-none fixed left-1/2 top-1/3 z-30 -translate-x-1/2 -translate-y-1/2 animate-round-in text-center">
              <div
                className={`rounded-lg px-8 py-4 border shadow-2xl ${
                  hud.roundBannerTone === 'win'
                    ? 'bg-[#0f1923]/95 border-[#18e0c1] text-[#18e0c1]'
                    : 'bg-[#0f1923]/95 border-[#ff4655] text-[#ff4655]'
                }`}
              >
                <div className="font-display text-3xl sm:text-4xl font-bold tracking-wide">
                  {hud.roundBannerTitle}
                </div>
                <div className="mt-1 text-sm text-[#ece8e1]">{hud.roundBannerSub}</div>
              </div>
            </div>
          )}

          {/* Bottom Tactical Status Bar (HP / Shield / Abilities / Ammo) */}
          <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between px-4 pb-3 gap-4">
            {/* HP & Shield */}
            <div className="flex items-center gap-3 rounded-lg bg-[#0f1923]/92 border border-white/12 px-4 py-2 shadow-lg">
              <div className="flex items-center gap-1.5 text-[#18e0c1]">
                <Shield className="h-4 w-4" />
                <span className="font-mono-num text-xl font-bold leading-none">{hud.shield}</span>
              </div>
              <div className="h-6 w-[1px] bg-white/15" />
              <div className="flex flex-col">
                <span className={`font-mono-num text-3xl font-extrabold leading-none ${hud.hp <= 30 ? 'text-[#ff4655]' : 'text-[#ece8e1]'}`}>
                  {hud.hp}
                </span>
              </div>
            </div>

            {/* Abilities Strip (Q Flash, E Smoke, C Dash, X Overdrive) */}
            <div className="flex items-center gap-2 rounded-lg bg-[#0f1923]/92 border border-white/12 px-3 py-1.5 shadow-lg">
              {[
                { key: 'Q', label: 'แฟลช', icon: Zap, ready: hud.flashCharges > 0, sub: `${hud.flashCharges}` },
                { key: 'E', label: 'ควัน', icon: Cloud, ready: hud.smokeCharges > 0, sub: `${hud.smokeCharges}` },
                { key: 'C', label: 'แดช', icon: Wind, ready: hud.dashReady, sub: hud.dashReady ? 'พร้อม' : `${hud.dashCooldown}s` },
                {
                  key: 'X',
                  label: hud.overdriveActive ? 'โอเวอร์!' : 'อัลติ',
                  icon: Flame,
                  ready: hud.ultPoints >= hud.ultMax || hud.overdriveActive,
                  sub: hud.overdriveActive ? `${hud.overdriveTimer}s` : `${hud.ultPoints}/${hud.ultMax}`,
                },
              ].map((ab) => {
                const Icon = ab.icon;
                return (
                  <div
                    key={ab.key}
                    className={`flex flex-col items-center justify-center rounded px-2.5 py-1 min-w-[54px] border ${
                      ab.ready
                        ? 'bg-[#1a2936] border-[#18e0c1]/55 text-[#ece8e1]'
                        : 'bg-black/30 border-white/8 text-[#64748b]'
                    }`}
                  >
                    <div className="flex items-center gap-1">
                      <span className="font-mono-num text-[10px] font-bold text-[#fbbf24]">{ab.key}</span>
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <span className="text-[10px] font-mono-num mt-0.5 leading-none">{ab.sub}</span>
                  </div>
                );
              })}
            </div>

            {/* Weapon & Ammo */}
            <div className="flex flex-col items-end rounded-lg bg-[#0f1923]/92 border border-white/12 px-4 py-2 shadow-lg min-w-[132px]">
              <div className="flex items-center gap-2 text-[11px] font-semibold text-[#94a3b8]">
                <span className="uppercase tracking-wider">{activeSpec.name}</span>
                {hud.reloading && <span className="text-[#fbbf24]">รีโหลด...</span>}
              </div>
              <div className="flex items-baseline gap-1 font-mono-num leading-none mt-0.5">
                <span className={`text-3xl font-extrabold ${hud.ammo <= 4 ? 'text-[#ff4655]' : 'text-[#ece8e1]'}`}>
                  {hud.ammo}
                </span>
                <span className="text-sm text-[#64748b]">/ {hud.magSize}</span>
              </div>
            </div>
          </footer>

          {/* Subtle Click-to-Lock Hint */}
          {!hud.pointerLocked && !hud.buyOpen && hud.phase === 'LIVE' && (
            <div className="pointer-events-none fixed left-1/2 top-16 z-20 -translate-x-1/2 rounded bg-[#0f1923]/88 border border-white/15 px-3 py-1 text-[11px] text-[#cbd5e1]">
              คลิกกลางจอเพื่อล็อกเมาส์ยิง (หรือลากเมาส์เพื่อหัน) · B ซื้อของ
            </div>
          )}
        </>
      )}

      {/* BUY MENU OVERLAY [B] */}
      {inMatch && hud.buyOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#080d14]/82 p-4" data-ui="true">
          <div className="w-full max-w-[700px] rounded-xl bg-[#111c26] border border-[#18e0c1]/35 p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#ece8e1] tracking-wide">
                  คลังอาวุธ · รอบ {hud.round}
                </h2>
                <p className="text-xs text-[#94a3b8]">กด B หรือ ESC เพื่อปิดและลุยต่อ</p>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-[#94a3b8]">เครดิตคงเหลือ</div>
                <div className="font-mono-num text-2xl font-extrabold text-[#18e0c1]">
                  ¤ {hud.credits}
                </div>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(['spectre', 'phantom', 'vandal', 'operator'] as WeaponId[]).map((wid) => {
                const sp = WEAPONS[wid];
                const owned = hud.primaryWeapon === wid;
                const canAfford = hud.credits >= sp.cost && !owned;
                return (
                  <button
                    key={wid}
                    type="button"
                    disabled={!canAfford}
                    onClick={() => engineRef.current?.buyItem(wid)}
                    className={`flex items-center justify-between rounded-lg p-3.5 text-left border transition cursor-pointer ${
                      owned
                        ? 'bg-[#18e0c1]/15 border-[#18e0c1] text-[#ece8e1]'
                        : canAfford
                          ? 'bg-[#192632] border-white/15 hover:border-[#ff4655] text-[#ece8e1]'
                          : 'bg-black/25 border-white/5 text-[#64748b] cursor-not-allowed'
                    }`}
                  >
                    <div>
                      <div className="font-display text-lg font-bold leading-none">{sp.name}</div>
                      <div className="mt-1 text-xs text-[#94a3b8]">{sp.thaiRole}</div>
                      <div className="mt-1 text-[10px] font-mono-num text-[#cbd5e1]">
                        ตัว {sp.bodyDmg} · หัว {sp.headDmg}
                      </div>
                    </div>
                    <span className="font-mono-num text-sm font-bold text-[#fbbf24]">
                      {owned ? 'ถืออยู่' : `¤ ${sp.cost}`}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                disabled={hud.credits < 400 || hud.maxShield >= 25}
                onClick={() => engineRef.current?.buyItem('shield25')}
                className="rounded-lg bg-[#192632] border border-white/15 p-2.5 text-left hover:border-[#18e0c1] disabled:opacity-40 cursor-pointer"
              >
                <div className="text-xs font-bold">เกราะเบา +25</div>
                <div className="text-[11px] font-mono-num text-[#fbbf24]">¤ 400</div>
              </button>
              <button
                type="button"
                disabled={hud.credits < (hud.maxShield === 25 ? 600 : 1000) || hud.maxShield >= 50}
                onClick={() => engineRef.current?.buyItem('shield50')}
                className="rounded-lg bg-[#192632] border border-white/15 p-2.5 text-left hover:border-[#18e0c1] disabled:opacity-40 cursor-pointer"
              >
                <div className="text-xs font-bold">เกราะหนัก +50</div>
                <div className="text-[11px] font-mono-num text-[#fbbf24]">
                  ¤ {hud.maxShield === 25 ? 600 : 1000}
                </div>
              </button>
              <button
                type="button"
                disabled={hud.credits < 250 || hud.flashCharges >= 2}
                onClick={() => engineRef.current?.buyItem('flash')}
                className="rounded-lg bg-[#192632] border border-white/15 p-2.5 text-left hover:border-[#18e0c1] disabled:opacity-40 cursor-pointer"
              >
                <div className="text-xs font-bold">แฟลช [Q] ({hud.flashCharges}/2)</div>
                <div className="text-[11px] font-mono-num text-[#fbbf24]">¤ 250</div>
              </button>
              <button
                type="button"
                disabled={hud.credits < 200 || hud.smokeCharges >= 2}
                onClick={() => engineRef.current?.buyItem('smoke')}
                className="rounded-lg bg-[#192632] border border-white/15 p-2.5 text-left hover:border-[#18e0c1] disabled:opacity-40 cursor-pointer"
              >
                <div className="text-xs font-bold">ควัน [E] ({hud.smokeCharges}/2)</div>
                <div className="text-[11px] font-mono-num text-[#fbbf24]">¤ 200</div>
              </button>
            </div>

            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => engineRef.current?.setBuyOpen(false)}
                className="rounded-lg bg-white/10 px-5 py-2.5 text-sm font-semibold hover:bg-white/20 cursor-pointer"
              >
                ปิดหน้าต่าง
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.skipBuyPhase()}
                className="rounded-lg bg-[#ff4655] px-6 py-2.5 text-sm font-bold text-white hover:brightness-110 cursor-pointer"
              >
                เริ่มรอบทันที
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TITLE SCREEN OVERLAY */}
      {hud.phase === 'TITLE' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#09121a]/62 p-4" data-ui="true">
          <div className="w-full max-w-[540px] rounded-xl bg-[#0f1923]/94 border border-[#ff4655]/45 p-7 sm:p-8 shadow-2xl">
            <p className="text-xs font-semibold text-[#18e0c1] tracking-widest uppercase">
              3D Tactical Hero Shooter · 3v3
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-wider text-[#ece8e1] mt-1">
              VALO<span className="text-[#ff4655]">STRIKE</span>
            </h1>
            <p className="mt-1.5 text-sm text-[#94a3b8]">
              วางและกู้ Spike ซื้อปืน ส่องหัวด้วย Vandal / Operator ใช้สกิลแฟลช ควัน แดช สู้บอท 3v3
            </p>

            {/* Side & Difficulty Selection */}
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="text-xs text-[#94a3b8] mb-1.5 font-medium">เลือกฝ่ายเริ่มต้น</div>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-black/40">
                  <button
                    type="button"
                    onClick={() => setSide('attack')}
                    className={`py-2 px-3 rounded text-xs font-bold whitespace-nowrap cursor-pointer transition ${
                      side === 'attack' ? 'bg-[#ff4655] text-white' : 'text-[#94a3b8] hover:text-white'
                    }`}
                  >
                    ฝ่ายบุก (วาง)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSide('defend')}
                    className={`py-2 px-3 rounded text-xs font-bold whitespace-nowrap cursor-pointer transition ${
                      side === 'defend' ? 'bg-[#18e0c1] text-[#0f1923]' : 'text-[#94a3b8] hover:text-white'
                    }`}
                  >
                    ฝ่ายรับ (กู้)
                  </button>
                </div>
              </div>

              <div>
                <div className="text-xs text-[#94a3b8] mb-1.5 font-medium">ความโหดของบอท</div>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-black/40">
                  {(
                    [
                      ['easy', 'ชิลล์'],
                      ['normal', 'แร้งค์'],
                      ['radiant', 'เรเดียนต์'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setDifficulty(val)}
                      className={`py-2 px-2 rounded text-xs font-bold whitespace-nowrap cursor-pointer transition ${
                        difficulty === val ? 'bg-[#ece8e1] text-[#0f1923]' : 'text-[#94a3b8] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Sensitivity slider */}
            <div className="mt-4 flex items-center gap-3 text-xs text-[#94a3b8]">
              <span className="whitespace-nowrap">ความไวเมาส์</span>
              <input
                type="range"
                min="0.4"
                max="2.2"
                step="0.1"
                value={sensitivity}
                onChange={(e) => setSensitivity(parseFloat(e.target.value))}
                className="flex-1 accent-[#ff4655]"
              />
              <span className="font-mono-num text-[#ece8e1] w-8 text-right">{sensitivity.toFixed(1)}</span>
            </div>

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={handleStart}
                className="flex-1 rounded-lg bg-[#ff4655] py-3.5 px-6 font-display text-lg font-bold tracking-wider text-white hover:brightness-110 active:scale-[0.99] transition cursor-pointer"
              >
                เริ่มแมตช์ (5 วิน)
              </button>
              <button
                type="button"
                onClick={() => setMuted((v) => !v)}
                aria-label="เปิดปิดเสียง"
                className="flex h-[52px] w-[52px] items-center justify-center rounded-lg bg-black/40 border border-white/12 text-[#ece8e1] hover:bg-black/60 cursor-pointer"
              >
                {muted ? <VolumeX className="h-5 w-5 text-[#94a3b8]" /> : <Volume2 className="h-5 w-5" />}
              </button>
            </div>

            <div className="mt-4 pt-4 border-t border-white/10 text-center text-[11px] text-[#94a3b8] space-x-2">
              <span>WASD เดิน</span>
              <span>·</span>
              <span>คลิกซ้าย ยิง</span>
              <span>·</span>
              <span>คลิกขวา เล็ง/ซูม</span>
              <span>·</span>
              <span>Q แฟลช</span>
              <span>·</span>
              <span>E ควัน</span>
              <span>·</span>
              <span>C แดช</span>
              <span>·</span>
              <span>X อัลติ</span>
              <span>·</span>
              <span>B ซื้อปืน</span>
              <span>·</span>
              <span>F วาง/กู้</span>
            </div>

            {career.matches > 0 && (
              <div className="mt-3 text-center text-[11px] font-mono-num text-[#18e0c1]">
                สถิติรวม: แข่ง {career.matches} · ชนะ {career.wins} · คิล {career.kills} · เฮดช็อต {career.headshots} · ACE {career.aces}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MATCH END SUMMARY */}
      {hud.phase === 'MATCH_END' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#09121a]/82 p-4" data-ui="true">
          <div className="w-full max-w-md rounded-xl bg-[#0f1923] border border-white/15 p-7 text-center shadow-2xl">
            <p className="text-xs uppercase tracking-widest text-[#94a3b8]">จบการแข่งขัน</p>
            <h2
              className={`font-display text-4xl font-bold mt-1 tracking-wider ${
                hud.matchWon ? 'text-[#18e0c1]' : 'text-[#ff4655]'
              }`}
            >
              {hud.matchWon ? 'VICTORY' : 'DEFEAT'}
            </h2>
            <div className="mt-3 font-mono-num text-4xl font-extrabold text-[#ece8e1]">
              <span className="text-[#18e0c1]">{hud.allyScore}</span>
              <span className="mx-3 text-[#64748b]">:</span>
              <span className="text-[#ff4655]">{hud.enemyScore}</span>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-3 border-y border-white/10 py-4 text-xs">
              <div>
                <div className="text-[#94a3b8]">K / D</div>
                <div className="font-mono-num text-lg font-bold mt-0.5">
                  {hud.stats.kills} / {hud.stats.deaths}
                </div>
              </div>
              <div>
                <div className="text-[#94a3b8]">Headshot</div>
                <div className="font-mono-num text-lg font-bold text-[#ff4655] mt-0.5">{hsPct}%</div>
              </div>
              <div>
                <div className="text-[#94a3b8]">แม่นยำ</div>
                <div className="font-mono-num text-lg font-bold text-[#18e0c1] mt-0.5">{accPct}%</div>
              </div>
            </div>

            <div className="mt-3 text-xs text-[#94a3b8] font-mono-num">
              วาง Spike {hud.stats.plants} · กู้ {hud.stats.defuses} · คิลต่อเนื่องสูงสุด {hud.stats.bestStreak}K
            </div>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={handleStart}
                className="flex-1 rounded-lg bg-[#ff4655] py-3 px-4 font-display font-bold tracking-wider text-white hover:brightness-110 cursor-pointer"
              >
                เล่นอีกครั้ง
              </button>
              <button
                type="button"
                onClick={handleHome}
                className="rounded-lg bg-white/10 py-3 px-4 font-semibold text-[#ece8e1] hover:bg-white/20 cursor-pointer"
              >
                หน้าแรก
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
