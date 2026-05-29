// Preset high-quality maps. Each cell: { wall, entity, sign }
// wall: 0 empty, 1-6 colored walls
// entity: 'player' | 'health' | 'ammo' | 'treasure' | 'exit' | 'key' | 'powerup' |
//         { type: 'melee'|'ranged', move: 'active'|'static', hp?: number, boss?: boolean }

export const COLS = 20;
export const ROWS = 15;

export type CellEntity =
  | null
  | 'player'
  | 'health'
  | 'ammo'
  | 'treasure'
  | 'exit'
  | 'key'
  | 'powerup'
  | { type: 'melee' | 'ranged'; move: 'active' | 'static'; hp?: number; boss?: boolean };

export interface CellData {
  wall: number;
  entity: CellEntity;
  sign: string | null;
}

export type MapData = CellData[][];

export interface PresetMap {
  id: string;
  name: string;
  description: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | 'NIGHTMARE';
  tags: string[];
  author: string;
  fogDistance: number;
  mapData: MapData;
}

// ============================================================
// Helper to build a map from a compact string layout.
// Legend:
//   .  = empty
//   1..6 = wall type
//   P = player start
//   H = health
//   A = ammo
//   T = treasure
//   X = exit
//   K = key
//   U = powerup
//   M = melee active enemy
//   m = melee static enemy
//   R = ranged active enemy
//   r = ranged static enemy (turret)
//   B = boss (ranged, high HP)
// ============================================================

function buildMap(layout: string[]): MapData {
  const data: MapData = [];
  for (let y = 0; y < ROWS; y++) {
    const row: CellData[] = [];
    const line = layout[y] || '';
    for (let x = 0; x < COLS; x++) {
      const ch = line[x] || '.';
      const cell: CellData = { wall: 0, entity: null, sign: null };
      switch (ch) {
        case '.': break;
        case '1': case '2': case '3': case '4': case '5': case '6':
          cell.wall = parseInt(ch, 10); break;
        case 'P': cell.entity = 'player'; break;
        case 'H': cell.entity = 'health'; break;
        case 'A': cell.entity = 'ammo'; break;
        case 'T': cell.entity = 'treasure'; break;
        case 'X': cell.entity = 'exit'; break;
        case 'K': cell.entity = 'key'; break;
        case 'U': cell.entity = 'powerup'; break;
        case 'M': cell.entity = { type: 'melee', move: 'active' }; break;
        case 'm': cell.entity = { type: 'melee', move: 'static' }; break;
        case 'R': cell.entity = { type: 'ranged', move: 'active' }; break;
        case 'r': cell.entity = { type: 'ranged', move: 'static' }; break;
        case 'B': cell.entity = { type: 'ranged', move: 'active', hp: 80, boss: true }; break;
      }
      row.push(cell);
    }
    data.push(row);
  }
  return data;
}

// ============================================================
// 1. TRAINING GROUNDS — introductory level
// ============================================================
const trainingLayout = [
  '11111111111111111111',
  '1..................1',
  '1.P.....H..........1',
  '1......11111.......1',
  '1......1...1.......1',
  '1..T...1.A.1..M....1',
  '1......1...1.......1',
  '1......11.11.......1',
  '1..................1',
  '1....2222...R......1',
  '1....2..2..........1',
  '1....2T.2...m......1',
  '1....2..2.......X..1',
  '1....2222..........1',
  '11111111111111111111',
];

// ============================================================
// 2. CRIMSON MAZE — twisty corridors, lots of enemies
// ============================================================
const mazeLayout = [
  '22222222222222222222',
  '2P.....2........T.2',
  '2.222..2.22222.2222',
  '2.2....2.2.....H..2',
  '2.2.2222.2.22222..2',
  '2.2.2A...2.2......2',
  '2.2.2.2222.2.2222.2',
  '2...2.2M...2.2..R.2',
  '22222.2.2222.2.2..2',
  '2.....2.2....2.2..2',
  '2.22222.2.2222.2222',
  '2.2.....2.2..A....2',
  '2.2.22222.2.2222..2',
  '2.T.......2.....X.2',
  '22222222222222222222',
];

// ============================================================
// 3. DEMON ARENA — open boss-fight arena
// ============================================================
const arenaLayout = [
  '33333333333333333333',
  '3..................3',
  '3..3333......3333..3',
  '3..3.H3......3A.3..3',
  '3..3333......3333..3',
  '3..................3',
  '3......r....r......3',
  '3.........B........3',
  '3......r....r......3',
  '3..................3',
  '3..3333......3333..3',
  '3..3.A3......3H.3..3',
  '3..3333......3333..3',
  '3.P................X',
  '33333333333333333333',
];

