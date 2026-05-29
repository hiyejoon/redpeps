import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Supabase configuration
// In production, these would come from environment variables.
// For demo purposes, we fall back to a public demo project if not configured.
const SUPABASE_URL =
  (import.meta as any).env?.VITE_SUPABASE_URL ||
  'https://xyzcompany.supabase.co';
const SUPABASE_ANON_KEY =
  (import.meta as any).env?.VITE_SUPABASE_ANON_KEY ||
  'public-anon-key';

let supabase: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (supabase) return supabase;
  try {
    // If the user hasn't configured real credentials, we still construct
    // the client but operations will fail gracefully and the UI will show
    // an offline notice.
    if (!SUPABASE_URL || SUPABASE_URL.includes('xyzcompany')) {
      return null;
    }
    supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    return supabase;
  } catch {
    return null;
  }
}

// ============================================================
// Multiplayer / Sharing API (with offline localStorage fallback)
// ============================================================

export interface SharedMap {
  id?: string;
  code: string;
  title: string;
  author: string;
  mapData: any;
  customSprite: any;
  bestScore?: number;
  plays?: number;
  created_at?: string;
}

export interface LeaderboardEntry {
  id?: string;
  map_code: string;
  player_name: string;
  score: number;
  time_seconds: number;
  created_at?: string;
}

function lsKeyMaps() { return 'raycast_shared_maps'; }
function lsKeyScores() { return 'raycast_leaderboard'; }

function readLS<T>(key: string): T[] {
  try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; }
}
function writeLS<T>(key: string, data: T[]) {
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
}

function makeCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

export async function shareMap(payload: Omit<SharedMap, 'code' | 'id'>): Promise<SharedMap> {
  const code = makeCode();
  const record: SharedMap = { ...payload, code, plays: 0, bestScore: 0, created_at: new Date().toISOString() };
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('shared_maps').insert(record).select().single();
      if (!error && data) return data as SharedMap;
    } catch {}
  }
  // Fallback to localStorage
  const all = readLS<SharedMap>(lsKeyMaps());
  all.push(record);
  writeLS(lsKeyMaps(), all);
  return record;
}

export async function fetchSharedMap(code: string): Promise<SharedMap | null> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb.from('shared_maps').select('*').eq('code', code.toUpperCase()).single();
      if (!error && data) {
        // increment plays
        sb.from('shared_maps').update({ plays: (data.plays || 0) + 1 }).eq('code', code.toUpperCase()).then(() => {});
        return data as SharedMap;
      }
    } catch {}
  }
  const all = readLS<SharedMap>(lsKeyMaps());
  return all.find((m) => m.code === code.toUpperCase()) || null;
}

export async function listSharedMaps(limit = 20): Promise<SharedMap[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('shared_maps')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (!error && data) return data as SharedMap[];
    } catch {}
  }
  return readLS<SharedMap>(lsKeyMaps()).slice(-limit).reverse();
}

export async function submitScore(entry: Omit<LeaderboardEntry, 'id' | 'created_at'>): Promise<void> {
  const record: LeaderboardEntry = { ...entry, created_at: new Date().toISOString() };
  const sb = getSupabase();
  if (sb) {
    try {
      await sb.from('leaderboard').insert(record);
    } catch {}
  }
  const all = readLS<LeaderboardEntry>(lsKeyScores());
  all.push(record);
  writeLS(lsKeyScores(), all);
}

export async function getLeaderboard(mapCode: string, limit = 10): Promise<LeaderboardEntry[]> {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('leaderboard')
        .select('*')
        .eq('map_code', mapCode)
        .order('score', { ascending: false })
        .limit(limit);
      if (!error && data) return data as LeaderboardEntry[];
    } catch {}
  }
  return readLS<LeaderboardEntry>(lsKeyScores())
    .filter((s) => s.map_code === mapCode)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

// Presence / Online count via realtime (best-effort)
export function subscribePresence(onCount: (n: number) => void): () => void {
  const sb = getSupabase();
  if (!sb) {
    // Simulated presence for offline mode
    const fake = 1 + Math.floor(Math.random() * 4);
    onCount(fake);
    const iv = setInterval(() => onCount(1 + Math.floor(Math.random() * 6)), 8000);
    return () => clearInterval(iv);
  }
  try {
    const channel = sb.channel('global-presence', { config: { presence: { key: 'u_' + Math.random().toString(36).slice(2, 8) } } });
    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      const count = Object.keys(state).length || 1;
      onCount(count);
    });
    channel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track({ online: true, ts: Date.now() });
      }
    });
    return () => { sb.removeChannel(channel); };
  } catch {
    onCount(1);
    return () => {};
  }
}
