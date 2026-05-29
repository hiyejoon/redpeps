import { useEffect, useMemo, useRef, useState } from 'react';
import { GameEngine, type GameStats, type GameEvent } from './engine/gameEngine';
import { PRESETS, emptyMapData, cloneMap, COLS, ROWS, type MapData } from './data/presets';
import {
  shareMap, fetchSharedMap, listSharedMaps, submitScore, getLeaderboard,
  subscribePresence, getSupabase,
  type SharedMap, type LeaderboardEntry,
} from './lib/supabase';

type Screen = 'menu' | 'presets' | 'editor' | 'game' | 'shared';

interface GameConfig {
  mapData: MapData;
  customSprite: number[][] | null;
  mapCode?: string;
  mapTitle?: string;
  settings: {
    moveSpeed: number;
    rotSpeed: number;
    maxHealth: number;
    maxAmmo: number;
    fov: number;
    fogEnabled: boolean;
    fogDistance: number;
    minimapEnabled: boolean;
    resPercent: number;
    overlay: 'none' | 'scanline' | 'grid';
    overlayInt: number;
    colorFilter: 'none' | 'sepia' | 'grayscale' | 'neon';
  };
}

const DEFAULT_SETTINGS: GameConfig['settings'] = {
  moveSpeed: 5, rotSpeed: 3, maxHealth: 100, maxAmmo: 12, fov: 66,
  fogEnabled: true, fogDistance: 10, minimapEnabled: true, resPercent: 100,
  overlay: 'scanline', overlayInt: 50, colorFilter: 'none',
};

export default function App() {
  const [screen, setScreen] = useState<Screen>('menu');
  const [config, setConfig] = useState<GameConfig | null>(null);
  const [editorMap, setEditorMap] = useState<MapData>(() => emptyMapData());
  const [customSprite, setCustomSprite] = useState<number[][] | null>(null);
  const [settings, setSettings] = useState<GameConfig['settings']>(DEFAULT_SETTINGS);
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const [notification, setNotification] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribePresence(setOnlineCount);
    return unsub;
  }, []);

  const showNotif = (m: string) => {
    setNotification(m);
    setTimeout(() => setNotification(null), 2800);
  };

  const startPreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    setConfig({
      mapData: cloneMap(p.mapData),
      customSprite: null,
      mapCode: p.id,
      mapTitle: p.name,
      settings: { ...settings, fogDistance: p.fogDistance },
    });
    setScreen('game');
  };

  const openEditor = () => {
    setEditorMap(emptyMapData());
    setScreen('editor');
  };

  const playFromEditor = () => {
    // validate player
    let hasPlayer = false;
    for (const row of editorMap) for (const c of row) if (c.entity === 'player') hasPlayer = true;
    if (!hasPlayer) {
      showNotif('플레이어 시작 지점(😎)을 배치해주세요!');
      return;
    }
    setConfig({
      mapData: cloneMap(editorMap),
      customSprite,
      mapCode: 'custom-' + Math.random().toString(36).slice(2, 8),
      mapTitle: 'MY CUSTOM MAP',
      settings,
    });
    setScreen('game');
  };

  const backToMenu = () => setScreen('menu');

  return (
    <div className="h-full w-full relative overflow-hidden">
      {screen === 'menu' && (
        <MainMenu
          onlineCount={onlineCount}
          onPlayPreset={() => setScreen('presets')}
          onOpenEditor={openEditor}
          onOpenShared={() => setScreen('shared')}
        />
      )}
      {screen === 'presets' && (
        <PresetSelect onBack={backToMenu} onSelect={startPreset} />
      )}
      {screen === 'shared' && (
        <SharedBrowser
          onBack={backToMenu}
          onPlay={(m) => {
            setConfig({
              mapData: cloneMap(m.mapData),
              customSprite: m.customSprite,
              mapCode: m.code,
              mapTitle: m.title,
              settings,
            });
            setScreen('game');
          }}
        />
      )}
      {screen === 'editor' && (
        <Editor
          map={editorMap}
          setMap={setEditorMap}
          customSprite={customSprite}
          setCustomSprite={setCustomSprite}
          settings={settings}
          setSettings={setSettings}
          onBack={backToMenu}
          onPlay={playFromEditor}
          onNotify={showNotif}
        />
      )}
      {screen === 'game' && config && (
        <GameView
          config={config}
          onExit={backToMenu}
          onNotify={showNotif}
        />
      )}

      {notification && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 px-5 py-3 bg-[#14141c] border border-[#2a2a3a] rounded-md font-mono-game text-[#00ffcc] z-[200] shadow-2xl">
          {notification}
        </div>
      )}
    </div>
  );
}