// ============================================================
// 4. TREASURE TEMPLE — exploration with keys and riches
// ============================================================
const templeLayout = [
  '55555555555555555555',
  '5P....5T....5.....5',
  '5.55..5.55..5.555.5',
  '5.5....H....5.5...5',
  '5.5.5555.55.5.5.T.5',
  '5.5.5A.5..5...5...5',
  '5...5..5.M.55.5.555',
  '5.555..5....5.5...5',
  '5.5T...555..5.5.R.5',
  '5.5.555.5...5.5...5',
  '5.5.5...5.555.555.5',
  '5...5.555.5A....K.5',
  '5.555.....5.5555..5',
  '5.U.....R.........X',
  '55555555555555555555',
];

// ============================================================
// 5. NIGHTMARE CORRIDOR — hard linear gauntlet
// ============================================================
const nightmareLayout = [
  '66666666666666666666',
  '6P...6......6.....T6',
  '6.66.6.RR.R.6.6666.6',
  '6.H6.6......6.6..H.6',
  '6.66.666666.6.6.66.6',
  '6....6A.....6.6.6..6',
  '6666.6.666666.6.6..6',
  '6....6.6B.....6.6.66',
  '6.6666.6.666666.6..6',
  '6.6....M.6....A.6..6',
  '6.6.6666.6.6666.66.6',
  '6.6.6T...6.6....R.6',
  '6.6.6.6666.6.6666.6',
  '6.H...R.........X..6',
  '66666666666666666666',
];

export const PRESETS: PresetMap[] = [
  {
    id: 'training',
    name: 'TRAINING GROUNDS',
    description: '신병 교육장. 기본 조작을 익히고 첫 전투를 경험하세요.',
    difficulty: 'EASY',
    tags: ['튜토리얼', '실내', '초보'],
    author: 'SYSTEM',
    fogDistance: 14,
    mapData: buildMap(trainingLayout),
  },
  {
    id: 'maze',
    name: 'CRIMSON MAZE',
    description: '핏빛 미로. 출구를 찾아 탈출하라. 적이 사방에서 온다.',
    difficulty: 'MEDIUM',
    tags: ['미로', '탐험', '전투'],
    author: 'SYSTEM',
    fogDistance: 8,
    mapData: buildMap(mazeLayout),
  },
  {
    id: 'arena',
    name: 'DEMON ARENA',
    description: '악마의 원형 투기장. 중앙의 보스를 처치하고 출구로 향하라.',
    difficulty: 'HARD',
    tags: ['보스', '아레나', '보스전'],
    author: 'SYSTEM',
    fogDistance: 16,
    mapData: buildMap(arenaLayout),
  },
  {
    id: 'temple',
    name: 'TREASURE TEMPLE',
    description: '고대 황금 사원. 보물을 챙기고 열쇠를 찾아 깊은 곳으로.',
    difficulty: 'MEDIUM',
    tags: ['보물', '탐험', '사원'],
    author: 'SYSTEM',
    fogDistance: 10,
    mapData: buildMap(templeLayout),
  },
  {
    id: 'nightmare',
    name: 'NIGHTMARE CORRIDOR',
    description: '지옥의 회랑. 살아서 돌아올 수 있는 자는 거의 없다.',
    difficulty: 'NIGHTMARE',
    tags: ['하드코어', '선형', '악몽'],
    author: 'SYSTEM',
    fogDistance: 6,
    mapData: buildMap(nightmareLayout),
  },
];

export function emptyMapData(): MapData {
  const data: MapData = [];
  for (let y = 0; y < ROWS; y++) {
    const row: CellData[] = [];
    for (let x = 0; x < COLS; x++) {
      const isEdge = y === 0 || y === ROWS - 1 || x === 0 || x === COLS - 1;
      row.push({ wall: isEdge ? 1 : 0, entity: null, sign: null });
    }
    data.push(row);
  }
  // Place default player at center
  data[Math.floor(ROWS / 2)][Math.floor(COLS / 2)].entity = 'player';
  return data;
}

export function cloneMap(m: MapData): MapData {
  return m.map((row) => row.map((c) => ({ ...c, entity: (c.entity && typeof c.entity === 'object') ? { ...c.entity } : c.entity })));
}