// ============================================================
// Main Menu
// ============================================================
function MainMenu(props: {
  onlineCount: number;
  onPlayPreset: () => void;
  onOpenEditor: () => void;
  onOpenShared: () => void;
}) {
  const [recentScores, setRecentScores] = useState<LeaderboardEntry[]>([]);
  useEffect(() => {
    // show aggregated recent scores from any map
    getLeaderboard('training', 5).then((list) => setRecentScores(list)).catch(() => {});
  }, []);

  return (
    <div className="h-full w-full overflow-y-auto relative">
      {/* Animated background grid */}
      <div className="absolute inset-0 opacity-[0.08] pointer-events-none"
           style={{
             backgroundImage: 'linear-gradient(#00ffcc 1px, transparent 1px), linear-gradient(90deg, #00ffcc 1px, transparent 1px)',
             backgroundSize: '40px 40px',
           }} />
      <div className="absolute inset-0 pointer-events-none crt-lines opacity-30" />

      <div className="relative z-10 max-w-5xl mx-auto px-6 py-12">
        {/* Header */}
        <div className="flex items-start justify-between mb-12 flex-wrap gap-4">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-3 h-3 bg-[#00ffcc] rounded-full animate-pulse-glow" />
              <span className="text-xs tracking-[0.3em] text-[#8a8aa0] font-mono-game">v2.0 // MULTIPLAYER ENABLED</span>
            </div>
            <h1 className="text-6xl font-black tracking-tighter" style={{ textShadow: '0 0 30px rgba(0,255,204,0.4)' }}>
              RAYCAST<br /><span className="text-[#ff3366]">ARENA</span>
            </h1>
            <p className="text-[#8a8aa0] mt-3 font-mono-game text-sm">
              3D FPS • LEVEL EDITOR • SHARE & COMPETE
            </p>
          </div>
          <div className="flex items-center gap-2 px-4 py-2 bg-[#14141c] border border-[#2a2a3a] rounded-md font-mono-game text-sm">
            <span className="w-2 h-2 bg-[#00ff66] rounded-full animate-pulse" />
            <span className="text-[#8a8aa0]">ONLINE:</span>
            <span className="text-[#00ffcc] font-bold">{props.onlineCount}</span>
          </div>
        </div>

        {/* Action grid */}
        <div className="grid md:grid-cols-2 gap-4 mb-10">
          <button
            onClick={props.onPlayPreset}
            className="group relative p-8 bg-gradient-to-br from-[#14141c] to-[#1d1d28] border border-[#2a2a3a] hover:border-[#00ffcc] rounded-lg transition-all text-left"
          >
            <div className="absolute top-4 right-4 text-4xl opacity-20 group-hover:opacity-60 transition-opacity">▶</div>
            <div className="text-xs tracking-widest text-[#00ffcc] font-mono-game mb-2">QUICK PLAY</div>
            <div className="text-2xl font-bold mb-2">캠페인 플레이</div>
            <div className="text-sm text-[#8a8aa0]">정교하게 제작된 5개의 스테이지. 지금 바로 전투를 시작하세요.</div>
            <div className="text-sm text-[#8a8aa0] mt-1">튜토리얼부터 악몽 난이도까지 — 리더보드에 도전!</div>
          </button>

          <button
            onClick={props.onOpenEditor}
            className="group relative p-8 bg-gradient-to-br from-[#14141c] to-[#1d1d28] border border-[#2a2a3a] hover:border-[#ff3366] rounded-lg transition-all text-left"
          >
            <div className="absolute top-4 right-4 text-4xl opacity-20 group-hover:opacity-60 transition-opacity">✎</div>
            <div className="text-xs tracking-widest text-[#ff3366] font-mono-game mb-2">CREATE</div>
            <div className="text-2xl font-bold mb-2">나만의 맵 만들기</div>
            <div className="text-sm text-[#8a8aa0]">드래그로 벽을 그리고, 적과 아이템을 배치하세요.</div>
            <div className="text-sm text-[#8a8aa0] mt-1">커스텀 맵을 만들고 친구들과 공유하세요.</div>
          </button>

          <button
            onClick={props.onOpenShared}
            className="group relative p-8 bg-gradient-to-br from-[#14141c] to-[#1d1d28] border border-[#2a2a3a] hover:border-[#ffcc00] rounded-lg transition-all text-left"
          >
            <div className="absolute top-4 right-4 text-4xl opacity-20 group-hover:opacity-60 transition-opacity">◈</div>
            <div className="text-xs tracking-widest text-[#ffcc00] font-mono-game mb-2">COMMUNITY</div>
            <div className="text-2xl font-bold mb-2">공유된 맵 플레이</div>
            <div className="text-sm text-[#8a8aa0]">코드로 맵 불러오기 또는 커뮤니티 맵 탐색.</div>
            <div className="text-sm text-[#8a8aa0] mt-1">Load by code or browse community maps.</div>
          </button>

          <div className="p-8 bg-[#14141c] border border-[#2a2a3a] rounded-lg">
            <div className="text-xs tracking-widest text-[#8a8aa0] font-mono-game mb-2">CONTROLS</div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm font-mono-game">
              <div><span className="text-[#00ffcc]">WASD</span> 이동</div>
              <div><span className="text-[#00ffcc]">← →</span> 회전</div>
              <div><span className="text-[#00ffcc]">SPACE</span> 사격</div>
              <div><span className="text-[#00ffcc]">R</span> 재장전</div>
              <div><span className="text-[#00ffcc]">SHIFT</span> 대시</div>
              <div><span className="text-[#00ffcc]">MOUSE</span> 발사</div>
            </div>
          </div>
        </div>

        {/* Leaderboard preview */}
        {recentScores.length > 0 && (
          <div className="p-6 bg-[#14141c] border border-[#2a2a3a] rounded-lg">
            <div className="flex items-center justify-between mb-3">
              <div className="text-xs tracking-widest text-[#8a8aa0] font-mono-game">TOP SCORES — TRAINING GROUNDS</div>
              <span className="text-xs text-[#00ffcc] font-mono-game">🏆 LEADERBOARD</span>
            </div>
            <div className="space-y-1">
              {recentScores.map((s, i) => (
                <div key={i} className="flex items-center justify-between text-sm font-mono-game py-1 border-b border-[#1d1d28]">
                  <div className="flex items-center gap-3">
                    <span className="text-[#8a8aa0] w-6">#{i + 1}</span>
                    <span className="text-white">{s.player_name}</span>
                  </div>
                  <span className="text-[#00ffcc]">{s.score}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {!getSupabase() && (
          <div className="mt-6 text-xs text-[#8a8aa0] font-mono-game text-center opacity-60">
            ⚠ Supabase 미연결 상태 — 공유 데이터는 이 기기에 로컬로 저장됩니다.
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================
// Preset Select
// ============================================================
function PresetSelect(props: { onBack: () => void; onSelect: (id: string) => void }) {
  const diffColor: Record<string, string> = {
    EASY: '#00ff66',
    MEDIUM: '#ffcc00',
    HARD: '#ff6600',
    NIGHTMARE: '#ff0066',
  };
  return (
    <div className="h-full w-full overflow-y-auto">
      <div className="max-w-6xl mx-auto px-6 py-8">
        <button onClick={props.onBack} className="btn btn-ghost mb-6">← 뒤로</button>
        <h2 className="text-4xl font-black mb-2 tracking-tight">캠페인 스테이지</h2>
        <p className="text-[#8a8aa0] mb-8 font-mono-game text-sm">SELECT A STAGE TO BEGIN YOUR RUN</p>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              onClick={() => props.onSelect(p.id)}
              className="group relative p-6 bg-[#14141c] border border-[#2a2a3a] hover:border-[#00ffcc] rounded-lg transition-all text-left"
            >
              {/* Mini preview */}
              <div className="w-full aspect-[4/3] bg-black rounded mb-4 overflow-hidden relative"
                   style={{
                     backgroundImage: `linear-gradient(rgba(0,0,0,0.4), rgba(0,0,0,0.8))`,
                   }}>
                <MiniMapPreview mapData={p.mapData} />
                <div className="absolute top-2 right-2 px-2 py-0.5 rounded text-[10px] font-bold font-mono-game"
                     style={{ background: diffColor[p.difficulty] + '22', color: diffColor[p.difficulty], border: `1px solid ${diffColor[p.difficulty]}` }}>
                  {p.difficulty}
                </div>
              </div>
              <h3 className="text-lg font-bold mb-1">{p.name}</h3>
              <p className="text-xs text-[#8a8aa0] mb-3">{p.description}</p>
              <div className="flex flex-wrap gap-1">
                {p.tags.map((t) => (
                  <span key={t} className="text-[10px] px-2 py-0.5 bg-[#1d1d28] rounded font-mono-game text-[#8a8aa0]">#{t}</span>
                ))}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function MiniMapPreview({ mapData }: { mapData: MapData }) {
  const wallColors = ['#000', '#8b0000', '#006400', '#00008b', '#555', '#8b8b00', '#4b0082'];
  const entityColors: Record<string, string> = {
    player: '#00ffcc', health: '#ff5555', ammo: '#ffaa00', treasure: '#ffd700',
    exit: '#00ff66', key: '#ff00ff', powerup: '#00ccff',
  };
  return (
    <svg viewBox={`0 0 ${COLS} ${ROWS}`} className="w-full h-full" preserveAspectRatio="none">
      {mapData.map((row, y) =>
        row.map((c, x) => {
          const fill = wallColors[c.wall] || '#000';
          return <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={fill} />;
        })
      )}
      {mapData.map((row, y) =>
        row.map((c, x) => {
          if (!c.entity || c.entity === 'player' && c.wall > 0) return null;
          if (c.entity === 'player') return <circle key={`p${x}-${y}`} cx={x + 0.5} cy={y + 0.5} r={0.35} fill="#00ffcc" />;
          if (typeof c.entity === 'string' && entityColors[c.entity]) {
            return <rect key={`e${x}-${y}`} x={x + 0.2} y={y + 0.2} width={0.6} height={0.6} fill={entityColors[c.entity]} />;
          }
          if (typeof c.entity === 'object' && c.entity) {
            return <rect key={`en${x}-${y}`} x={x + 0.15} y={y + 0.15} width={0.7} height={0.7} fill={c.entity.boss ? '#ff00ff' : '#ff3366'} />;
          }
          return null;
        })
      )}
    </svg>
  );
}

// ============================================================
// Shared Browser
// ============================================================
function SharedBrowser(props: { onBack: () => void; onPlay: (m: SharedMap) => void }) {
  const [code, setCode] = useState('');
  const [maps, setMaps] = useState<SharedMap[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listSharedMaps(20).then(setMaps).catch(() => {});
  }, []);

  const loadByCode = async () => {
    if (!code.trim()) return;
    setLoading(true); setError(null);
    const m = await fetchSharedMap(code);
    setLoading(false);
    if (m) props.onPlay(m);
    else setError('맵을 찾을 수 없습니다. 코드를 확인하세요.');
  };

  return (
    <div className="h-full w-full overflow-y-auto">
      <div className="max-w-4xl mx-auto px-6 py-8">
        <button onClick={props.onBack} className="btn btn-ghost mb-6">← 뒤로</button>
        <h2 className="text-4xl font-black mb-2 tracking-tight">커뮤니티 맵</h2>
        <p className="text-[#8a8aa0] mb-8 font-mono-game text-sm">ENTER A CODE OR BROWSE SHARED MAPS</p>

        {/* Code input */}
        <div className="p-6 bg-[#14141c] border border-[#2a2a3a] rounded-lg mb-6">
          <div className="text-xs tracking-widest text-[#ffcc00] font-mono-game mb-3">LOAD BY CODE</div>
          <div className="flex gap-2">
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => e.key === 'Enter' && loadByCode()}
              placeholder="ABC123"
              maxLength={8}
              className="flex-1 font-mono-game text-center text-lg tracking-[0.3em]"
            />
            <button onClick={loadByCode} disabled={loading || !code.trim()} className="btn btn-primary">불러오기</button>
          </div>
          {error && <div className="mt-3 text-sm text-[#ff3366] font-mono-game">{error}</div>}
        </div>

        {/* Map list */}
        <div className="text-xs tracking-widest text-[#8a8aa0] font-mono-game mb-3">BROWSE ({maps.length})</div>
        {maps.length === 0 ? (
          <div className="p-8 text-center text-[#8a8aa0] bg-[#14141c] border border-[#2a2a3a] rounded-lg font-mono-game text-sm">
            아직 공유된 맵이 없습니다. 에디터에서 첫 번째로 공유해보세요!
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-3">
            {maps.map((m) => (
              <button
                key={m.code}
                onClick={() => props.onPlay(m)}
                className="p-4 bg-[#14141c] border border-[#2a2a3a] hover:border-[#ffcc00] rounded-lg text-left transition-all flex gap-3 items-center"
              >
                <div className="w-16 h-12 bg-black rounded overflow-hidden flex-shrink-0">
                  <MiniMapPreview mapData={m.mapData} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold truncate">{m.title}</div>
                  <div className="text-xs text-[#8a8aa0] truncate">by {m.author}</div>
                  <div className="flex items-center gap-2 mt-1 text-xs font-mono-game">
                    <span className="text-[#00ffcc]">{m.code}</span>
                    <span className="text-[#8a8aa0]">• {m.plays || 0} plays</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================
// Editor
// ============================================================
type Tool =
  | 'wall-1' | 'wall-2' | 'wall-3' | 'wall-4' | 'wall-5' | 'wall-6'
  | 'eraser'
  | 'player' | 'enemy' | 'health' | 'ammo' | 'treasure' | 'exit' | 'key' | 'powerup' | 'sign';

function Editor(props: {
  map: MapData;
  setMap: (m: MapData) => void;
  customSprite: number[][] | null;
  setCustomSprite: (s: number[][] | null) => void;
  settings: GameConfig['settings'];
  setSettings: (s: GameConfig['settings']) => void;
  onBack: () => void;
  onPlay: () => void;
  onNotify: (m: string) => void;
}) {
  const [tool, setTool] = useState<Tool>('wall-1');
  const [enemyType, setEnemyType] = useState<'melee' | 'ranged'>('melee');
  const [enemyMove, setEnemyMove] = useState<'active' | 'static'>('active');
  const [enemyBoss, setEnemyBoss] = useState(false);
  const [showSpriteEditor, setShowSpriteEditor] = useState(false);
  const [shareTitle, setShareTitle] = useState('MY MAP');
  const [shareAuthor, setShareAuthor] = useState('PLAYER');
  const [sharedCode, setSharedCode] = useState<string | null>(null);
  const isDown = useRef(false);

  const applyTool = (x: number, y: number) => {
    const newMap = props.map.map((r) => r.map((c) => ({ ...c })));
    const c = newMap[y][x];
    if (tool.startsWith('wall-')) {
      c.wall = parseInt(tool.split('-')[1]);
      c.entity = null;
    } else if (tool === 'eraser') {
      c.wall = 0; c.entity = null; c.sign = null;
    } else if (tool === 'player') {
      if (c.wall > 0) return;
      for (const row of newMap) for (const cc of row) if (cc.entity === 'player') cc.entity = null;
      c.entity = 'player';
    } else if (tool === 'enemy') {
      if (c.wall > 0 || c.entity === 'player') return;
      c.entity = { type: enemyType, move: enemyMove, boss: enemyBoss };
    } else if (['health', 'ammo', 'treasure', 'exit', 'key', 'powerup'].includes(tool)) {
      if (c.wall > 0 || c.entity === 'player') return;
      c.entity = tool as any;
    } else if (tool === 'sign') {
      const txt = prompt('표지판 텍스트:', c.sign || '');
      if (txt !== null) c.sign = txt.trim() || null;
    }
    props.setMap(newMap);
  };

  const clearMap = () => {
    if (!confirm('전체 초기화?')) return;
    props.setMap(emptyMapData());
  };

  const loadPresetIntoEditor = (id: string) => {
    const p = PRESETS.find((x) => x.id === id);
    if (p && confirm(`"${p.name}" 맵을 불러옵니다. 현재 작업 내용은 사라집니다.`)) {
      props.setMap(cloneMap(p.mapData));
    }
  };

  const exportJSON = () => {
    const data = { mapData: props.map, customSprite: props.customSprite };
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'raycast_map.json'; a.click();
    URL.revokeObjectURL(url);
  };

  const importJSON = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const d = JSON.parse(String(e.target?.result));
        if (d.mapData) {
          props.setMap(d.mapData);
          props.setCustomSprite(d.customSprite || null);
          props.onNotify('맵을 불러왔습니다!');
        }
      } catch {
        props.onNotify('파일 파싱 오류');
      }
    };
    reader.readAsText(file);
  };

  const handleShare = async () => {
    const result = await shareMap({
      title: shareTitle || 'MY MAP',
      author: shareAuthor || 'PLAYER',
      mapData: props.map,
      customSprite: props.customSprite,
    });
    setSharedCode(result.code);
    props.onNotify(`공유 완료! 코드: ${result.code}`);
  };

  const wallColors = ['#000', '#8b0000', '#006400', '#00008b', '#555', '#8b8b00', '#4b0082'];

  return (
    <div className="h-full w-full flex overflow-hidden">
      {/* Canvas area */}
      <div className="flex-1 flex flex-col items-center justify-center p-6 bg-[#0a0a0f] overflow-auto">
        <div className="flex items-center justify-between w-full max-w-3xl mb-4">
          <button onClick={props.onBack} className="btn btn-ghost">← 메뉴</button>
          <h2 className="text-xl font-bold font-mono-game">MAP EDITOR — {COLS} × {ROWS}</h2>
          <button onClick={props.onPlay} className="btn btn-primary">▶ 테스트 플레이</button>
        </div>

        <div
          className="grid gap-[1px] bg-[#2a2a3a] border-2 border-[#2a2a3a] select-none"
          style={{ gridTemplateColumns: `repeat(${COLS}, 28px)`, gridTemplateRows: `repeat(${ROWS}, 28px)` }}
          onMouseLeave={() => (isDown.current = false)}
          onMouseUp={() => (isDown.current = false)}
        >
          {props.map.map((row, y) =>
            row.map((c, x) => (
              <div
                key={`${x}-${y}`}
                className={`cell wall-${c.wall} ${
                  c.entity === 'player' ? 'entity-player' :
                  c.entity && typeof c.entity === 'object' ? 'entity-enemy' :
                  typeof c.entity === 'string' ? `entity-${c.entity}` : ''
                }`}
                onMouseDown={(e) => { e.preventDefault(); isDown.current = true; applyTool(x, y); }}
                onMouseEnter={() => { if (isDown.current) applyTool(x, y); }}
              >
                {c.entity === 'player' && '😎'}
                {c.entity && typeof c.entity === 'object' && (c.entity.boss ? '👹' : c.entity.type === 'melee' ? '👺' : '👽')}
                {c.entity === 'health' && '💊'}
                {c.entity === 'ammo' && '🔫'}
                {c.entity === 'treasure' && '💎'}
                {c.entity === 'exit' && '🚪'}
                {c.entity === 'key' && '🔑'}
                {c.entity === 'powerup' && '⚡'}
                {c.sign && <span className="badge-sign">📝</span>}
              </div>
            ))
          )}
        </div>

        <p className="text-xs text-[#8a8aa0] mt-4 font-mono-game">
          TIP: 드래그하여 벽을 칠할 수 있습니다. 맵 테두리는 벽으로 막혀있어야 합니다.
        </p>
      </div>

      {/* Sidebar */}
      <div className="w-[340px] bg-[#14141c] border-l border-[#2a2a3a] overflow-y-auto p-4 space-y-4">
        <Section title="벽 도구">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <button
              key={n}
              className={`tool-btn ${tool === `wall-${n}` ? 'active' : ''}`}
              onClick={() => setTool(`wall-${n}` as Tool)}
            >
              <span className="tool-swatch" style={{ background: wallColors[n] }} />
              벽 타입 {n}
            </button>
          ))}
          <button className={`tool-btn ${tool === 'eraser' ? 'active' : ''}`} onClick={() => setTool('eraser')}>
            <span className="tool-swatch" style={{ background: '#000' }} /> 지우개 (빈 공간)
          </button>
        </Section>

        <Section title="엔티티 & 오브젝트">
          <button className={`tool-btn ${tool === 'player' ? 'active' : ''}`} onClick={() => setTool('player')}>😎 플레이어 시작점</button>
          <button className={`tool-btn ${tool === 'enemy' ? 'active' : ''}`} onClick={() => setTool('enemy')}>
            {enemyBoss ? '👹' : enemyType === 'melee' ? '👺' : '👽'} 적 ({enemyBoss ? '보스' : enemyType === 'melee' ? '근접' : '원거리'})
          </button>
          {tool === 'enemy' && (
            <div className="p-3 bg-[#0a0a0f] rounded space-y-2 text-xs">
              <button onClick={() => setShowSpriteEditor(true)} className="btn w-full" style={{ background: '#9C27B0', color: 'white' }}>
                🎨 커스텀 도트 에디터
              </button>
              <label className="block">
                <span className="text-[#8a8aa0]">공격 타입</span>
                <select className="w-full mt-1" value={enemyType} onChange={(e) => setEnemyType(e.target.value as any)}>
                  <option value="melee">근접 공격</option>
                  <option value="ranged">원거리 총격</option>
                </select>
              </label>
              <label className="block">
                <span className="text-[#8a8aa0]">이동 방식</span>
                <select className="w-full mt-1" value={enemyMove} onChange={(e) => setEnemyMove(e.target.value as any)}>
                  <option value="active">능동적 추적</option>
                  <option value="static">고정 포탑</option>
                </select>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={enemyBoss} onChange={(e) => setEnemyBoss(e.target.checked)} />
                <span className="text-[#ff00ff]">💀 보스로 설정 (HP 80)</span>
              </label>
            </div>
          )}
          <button className={`tool-btn ${tool === 'health' ? 'active' : ''}`} onClick={() => setTool('health')}>💊 구급상자 (+30 HP)</button>
          <button className={`tool-btn ${tool === 'ammo' ? 'active' : ''}`} onClick={() => setTool('ammo')}>🔫 탄약 (+50% 탄창)</button>
          <button className={`tool-btn ${tool === 'treasure' ? 'active' : ''}`} onClick={() => setTool('treasure')}>💎 보물 (+500점)</button>
          <button className={`tool-btn ${tool === 'key' ? 'active' : ''}`} onClick={() => setTool('key')}>🔑 열쇠 (출구 개방)</button>
          <button className={`tool-btn ${tool === 'powerup' ? 'active' : ''}`} onClick={() => setTool('powerup')}>⚡ 파워업 (랜덤)</button>
          <button className={`tool-btn ${tool === 'exit' ? 'active' : ''}`} onClick={() => setTool('exit')}>🚪 출구 (클리어)</button>
          <button className={`tool-btn ${tool === 'sign' ? 'active' : ''}`} onClick={() => setTool('sign')}>📝 텍스트 표지판</button>
        </Section>

        <Section title="플레이어 설정">
          <Slider label="이동 속도" min={2} max={10} step={0.5} value={props.settings.moveSpeed}
                  onChange={(v) => props.setSettings({ ...props.settings, moveSpeed: v })} />
          <Slider label="회전 속도" min={1} max={6} step={0.5} value={props.settings.rotSpeed}
                  onChange={(v) => props.setSettings({ ...props.settings, rotSpeed: v })} />
          <Slider label="최대 HP" min={50} max={300} step={10} value={props.settings.maxHealth}
                  onChange={(v) => props.setSettings({ ...props.settings, maxHealth: v })} />
          <Slider label="탄창 크기" min={5} max={50} step={1} value={props.settings.maxAmmo}
                  onChange={(v) => props.setSettings({ ...props.settings, maxAmmo: v })} />
          <Slider label="시야각 (FOV)" min={60} max={120} step={1} value={props.settings.fov}
                  onChange={(v) => props.setSettings({ ...props.settings, fov: v })} />
        </Section>

        <Section title="화면 효과">
          <Slider label="픽셀화 해상도" min={10} max={100} step={5} value={props.settings.resPercent} unit="%"
                  onChange={(v) => props.setSettings({ ...props.settings, resPercent: v })} />
          <label className="block text-xs">
            <span className="text-[#8a8aa0]">오버레이</span>
            <select className="w-full mt-1" value={props.settings.overlay}
                    onChange={(e) => props.setSettings({ ...props.settings, overlay: e.target.value as any })}>
              <option value="none">없음</option>
              <option value="scanline">CRT 스캔라인</option>
              <option value="grid">LCD 그리드</option>
            </select>
          </label>
          <Slider label="오버레이 강도" min={0} max={100} step={10} value={props.settings.overlayInt} unit="%"
                  onChange={(v) => props.setSettings({ ...props.settings, overlayInt: v })} />
          <label className="block text-xs">
            <span className="text-[#8a8aa0]">색감 필터</span>
            <select className="w-full mt-1" value={props.settings.colorFilter}
                    onChange={(e) => props.setSettings({ ...props.settings, colorFilter: e.target.value as any })}>
              <option value="none">기본</option>
              <option value="sepia">세피아</option>
              <option value="grayscale">흑백</option>
              <option value="neon">네온</option>
            </select>
          </label>
        </Section>

        <Section title="환경">
          <label className="flex items-center gap-2 cursor-pointer text-xs">
            <input type="checkbox" checked={props.settings.fogEnabled}
                   onChange={(e) => props.setSettings({ ...props.settings, fogEnabled: e.target.checked })} />
            안개 효과
          </label>
          <Slider label="가시거리" min={3} max={25} step={1} value={props.settings.fogDistance}
                  onChange={(v) => props.setSettings({ ...props.settings, fogDistance: v })} />
          <label className="flex items-center gap-2 cursor-pointer text-xs">
            <input type="checkbox" checked={props.settings.minimapEnabled}
                   onChange={(e) => props.setSettings({ ...props.settings, minimapEnabled: e.target.checked })} />
            미니맵 표시
          </label>
        </Section>

        <Section title="프리셋 불러오기">
          <div className="grid grid-cols-2 gap-1">
            {PRESETS.map((p) => (
              <button key={p.id} className="btn text-xs py-1.5" onClick={() => loadPresetIntoEditor(p.id)}>
                {p.name}
              </button>
            ))}
          </div>
        </Section>

        <Section title="내보내기 & 공유">
          <button className="btn w-full" onClick={exportJSON}>📥 JSON으로 저장</button>
          <label className="btn w-full mt-2 cursor-pointer text-center">
            📤 JSON 불러오기
            <input type="file" accept=".json" hidden
                   onChange={(e) => { const f = e.target.files?.[0]; if (f) importJSON(f); e.target.value = ''; }} />
          </label>
          <div className="mt-3 p-3 bg-[#0a0a0f] rounded space-y-2 text-xs">
            <input type="text" value={shareTitle} onChange={(e) => setShareTitle(e.target.value)}
                   placeholder="맵 제목" className="w-full" />
            <input type="text" value={shareAuthor} onChange={(e) => setShareAuthor(e.target.value)}
                   placeholder="제작자 이름" className="w-full" />
            <button onClick={handleShare} className="btn btn-primary w-full">🌐 커뮤니티에 공유</button>
            {sharedCode && (
              <div className="p-2 bg-[#1d1d28] rounded text-center font-mono-game">
                <div className="text-[#8a8aa0] text-[10px]">YOUR CODE</div>
                <div className="text-2xl tracking-[0.3em] text-[#ffcc00]">{sharedCode}</div>
              </div>
            )}
          </div>
        </Section>

        <button onClick={clearMap} className="btn btn-danger w-full mt-2">🗑 전체 초기화</button>
      </div>

      {showSpriteEditor && (
        <SpriteEditor
          initial={props.customSprite}
          onClose={() => setShowSpriteEditor(false)}
          onSave={(data) => { props.setCustomSprite(data); setShowSpriteEditor(false); }}
        />
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="p-3 bg-[#1d1d28] rounded-lg space-y-2">
      <h3 className="text-xs font-bold tracking-widest text-[#8a8aa0] border-b border-[#2a2a3a] pb-1 mb-2">{title}</h3>
      {children}
    </div>
  );
}

function Slider({ label, min, max, step, value, onChange, unit = '' }: {
  label: string; min: number; max: number; step: number; value: number;
  onChange: (v: number) => void; unit?: string;
}) {
  return (
    <label className="block text-xs">
      <div className="flex justify-between mb-1">
        <span className="text-[#8a8aa0]">{label}</span>
        <span className="text-[#00ffcc] font-bold">{value}{unit}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value}
             onChange={(e) => onChange(parseFloat(e.target.value))} />
    </label>
  );
}

// ============================================================
// Sprite Editor (32x32 pixel art)
// ============================================================
function SpriteEditor(props: {
  initial: number[][] | null;
  onClose: () => void;
  onSave: (data: number[][] | null) => void;
}) {
  const [color, setColor] = useState('#ff0000');
  const [eraser, setEraser] = useState(false);
  const [data, setData] = useState<({ r: number; g: number; b: number } | null)[][]>(() => {
    if (props.initial) {
      // initial is flat rgb array? convert
      return props.initial.map((row) => row as any);
    }
    return Array(32).fill(0).map(() => Array(32).fill(null));
  });
  const isDown = useRef(false);

  const hexToRgb = (hex: string) => {
    const r = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return r ? { r: parseInt(r[1], 16), g: parseInt(r[2], 16), b: parseInt(r[3], 16) } : null;
  };

  const paint = (x: number, y: number) => {
    const newData = data.map((r) => [...r]);
    newData[y][x] = eraser ? null : hexToRgb(color);
    setData(newData);
  };

  const save = () => {
    let empty = true;
    for (const row of data) for (const c of row) if (c) empty = false;
    if (empty) { props.onSave(null); return; }
    // Save as 2D array of packed numbers
    const packed = data.map((row) => row.map((c) => c ? [c.r, c.g, c.b] : null));
    props.onSave(packed as any);
  };

  const onUpload = (file: File) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 32; c.height = 32;
      const cx = c.getContext('2d')!;
      cx.drawImage(img, 0, 0, 32, 32);
      const imgData = cx.getImageData(0, 0, 32, 32).data;
      const newData: any = Array(32).fill(0).map(() => Array(32).fill(null));
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          const i = (y * 32 + x) * 4;
          if (imgData[i + 3] > 128) newData[y][x] = { r: imgData[i], g: imgData[i + 1], b: imgData[i + 2] };
        }
      }
      setData(newData);
    };
    img.src = URL.createObjectURL(file);
  };

  return (
    <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
      <div className="bg-[#1d1d28] rounded-lg p-5 max-w-[560px] w-full max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xl font-bold">커스텀 적 도트 에디터 (32×32)</h3>
          <button onClick={props.onClose} className="btn btn-ghost">✕</button>
        </div>

        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)}
                   className="w-10 h-10 border-0 bg-transparent cursor-pointer" />
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={eraser} onChange={(e) => setEraser(e.target.checked)} />
              지우개
            </label>
          </div>
          <label className="btn cursor-pointer" style={{ background: '#ff9800', color: 'white' }}>
            📷 사진 변환
            <input type="file" accept="image/*" hidden
                   onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f); }} />
          </label>
        </div>

        <div className="grid mx-auto bg-[#0a0a0f] border border-[#2a2a3a] cursor-crosshair select-none"
             style={{
               gridTemplateColumns: 'repeat(32, 12px)',
               gridTemplateRows: 'repeat(32, 12px)',
               width: 'fit-content',
             }}
             onMouseLeave={() => (isDown.current = false)}
             onMouseUp={() => (isDown.current = false)}>
          {data.map((row, y) =>
            row.map((c, x) => (
              <div
                key={`${x}-${y}`}
                style={{
                  width: 12, height: 12,
                  background: c ? `rgb(${c.r},${c.g},${c.b})` : 'transparent',
                }}
                onMouseDown={(e) => { e.preventDefault(); isDown.current = true; paint(x, y); }}
                onMouseEnter={() => { if (isDown.current) paint(x, y); }}
              />
            ))
          )}
        </div>

        <div className="flex gap-2 mt-4">
          <button onClick={save} className="btn btn-primary flex-1">✔️ 적용 및 닫기</button>
          <button onClick={() => setData(Array(32).fill(0).map(() => Array(32).fill(null)))}
                  className="btn btn-ghost">지우기</button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Game View
// ============================================================
function GameView(props: {
  config: GameConfig;
  onExit: () => void;
  onNotify: (m: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const miniRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [stats, setStats] = useState<GameStats | null>(null);
  const [endState, setEndState] = useState<GameEvent | null>(null);
  const [hitFlash, setHitFlash] = useState(false);
  const [playerName, setPlayerName] = useState(() => localStorage.getItem('raycast_player') || 'PLAYER');
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [scoreSubmitted, setScoreSubmitted] = useState(false);

  useEffect(() => {
    if (!canvasRef.current) return;
    const engine = new GameEngine(
      canvasRef.current, miniRef.current,
      {
        moveSpeed: props.config.settings.moveSpeed,
        rotSpeed: props.config.settings.rotSpeed,
        maxHealth: props.config.settings.maxHealth,
        maxAmmo: props.config.settings.maxAmmo,
        fov: props.config.settings.fov,
        fogEnabled: props.config.settings.fogEnabled,
        fogDistance: props.config.settings.fogDistance,
        minimapEnabled: props.config.settings.minimapEnabled,
        resPercent: props.config.settings.resPercent,
        customSprite: props.config.customSprite,
      },
      {
        onStatsChange: setStats,
        onEvent: (e) => {
          if (e.type === 'hit') { setHitFlash(true); setTimeout(() => setHitFlash(false), 120); }
          if (e.type === 'win' || e.type === 'lose') {
            setEndState(e);
            // Load leaderboard
            getLeaderboard(props.config.mapCode || 'custom', 10).then(setLeaderboard).catch(() => {});
          }
        },
      }
    );
    engine.loadMap(props.config.mapData);
    engine.start();
    engineRef.current = engine;

    return () => { engine.destroy(); engineRef.current = null; };
  }, []);

  // Screen FX (overlay & filter) via CSS
  const canvasStyle = useMemo(() => {
    const s = props.config.settings;
    let filter = 'none';
    if (s.colorFilter === 'sepia') filter = 'sepia(0.8) contrast(1.2) brightness(0.9)';
    else if (s.colorFilter === 'grayscale') filter = 'grayscale(1) contrast(1.5)';
    else if (s.colorFilter === 'neon') filter = 'hue-rotate(90deg) saturate(2) brightness(1.2)';
    return { filter, width: '100%', height: '100%', objectFit: 'contain' as const };
  }, [props.config.settings.colorFilter]);

  const overlayStyle = useMemo(() => {
    const s = props.config.settings;
    const intensity = s.overlayInt / 100;
    const base: React.CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none' };
    if (s.overlay === 'none') return { ...base, display: 'none' };
    if (s.overlay === 'scanline') {
      return {
        ...base,
        background: `linear-gradient(rgba(18,16,16,0) 50%, rgba(0,0,0,${intensity * 0.3}) 50%)`,
        backgroundSize: '100% 4px',
        boxShadow: `inset 0 0 ${intensity * 150}px rgba(0,0,0,0.9)`,
      };
    }
    if (s.overlay === 'grid') {
      return {
        ...base,
        background: `linear-gradient(rgba(0,0,0,${intensity * 0.4}) 1px, transparent 1px), linear-gradient(90deg, rgba(0,0,0,${intensity * 0.4}) 1px, transparent 1px)`,
        backgroundSize: '4px 4px',
      };
    }
    return base;
  }, [props.config.settings.overlay, props.config.settings.overlayInt]);

  const exitGame = () => {
    engineRef.current?.stop();
    props.onExit();
  };

  const submitAndReturn = async () => {
    if (endState && !scoreSubmitted && (endState.type === 'win' || endState.type === 'lose')) {
      await submitScore({
        map_code: props.config.mapCode || 'custom',
        player_name: playerName || 'ANON',
        score: endState.type === 'win' ? endState.score : Math.floor(endState.score * 0.5),
        time_seconds: endState.time,
      });
      setScoreSubmitted(true);
      getLeaderboard(props.config.mapCode || 'custom', 10).then(setLeaderboard).catch(() => {});
    }
  };

  const toggleFullscreen = () => {
    const el = document.documentElement;
    if (!document.fullscreenElement) el.requestFullscreen?.();
    else document.exitFullscreen?.();
  };

  // Joystick refs
  const joyLRef = useRef<HTMLDivElement>(null);
  const stickLRef = useRef<HTMLDivElement>(null);
  const joyRRef = useRef<HTMLDivElement>(null);
  const stickRRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const setup = (base: HTMLDivElement | null, stick: HTMLDivElement | null, joy: { active: boolean; x: number; y: number }) => {
      if (!base || !stick) return () => {};
      const maxDist = 35;
      let id: number | null = null;
      const upd = (t: Touch) => {
        const r = base.getBoundingClientRect();
        let dx = t.clientX - (r.left + r.width / 2);
        let dy = t.clientY - (r.top + r.height / 2);
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > maxDist) { dx = (dx / d) * maxDist; dy = (dy / d) * maxDist; }
        stick.style.transform = `translate(${dx}px, ${dy}px)`;
        joy.x = dx / maxDist; joy.y = dy / maxDist;
      };
      const onStart = (e: TouchEvent) => {
        e.preventDefault();
        const t = e.changedTouches[0];
        id = t.identifier; joy.active = true; upd(t);
      };
      const onMove = (e: TouchEvent) => {
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === id) { upd(e.changedTouches[i]); break; }
        }
      };
      const onEnd = (e: TouchEvent) => {
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === id) {
            joy.active = false; id = null; joy.x = 0; joy.y = 0;
            stick.style.transform = 'translate(0,0)';
          }
        }
      };
      base.addEventListener('touchstart', onStart, { passive: false });
      base.addEventListener('touchmove', onMove, { passive: false });
      base.addEventListener('touchend', onEnd, { passive: false });
      base.addEventListener('touchcancel', onEnd, { passive: false });
      return () => {
        base.removeEventListener('touchstart', onStart);
        base.removeEventListener('touchmove', onMove);
        base.removeEventListener('touchend', onEnd);
        base.removeEventListener('touchcancel', onEnd);
      };
    };
    const engine = engineRef.current;
    if (!engine) return;
    const c1 = setup(joyLRef.current, stickLRef.current, engine.joyLeft);
    const c2 = setup(joyRRef.current, stickRRef.current, engine.joyRight);
    return () => { c1(); c2(); };
  }, []);

  const hpPct = stats ? (stats.health / stats.maxHealth) * 100 : 100;
  const ammoPct = stats ? (stats.ammo / stats.maxAmmo) * 100 : 100;

  return (
    <div className="h-full w-full relative bg-black">
      <canvas ref={canvasRef} width={640} height={480} style={canvasStyle} />
      <div style={overlayStyle} />

      {/* Damage flash */}
      {hitFlash && <div className="absolute inset-0 pointer-events-none z-10" style={{ background: 'rgba(255,0,0,0.3)', boxShadow: 'inset 0 0 80px rgba(255,0,0,0.8)' }} />}

      {/* Reload indicator */}
      {stats?.isReloading && (
        <div className="absolute top-[55%] left-1/2 -translate-x-1/2 text-[#ffcc00] font-bold font-mono-game text-2xl pointer-events-none z-10"
             style={{ textShadow: '0 0 5px black' }}>
          RELOADING...
        </div>
      )}
      {stats && stats.ammo === 0 && !stats.isReloading && (
        <div className="absolute top-[55%] left-1/2 -translate-x-1/2 text-[#ff3333] font-bold font-mono-game text-2xl pointer-events-none z-10 animate-pulse"
             style={{ textShadow: '0 0 5px black' }}>
          RELOAD [R]
        </div>
      )}

      {/* Crosshair */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 pointer-events-none z-10">
        <div className="absolute top-[9px] left-0 w-5 h-0.5 bg-white/60" />
        <div className="absolute top-0 left-[9px] w-0.5 h-5 bg-white/60" />
      </div>

      {/* HUD */}
      <div className="game-overlay flex justify-between items-start p-5">
        {/* Top-left: stats */}
        <div className="pointer-events-auto space-y-2">
          <div className="instruction">
            <div className="text-[#8a8aa0] text-[10px] tracking-widest">STAGE</div>
            <div className="text-[#00ffcc] font-bold">{props.config.mapTitle}</div>
          </div>
          {stats && (
            <div className="instruction">
              <div className="flex gap-4 text-xs">
                <div><span className="text-[#8a8aa0]">SCORE</span> <span className="text-[#ffcc00] font-bold">{stats.score}</span></div>
                <div><span className="text-[#8a8aa0]">KILLS</span> <span className="text-[#ff3366] font-bold">{stats.kills}</span></div>
                <div><span className="text-[#8a8aa0]">TIME</span> <span className="text-white font-bold">{formatTime(stats.elapsed)}</span></div>
              </div>
              {stats.hasKey && <div className="text-[#ff00ff] font-bold mt-1">🔑 KEY</div>}
              {stats.powerup && (
                <div className="text-[#00ccff] font-bold mt-1">
                  ⚡ {stats.powerup.toUpperCase()} ({Math.ceil(stats.powerupTime)}s)
                </div>
              )}
            </div>
          )}
        </div>

        {/* Top-right: minimap + bars + buttons */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          {props.config.settings.minimapEnabled && (
            <canvas ref={miniRef} width={160} height={120}
                    className="border border-white/10 bg-black/40 rounded"
                    style={{ boxShadow: '0 0 10px rgba(0,255,204,0.1)' }} />
          )}
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono-game text-[#8a8aa0]">HP</span>
            <div className="hud-bar">
              <div className="hud-bar-fill"
                   style={{
                     width: `${hpPct}%`,
                     background: hpPct > 50 ? '#00ffcc' : hpPct > 25 ? '#ffcc00' : '#ff3333',
                     boxShadow: `0 0 8px ${hpPct > 50 ? '#00ffcc' : hpPct > 25 ? '#ffcc00' : '#ff3333'}`,
                   }} />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono-game text-[#8a8aa0]">AM</span>
            <div className="hud-bar">
              <div className="hud-bar-fill"
                   style={{
                     width: `${ammoPct}%`,
                     background: ammoPct > 25 ? '#ff9900' : '#ff3333',
                     boxShadow: `0 0 8px ${ammoPct > 25 ? '#ff9900' : '#ff3333'}`,
                   }} />
            </div>
          </div>
          <div className="flex gap-1 mt-1">
            <button onClick={toggleFullscreen} className="btn-exit btn-fs">⛶</button>
            <button onClick={exitGame} className="btn-exit">ABORT</button>
          </div>
        </div>
      </div>

      {/* Mobile controls */}
      <div className="absolute bottom-6 left-0 right-0 px-6 hidden justify-between items-end z-10 pointer-events-none mobile-controls">
        <div ref={joyLRef} className="joystick-base pointer-events-auto">
          <div ref={stickLRef} className="joystick-stick" />
        </div>
        <div className="flex flex-col items-center gap-2 pointer-events-none">
          <div className="flex gap-3 pointer-events-auto">
            <button
              onTouchStart={(e) => { e.preventDefault(); engineRef.current?.shoot(); }}
              className="w-16 h-16 rounded-full bg-white/20 border-2 border-white/40 text-white text-xs font-bold flex items-center justify-center backdrop-blur"
            >사격</button>
            <button
              onTouchStart={(e) => { e.preventDefault(); engineRef.current?.startReload(); }}
              className="w-16 h-16 rounded-full bg-white/20 border-2 border-white/40 text-white text-xs font-bold flex items-center justify-center backdrop-blur"
            >장전</button>
          </div>
          <div ref={joyRRef} className="joystick-base pointer-events-auto">
            <div ref={stickRRef} className="joystick-stick" />
          </div>
        </div>
      </div>

      {/* End state overlays */}
      {endState && endState.type === 'lose' && (
        <div className="absolute inset-0 bg-black/85 flex items-center justify-center z-20">
          <div className="text-center p-8 border-2 border-[#ff3333] rounded-lg bg-black max-w-md">
            <h1 className="text-5xl font-black text-[#ff3333] mb-4" style={{ textShadow: '0 0 30px rgba(255,0,0,0.6)' }}>YOU DIED</h1>
            <div className="grid grid-cols-3 gap-4 my-6 font-mono-game text-sm">
              <div><div className="text-[#8a8aa0] text-xs">SCORE</div><div className="text-[#ffcc00] text-2xl font-bold">{endState.score}</div></div>
              <div><div className="text-[#8a8aa0] text-xs">KILLS</div><div className="text-[#ff3366] text-2xl font-bold">{endState.kills}</div></div>
              <div><div className="text-[#8a8aa0] text-xs">TIME</div><div className="text-white text-2xl font-bold">{formatTime(endState.time)}</div></div>
            </div>
            <EndLeaderboard
              leaderboard={leaderboard}
              playerName={playerName}
              setPlayerName={setPlayerName}
              onSubmit={submitAndReturn}
              submitted={scoreSubmitted}
            />
            <div className="flex gap-2 mt-4">
              <button onClick={() => window.location.reload()} className="btn btn-primary flex-1">다시 시도</button>
              <button onClick={exitGame} className="btn btn-ghost flex-1">메뉴로</button>
            </div>
          </div>
        </div>
      )}

      {endState && endState.type === 'win' && (
        <div className="absolute inset-0 bg-black/85 flex items-center justify-center z-20">
          <div className="text-center p-8 border-2 border-[#ffd700] rounded-lg bg-black max-w-md">
            <h1 className="text-5xl font-black mb-4" style={{ color: '#ffd700', textShadow: '0 0 30px rgba(255,215,0,0.6)' }}>STAGE CLEAR!</h1>
            <div className="grid grid-cols-3 gap-4 my-6 font-mono-game text-sm">
              <div><div className="text-[#8a8aa0] text-xs">SCORE</div><div className="text-[#ffcc00] text-2xl font-bold">{endState.score}</div></div>
              <div><div className="text-[#8a8aa0] text-xs">KILLS</div><div className="text-[#ff3366] text-2xl font-bold">{endState.kills}</div></div>
              <div><div className="text-[#8a8aa0] text-xs">TIME</div><div className="text-white text-2xl font-bold">{formatTime(endState.time)}</div></div>
            </div>
            <EndLeaderboard
              leaderboard={leaderboard}
              playerName={playerName}
              setPlayerName={setPlayerName}
              onSubmit={submitAndReturn}
              submitted={scoreSubmitted}
            />
            <div className="flex gap-2 mt-4">
              <button onClick={exitGame} className="btn btn-primary flex-1">계속</button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        .instruction {
          background: rgba(15, 15, 20, 0.7);
          padding: 8px 12px; border-radius: 4px;
          border: 1px solid rgba(255, 255, 255, 0.08);
          backdrop-filter: blur(4px);
          font-family: ui-monospace, monospace;
        }
        .btn-exit {
          background: transparent; color: #ff3333;
          border: 1px solid #ff3333; padding: 4px 10px; border-radius: 3px;
          font-size: 11px; cursor: pointer; font-family: ui-monospace, monospace;
          transition: all 0.2s;
        }
        .btn-exit:hover { background: rgba(255,51,51,0.2); box-shadow: 0 0 8px rgba(255,51,51,0.5); }
        .btn-fs { color: #2196F3; border-color: #2196F3; }
        .btn-fs:hover { background: rgba(33,150,243,0.2); box-shadow: 0 0 8px rgba(33,150,243,0.5); }
        @media (pointer: coarse) {
          .mobile-controls { display: flex !important; }
        }
      `}</style>
    </div>
  );
}

function EndLeaderboard({ leaderboard, playerName, setPlayerName, onSubmit, submitted }: {
  leaderboard: LeaderboardEntry[];
  playerName: string;
  setPlayerName: (n: string) => void;
  onSubmit: () => void;
  submitted: boolean;
}) {
  return (
    <div className="text-left">
      <div className="text-[10px] tracking-widest text-[#8a8aa0] font-mono-game mb-2">LEADERBOARD</div>
      {!submitted ? (
        <div className="flex gap-2 mb-3">
          <input
            type="text"
            value={playerName}
            onChange={(e) => { setPlayerName(e.target.value); localStorage.setItem('raycast_player', e.target.value); }}
            placeholder="YOUR NAME"
            maxLength={12}
            className="flex-1 font-mono-game"
          />
          <button onClick={onSubmit} className="btn btn-primary">점수 제출</button>
        </div>
      ) : (
        <div className="text-xs text-[#00ffcc] font-mono-game mb-3">✔ 점수가 제출되었습니다</div>
      )}
      <div className="max-h-40 overflow-y-auto space-y-1">
        {leaderboard.length === 0 ? (
          <div className="text-xs text-[#8a8aa0] font-mono-game">아직 기록이 없습니다. 첫 번째 주자가 되세요!</div>
        ) : (
          leaderboard.map((s, i) => (
            <div key={i} className="flex items-center justify-between text-xs font-mono-game py-1 border-b border-[#1d1d28]">
              <div className="flex items-center gap-2">
                <span className="text-[#8a8aa0] w-5">#{i + 1}</span>
                <span className="text-white">{s.player_name}</span>
              </div>
              <span className="text-[#00ffcc]">{s.score}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function formatTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
}
