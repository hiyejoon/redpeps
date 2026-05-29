// ============================================================
// Raycasting FPS Game Engine
// TypeScript port + extensions (ammo, keys, powerups, boss, dash, timer)
// ============================================================

import type { MapData, CellData, CellEntity } from '../data/presets';
import { COLS, ROWS } from '../data/presets';

export interface GameSettings {
  moveSpeed: number;
  rotSpeed: number;
  maxHealth: number;
  maxAmmo: number;
  fov: number;
  fogEnabled: boolean;
  fogDistance: number;
  minimapEnabled: boolean;
  resPercent: number;
  customSprite?: number[][] | null; // 32x32 rgb or null
}

export interface EnemyObj {
  x: number;
  y: number;
  type: 'melee' | 'ranged';
  movement: 'active' | 'static';
  alive: boolean;
  cooldown: number;
  hp: number;
  maxHp: number;
  boss?: boolean;
  hitFlash: number;
}

export interface ProjectileObj {
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  speed: number;
  active: boolean;
  fromPlayer?: boolean;
  dmg?: number;
}

export interface ItemObj {
  x: number;
  y: number;
  type: string;
  text?: string;
  active: boolean;
  bob?: number;
}

export interface GameStats {
  health: number;
  maxHealth: number;
  ammo: number;
  maxAmmo: number;
  score: number;
  kills: number;
  elapsed: number;
  hasKey: boolean;
  powerup?: 'invincible' | 'speed' | 'damage' | null;
  powerupTime: number;
  isReloading: boolean;
  reloadProgress: number;
}

export type GameEvent =
  | { type: 'win'; score: number; time: number; kills: number }
  | { type: 'lose'; score: number; time: number; kills: number }
  | { type: 'pickup'; item: string }
  | { type: 'kill'; boss: boolean }
  | { type: 'hit' };

export interface EngineCallbacks {
  onStatsChange?: (stats: GameStats) => void;
  onEvent?: (evt: GameEvent) => void;
}

const DEFAULT_COLORS: Record<number, { r: number; g: number; b: number }> = {
  1: { r: 150, g: 0, b: 0 },
  2: { r: 0, g: 150, b: 0 },
  3: { r: 0, g: 0, b: 150 },
  4: { r: 150, g: 150, b: 150 },
  5: { r: 150, g: 150, b: 0 },
  6: { r: 75, g: 0, b: 130 },
};

export class GameEngine {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  minimap: HTMLCanvasElement | null = null;
  mctx: CanvasRenderingContext2D | null = null;

  settings: GameSettings;
  callbacks: EngineCallbacks;

  map: number[][] = [];
  enemies: EnemyObj[] = [];
  projectiles: ProjectileObj[] = [];
  items: ItemObj[] = [];
  signs: Record<string, string> = {};
  signTextures: Record<string, any> = {};

  player = {
    x: 0, y: 0,
    dirX: 1, dirY: 0,
    planeX: 0, planeY: 0.66,
    moveSpeed: 5, rotSpeed: 3,
    weaponBob: 0, isShooting: false, shootTimer: 0,
    health: 100, maxHealth: 100,
    ammo: 10, maxAmmo: 10,
    isReloading: false, reloadTimer: 0,
    dashTimer: 0, dashCooldown: 0,
    invincibleTimer: 0,
    damageBoost: 1,
  };

  screenWidth = 640;
  screenHeight = 480;
  ZBuffer: Float32Array = new Float32Array(640);

  keys = {
    forward: false, backward: false,
    strafeLeft: false, strafeRight: false,
    rotLeft: false, rotRight: false,
    dash: false,
  };

  joyLeft = { active: false, x: 0, y: 0 };
  joyRight = { active: false, x: 0, y: 0 };

  running = false;
  lastTime = 0;
  elapsed = 0;
  score = 0;
  kills = 0;
  hasKey = false;
  powerup: 'invincible' | 'speed' | 'damage' | null = null;
  powerupTime = 0;
  rafId = 0;

  audioCtx: AudioContext | null = null;

  private _kd: ((e: KeyboardEvent) => void) | null = null;
  private _ku: ((e: KeyboardEvent) => void) | null = null;
  private _md: ((e: MouseEvent) => void) | null = null;

  constructor(canvas: HTMLCanvasElement, minimap: HTMLCanvasElement | null, settings: GameSettings, callbacks: EngineCallbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.minimap = minimap;
    if (minimap) this.mctx = minimap.getContext('2d')!;
    this.settings = settings;
    this.callbacks = callbacks;

    this.applySettings();
    this.bindInput();
  }

  applySettings() {
    const s = this.settings;
    this.player.moveSpeed = s.moveSpeed;
    this.player.rotSpeed = s.rotSpeed;
    this.player.maxHealth = s.maxHealth;
    this.player.maxAmmo = s.maxAmmo;

    const newW = Math.max(64, Math.floor(640 * (s.resPercent / 100)));
    const newH = Math.max(48, Math.floor(480 * (s.resPercent / 100)));
    if (newW !== this.screenWidth || newH !== this.screenHeight) {
      this.screenWidth = newW;
      this.screenHeight = newH;
      this.canvas.width = newW;
      this.canvas.height = newH;
      this.ZBuffer = new Float32Array(newW);
    }
    this.player.planeY = Math.tan(((s.fov / 2) * Math.PI) / 180);
  }

  bindInput() {
    this._kd = (e: KeyboardEvent) => {
      if (!this.running) return;
      const code = e.code;
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyR', 'ShiftLeft'].includes(code)) e.preventDefault();
      if (code === 'KeyW') this.keys.forward = true;
      if (code === 'KeyS') this.keys.backward = true;
      if (code === 'KeyA') this.keys.strafeLeft = true;
      if (code === 'KeyD') this.keys.strafeRight = true;
      if (code === 'ArrowLeft') this.keys.rotLeft = true;
      if (code === 'ArrowRight') this.keys.rotRight = true;
      if (code === 'Space') this.shoot();
      if (code === 'KeyR') this.startReload();
      if (code === 'ShiftLeft' || code === 'ShiftRight') this.dash();
    };
    this._ku = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'KeyW') this.keys.forward = false;
      if (code === 'KeyS') this.keys.backward = false;
      if (code === 'KeyA') this.keys.strafeLeft = false;
      if (code === 'KeyD') this.keys.strafeRight = false;
      if (code === 'ArrowLeft') this.keys.rotLeft = false;
      if (code === 'ArrowRight') this.keys.rotRight = false;
    };
    this._md = () => { if (this.running && this.player.health > 0) this.shoot(); };

    window.addEventListener('keydown', this._kd);
    window.addEventListener('keyup', this._ku);
    this.canvas.addEventListener('mousedown', this._md);
  }

  unbindInput() {
    if (this._kd) window.removeEventListener('keydown', this._kd);
    if (this._ku) window.removeEventListener('keyup', this._ku);
    if (this._md) this.canvas.removeEventListener('mousedown', this._md);
  }

  loadMap(mapData: MapData) {
    this.map = [];
    this.enemies = [];
    this.projectiles = [];
    this.items = [];
    this.signs = {};
    this.signTextures = {};
    this.score = 0;
    this.kills = 0;
    this.elapsed = 0;
    this.hasKey = false;
    this.powerup = null;
    this.powerupTime = 0;

    let foundPlayer = false;
    for (let y = 0; y < ROWS; y++) {
      const row: number[] = [];
      for (let x = 0; x < COLS; x++) {
        const cell: CellData = mapData[y]?.[x] || { wall: 0, entity: null, sign: null };
        row.push(cell.wall);
        const e = cell.entity as CellEntity;
        if (e === 'player') {
          this.player.x = x + 0.5; this.player.y = y + 0.5; foundPlayer = true;
        } else if (e && typeof e === 'object') {
          const enemyHp = e.hp || (e.boss ? 80 : 20);
          this.enemies.push({
            x: x + 0.5, y: y + 0.5,
            type: e.type, movement: e.move, alive: true,
            cooldown: 0, hp: enemyHp, maxHp: enemyHp,
            boss: e.boss || false, hitFlash: 0,
          });
        } else if (typeof e === 'string' && ['health', 'ammo', 'treasure', 'exit', 'key', 'powerup'].includes(e)) {
          this.items.push({ x: x + 0.5, y: y + 0.5, type: e, active: true, bob: Math.random() * Math.PI * 2 });
        }
        if (cell.sign) {
          this.signs[`${y},${x}`] = cell.sign;
          if (!this.signTextures[cell.sign]) this.signTextures[cell.sign] = this.createSignTexture(cell.sign);
          if (cell.wall === 0) this.items.push({ x: x + 0.5, y: y + 0.5, type: 'sign', text: cell.sign, active: true });
        }
      }
      this.map.push(row);
    }

    if (!foundPlayer) {
      // fallback
      for (let y = 1; y < ROWS - 1; y++) {
        for (let x = 1; x < COLS - 1; x++) {
          if (this.map[y][x] === 0) {
            this.player.x = x + 0.5; this.player.y = y + 0.5;
            y = ROWS; break;
          }
        }
      }
    }
  }

  createSignTexture(text: string) {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const cx = c.getContext('2d')!;
    cx.fillStyle = '#8B4513'; cx.fillRect(2, 16, 60, 32);
    cx.strokeStyle = '#5c2e0b'; cx.lineWidth = 2; cx.strokeRect(2, 16, 60, 32);
    cx.fillStyle = 'white'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    let fs = 14;
    cx.font = `bold ${fs}px sans-serif`;
    while (cx.measureText(text).width > 56 && fs > 8) { fs--; cx.font = `bold ${fs}px sans-serif`; }
    cx.fillText(text, 32, 32);
    const img = cx.getImageData(0, 0, 64, 64).data;
    const tex: any = Array(64).fill(0).map(() => Array(64).fill(null));
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const i = (y * 64 + x) * 4;
        if (img[i + 3] > 50) tex[y][x] = { r: img[i], g: img[i + 1], b: img[i + 2] };
      }
    }
    return tex;
  }

  // ---- Sound ----
  playSound(type: string) {
    try {
      if (!this.audioCtx) {
        const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (AC) this.audioCtx = new AC();
      }
      if (!this.audioCtx) return;
      if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.connect(gain); gain.connect(this.audioCtx.destination);
      const t = this.audioCtx.currentTime;
      switch (type) {
        case 'shoot':
          osc.type = 'square'; osc.frequency.setValueAtTime(150, t);
          osc.frequency.exponentialRampToValueAtTime(40, t + 0.1);
          gain.gain.setValueAtTime(0.3, t); gain.gain.exponentialRampToValueAtTime(0.01, t + 0.1);
          osc.start(); osc.stop(t + 0.1); break;
        case 'hit':
          osc.type = 'sawtooth'; osc.frequency.setValueAtTime(100, t);
          osc.frequency.exponentialRampToValueAtTime(20, t + 0.2);
          gain.gain.setValueAtTime(0.4, t); gain.gain.exponentialRampToValueAtTime(0.01, t + 0.2);
          osc.start(); osc.stop(t + 0.2); break;
        case 'pickup':
          osc.type = 'sine'; osc.frequency.setValueAtTime(600, t);
          osc.frequency.setValueAtTime(800, t + 0.1);
          gain.gain.setValueAtTime(0.2, t); gain.gain.linearRampToValueAtTime(0, t + 0.2);
          osc.start(); osc.stop(t + 0.2); break;
        case 'win':
          osc.type = 'sine'; osc.frequency.setValueAtTime(400, t);
          osc.frequency.setValueAtTime(600, t + 0.2);
          osc.frequency.setValueAtTime(800, t + 0.4);
          gain.gain.setValueAtTime(0.3, t); gain.gain.linearRampToValueAtTime(0, t + 0.8);
          osc.start(); osc.stop(t + 0.8); break;
        case 'dryfire':
          osc.type = 'triangle'; osc.frequency.setValueAtTime(300, t);
          gain.gain.setValueAtTime(0.15, t); gain.gain.linearRampToValueAtTime(0, t + 0.05);
          osc.start(); osc.stop(t + 0.05); break;
        case 'reload_start':
          osc.type = 'triangle'; osc.frequency.setValueAtTime(100, t);
          osc.frequency.linearRampToValueAtTime(200, t + 0.1);
          gain.gain.setValueAtTime(0.2, t); gain.gain.linearRampToValueAtTime(0, t + 0.2);
          osc.start(); osc.stop(t + 0.25); break;
        case 'reload_end':
          osc.type = 'square'; osc.frequency.setValueAtTime(250, t);
          osc.frequency.setValueAtTime(400, t + 0.08);
          gain.gain.setValueAtTime(0.2, t); gain.gain.linearRampToValueAtTime(0, t + 0.25);
          osc.start(); osc.stop(t + 0.25); break;
        case 'dash':
          osc.type = 'sine'; osc.frequency.setValueAtTime(200, t);
          osc.frequency.exponentialRampToValueAtTime(800, t + 0.1);
          gain.gain.setValueAtTime(0.15, t); gain.gain.exponentialRampToValueAtTime(0.01, t + 0.12);
          osc.start(); osc.stop(t + 0.12); break;
        case 'powerup':
          osc.type = 'sine'; osc.frequency.setValueAtTime(400, t);
          osc.frequency.setValueAtTime(800, t + 0.1);
          osc.frequency.setValueAtTime(1200, t + 0.2);
          gain.gain.setValueAtTime(0.25, t); gain.gain.linearRampToValueAtTime(0, t + 0.3);
          osc.start(); osc.stop(t + 0.3); break;
      }
    } catch {}
  }

  // ---- Actions ----
  shoot() {
    if (this.player.health <= 0 || !this.running) return;
    if (this.player.isReloading) return;
    if (this.player.ammo <= 0) {
      this.playSound('dryfire');
      this.startReload();
      return;
    }
    if (this.player.isShooting) return;
    this.player.isShooting = true;
    this.player.shootTimer = 0.12;
    this.player.ammo--;
    this.playSound('shoot');

    const dmg = 10 * this.player.damageBoost;
    let hitEnemy: EnemyObj | null = null, closest = Infinity;
    const cx = Math.floor(this.screenWidth / 2);
    for (const en of this.enemies) {
      if (!en.alive) continue;
      const sx = en.x - this.player.x, sy = en.y - this.player.y;
      const invDet = 1.0 / (this.player.planeX * this.player.dirY - this.player.dirX * this.player.planeY);
      const tX = invDet * (this.player.dirY * sx - this.player.dirX * sy);
      const tY = invDet * (-this.player.planeY * sx + this.player.planeX * sy);
      if (tY > 0 && tY < this.ZBuffer[cx]) {
        const sW = Math.abs(Math.floor(this.screenHeight / tY));
        const sX = Math.floor((this.screenWidth / 2) * (1 + tX / tY));
        const dS = Math.floor(-sW / 2 + sX), dE = Math.floor(sW / 2 + sX);
        if (cx >= dS && cx <= dE && tY < closest) { closest = tY; hitEnemy = en; }
      }
    }
    if (hitEnemy) {
      hitEnemy.hp -= dmg;
      hitEnemy.hitFlash = 0.15;
      this.playSound('hit');
      this.callbacks.onEvent?.({ type: 'hit' });
      if (hitEnemy.hp <= 0) {
        hitEnemy.alive = false;
        this.kills++;
        this.score += hitEnemy.boss ? 1000 : 100;
        this.callbacks.onEvent?.({ type: 'kill', boss: !!hitEnemy.boss });
      }
    }
  }

  startReload() {
    if (this.player.isReloading || this.player.health <= 0) return;
    if (this.player.ammo === this.player.maxAmmo) return;
    this.player.isReloading = true;
    this.player.reloadTimer = 1.5;
    this.playSound('reload_start');
  }

  dash() {
    if (this.player.dashCooldown > 0 || this.player.health <= 0) return;
    this.player.dashTimer = 0.18;
    this.player.dashCooldown = 1.2;
    this.playSound('dash');
  }

  // ---- Game flow ----
  start() {
    this.running = true;
    this.player.health = this.player.maxHealth;
    this.player.ammo = this.player.maxAmmo;
    this.player.isReloading = false;
    this.player.reloadTimer = 0;
    this.player.dashTimer = 0;
    this.player.dashCooldown = 0;
    this.player.dirX = 1; this.player.dirY = 0;
    this.player.planeX = 0;
    this.player.planeY = Math.tan(((this.settings.fov / 2) * Math.PI) / 180);
    this.lastTime = performance.now();
    this.tick(performance.now());
    this.emitStats();
  }

  stop() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
  }

  destroy() {
    this.stop();
    this.unbindInput();
  }

  takeDamage(amt: number) {
    if (this.player.health <= 0) return;
    if (this.player.invincibleTimer > 0 || this.powerup === 'invincible') return;
    this.player.health -= amt;
    this.playSound('hit');
    if (this.player.health <= 0) {
      this.player.health = 0;
      this.running = false;
      this.callbacks.onEvent?.({ type: 'lose', score: this.score, time: this.elapsed, kills: this.kills });
    }
    this.emitStats();
  }

  emitStats() {
    this.callbacks.onStatsChange?.({
      health: this.player.health,
      maxHealth: this.player.maxHealth,
      ammo: this.player.ammo,
      maxAmmo: this.player.maxAmmo,
      score: this.score,
      kills: this.kills,
      elapsed: this.elapsed,
      hasKey: this.hasKey,
      powerup: this.powerup,
      powerupTime: this.powerupTime,
      isReloading: this.player.isReloading,
      reloadProgress: this.player.isReloading ? 1 - this.player.reloadTimer / 1.5 : 0,
    });
  }

  lineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
    const dx = x2 - x1, dy = y2 - y1;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const ndx = dx / dist, ndy = dy / dist;
    let cx = x1, cy = y1;
    const steps = Math.ceil(dist / 0.2);
    for (let i = 0; i < steps; i++) {
      cx += ndx * 0.2; cy += ndy * 0.2;
      const mx = Math.floor(cx), my = Math.floor(cy);
      if (mx < 0 || mx >= COLS || my < 0 || my >= ROWS) return false;
      if (this.map[my][mx] > 0) return false;
    }
    return true;
  }

  fog(r: number, g: number, b: number, dist: number): string {
    if (!this.settings.fogEnabled) return `rgb(${r},${g},${b})`;
    const f = Math.max(0, 1 - dist / this.settings.fogDistance);
    return `rgb(${Math.floor(r * f)},${Math.floor(g * f)},${Math.floor(b * f)})`;
  }

  // ---- Update loop ----
  tick = (ts: number) => {
    if (!this.running) return;
    const dt = Math.min(0.05, (ts - this.lastTime) / 1000);
    this.lastTime = ts;
    this.elapsed += dt;
    this.update(dt);
    this.draw();
    this.drawSprites();
    this.drawWeapon();
    if (this.settings.minimapEnabled && this.mctx) this.drawMinimap();
    this.emitStats();
    this.rafId = requestAnimationFrame(this.tick);
  };

  update(dt: number) {
    if (this.player.health <= 0) return;

    // Timers
    if (this.player.isShooting) {
      this.player.shootTimer -= dt;
      if (this.player.shootTimer <= 0) this.player.isShooting = false;
    }
    if (this.player.isReloading) {
      this.player.reloadTimer -= dt;
      if (this.player.reloadTimer <= 0) {
        this.player.isReloading = false;
        this.player.ammo = this.player.maxAmmo;
        this.playSound('reload_end');
      }
    }
    if (this.player.dashTimer > 0) this.player.dashTimer -= dt;
    if (this.player.dashCooldown > 0) this.player.dashCooldown -= dt;
    if (this.player.invincibleTimer > 0) this.player.invincibleTimer -= dt;
    if (this.powerupTime > 0) {
      this.powerupTime -= dt;
      if (this.powerupTime <= 0) {
        this.powerup = null;
        this.player.damageBoost = 1;
      }
    }

    // Movement
    const moveStep = this.player.moveSpeed * dt * (this.powerup === 'speed' ? 1.6 : 1) * (this.player.dashTimer > 0 ? 3 : 1);
    const rotStep = this.player.rotSpeed * dt;

    let mf = (this.keys.forward ? 1 : 0) - (this.keys.backward ? 1 : 0);
    let ms = (this.keys.strafeRight ? 1 : 0) - (this.keys.strafeLeft ? 1 : 0);
    let rot = (this.keys.rotRight ? 1 : 0) - (this.keys.rotLeft ? 1 : 0);
    if (this.joyLeft.active) { mf = -this.joyLeft.y; ms = this.joyLeft.x; }
    if (this.joyRight.active) { rot = this.joyRight.x; }

    let mx = 0, my = 0;
    if (mf !== 0 || ms !== 0) {
      mx = (this.player.dirX * mf) + (-this.player.dirY * ms);
      my = (this.player.dirY * mf) + (this.player.dirX * ms);
    }
    if (mx !== 0 || my !== 0) {
      const len = Math.sqrt(mx * mx + my * my);
      const scale = Math.min(1, len);
      mx = (mx / len) * moveStep * scale;
      my = (my / len) * moveStep * scale;
      const nx = this.player.x + mx, ny = this.player.y + my;
      if (this.map[Math.floor(this.player.y)]?.[Math.floor(nx)] === 0) this.player.x = nx;
      if (this.map[Math.floor(ny)]?.[Math.floor(this.player.x)] === 0) this.player.y = ny;
      this.player.weaponBob += dt * 12 * Math.max(0.2, scale);
    } else {
      this.player.weaponBob *= 0.9;
    }

    if (rot !== 0) {
      const r = rot * rotStep;
      const od = this.player.dirX;
      this.player.dirX = this.player.dirX * Math.cos(r) - this.player.dirY * Math.sin(r);
      this.player.dirY = od * Math.sin(r) + this.player.dirY * Math.cos(r);
      const op = this.player.planeX;
      this.player.planeX = this.player.planeX * Math.cos(r) - this.player.planeY * Math.sin(r);
      this.player.planeY = op * Math.sin(r) + this.player.planeY * Math.cos(r);
    }

    // Enemies
    for (const en of this.enemies) {
      if (!en.alive) continue;
      if (en.hitFlash > 0) en.hitFlash -= dt;
      if (en.cooldown > 0) en.cooldown -= dt;
      const dx = this.player.x - en.x, dy = this.player.y - en.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (this.lineOfSight(en.x, en.y, this.player.x, this.player.y)) {
        if (en.movement === 'active' && dist > 1.2) {
          const spd = en.boss ? 1.6 : 2.0;
          const emx = (dx / dist) * spd * dt;
          const emy = (dy / dist) * spd * dt;
          if (this.map[Math.floor(en.y)]?.[Math.floor(en.x + emx)] === 0) en.x += emx;
          if (this.map[Math.floor(en.y + emy)]?.[Math.floor(en.x)] === 0) en.y += emy;
        }
        if (en.cooldown <= 0) {
          if (en.type === 'melee' && dist < 1.5) {
            this.takeDamage(en.boss ? 30 : 15);
            en.cooldown = 1.5;
          } else if (en.type === 'ranged' && dist < 10) {
            const cd = en.boss ? 0.8 : 1.5;
            this.projectiles.push({
              x: en.x, y: en.y,
              dirX: dx / dist, dirY: dy / dist,
              speed: 6, active: true,
              dmg: en.boss ? 20 : 10,
            });
            en.cooldown = cd;
          }
        }
      }
    }

    // Projectiles
    for (const p of this.projectiles) {
      if (!p.active) continue;
      p.x += p.dirX * p.speed * dt;
      p.y += p.dirY * p.speed * dt;
      const mx2 = Math.floor(p.x), my2 = Math.floor(p.y);
      if (my2 < 0 || my2 >= ROWS || mx2 < 0 || mx2 >= COLS || this.map[my2][mx2] > 0) { p.active = false; continue; }
      if (Math.sqrt((p.x - this.player.x) ** 2 + (p.y - this.player.y) ** 2) < 0.4) {
        this.takeDamage(p.dmg || 10);
        p.active = false;
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.active);

    // Items
    for (const it of this.items) {
      if (!it.active || it.type === 'sign') continue;
      it.bob = (it.bob || 0) + dt * 3;
      const d = Math.sqrt((this.player.x - it.x) ** 2 + (this.player.y - it.y) ** 2);
      if (d < 0.5) {
        switch (it.type) {
          case 'health':
            if (this.player.health < this.player.maxHealth) {
              this.player.health = Math.min(this.player.maxHealth, this.player.health + 30);
              this.playSound('pickup');
              it.active = false;
              this.callbacks.onEvent?.({ type: 'pickup', item: 'health' });
            }
            break;
          case 'ammo':
            if (this.player.ammo < this.player.maxAmmo) {
              this.player.ammo = Math.min(this.player.maxAmmo, this.player.ammo + Math.ceil(this.player.maxAmmo / 2));
              this.playSound('pickup');
              it.active = false;
              this.callbacks.onEvent?.({ type: 'pickup', item: 'ammo' });
            }
            break;
          case 'treasure':
            this.score += 500;
            this.playSound('pickup');
            it.active = false;
            this.callbacks.onEvent?.({ type: 'pickup', item: 'treasure' });
            break;
          case 'key':
            this.hasKey = true;
            this.score += 200;
            this.playSound('powerup');
            it.active = false;
            this.callbacks.onEvent?.({ type: 'pickup', item: 'key' });
            break;
          case 'powerup':
            const types: ('invincible' | 'speed' | 'damage')[] = ['invincible', 'speed', 'damage'];
            this.powerup = types[Math.floor(Math.random() * types.length)];
            this.powerupTime = 12;
            if (this.powerup === 'damage') this.player.damageBoost = 2.5;
            this.playSound('powerup');
            it.active = false;
            this.callbacks.onEvent?.({ type: 'pickup', item: 'powerup' });
            break;
          case 'exit':
            if (!this.hasKey) break; // need key
            this.running = false;
            this.playSound('win');
            this.callbacks.onEvent?.({ type: 'win', score: this.score, time: this.elapsed, kills: this.kills });
            break;
        }
      }
    }
  }

  // ---- Rendering ----
  draw() {
    const { screenWidth: w, screenHeight: h, ctx } = this;

    // Sky / ceiling + floor
    for (let y = 0; y < h / 2; y++) {
      const p = h / 2 - y;
      const rowDist = (h / 2) / p;
      ctx.fillStyle = this.fog(40, 40, 55, rowDist);
      ctx.fillRect(0, y, w, 1);
      ctx.fillStyle = this.fog(80, 65, 55, rowDist);
      ctx.fillRect(0, h - 1 - y, w, 1);
    }

    // Walls
    for (let x = 0; x < w; x++) {
      const camX = (2 * x) / w - 1;
      const rdx = this.player.dirX + this.player.planeX * camX;
      const rdy = this.player.dirY + this.player.planeY * camX;
      let mapX = Math.floor(this.player.x), mapY = Math.floor(this.player.y);
      let sDistX: number, sDistY: number;
      const dDistX = rdx === 0 ? 1e30 : Math.abs(1 / rdx);
      const dDistY = rdy === 0 ? 1e30 : Math.abs(1 / rdy);
      let stepX: number, stepY: number;
      if (rdx < 0) { stepX = -1; sDistX = (this.player.x - mapX) * dDistX; }
      else { stepX = 1; sDistX = (mapX + 1 - this.player.x) * dDistX; }
      if (rdy < 0) { stepY = -1; sDistY = (this.player.y - mapY) * dDistY; }
      else { stepY = 1; sDistY = (mapY + 1 - this.player.y) * dDistY; }
      let hit = 0, side = 0, iters = 0;
      while (!hit && iters < 64) {
        if (sDistX < sDistY) { sDistX += dDistX; mapX += stepX; side = 0; }
        else { sDistY += dDistY; mapY += stepY; side = 1; }
        if (mapX < 0 || mapX >= COLS || mapY < 0 || mapY >= ROWS) break;
        if (this.map[mapY][mapX] > 0) hit = 1;
        iters++;
      }
      if (!hit) { this.ZBuffer[x] = 1e30; continue; }
      const pwd = side === 0 ? sDistX - dDistX : sDistY - dDistY;
      this.ZBuffer[x] = pwd;
      const lh = Math.floor(h / pwd);
      const ds = Math.max(0, -lh / 2 + h / 2);
      const de = Math.min(h - 1, lh / 2 + h / 2);
      const wt = this.map[mapY]?.[mapX] || 1;
      const c = DEFAULT_COLORS[wt] || { r: 255, g: 255, b: 255 };
      let r = c.r, g = c.g, b = c.b;
      if (side === 1) { r = Math.floor(r * 0.6); g = Math.floor(g * 0.6); b = Math.floor(b * 0.6); }
      ctx.fillStyle = this.fog(r, g, b, pwd);
      ctx.fillRect(x, ds, 1, de - ds);

      // Sign on wall
      const sign = this.signs[`${mapY},${mapX}`];
      if (sign && this.signTextures[sign]) {
        const tex = this.signTextures[sign];
        let wallX: number;
        if (side === 0) wallX = this.player.y + pwd * rdy;
        else wallX = this.player.x + pwd * rdx;
        wallX -= Math.floor(wallX);
        let texX = Math.floor(wallX * 64);
        if (side === 0 && rdx < 0) texX = 64 - texX - 1;
        if (side === 1 && rdy > 0) texX = 64 - texX - 1;
        if (texX >= 0 && texX < 64) {
          const rawDS = -lh / 2 + h / 2;
          const stepY = lh / 64;
          let cur: any = null, bs = 0;
          for (let ty = 0; ty <= 64; ty++) {
            const col = ty < 64 ? tex[ty][texX] : null;
            if (col !== cur) {
              if (cur) {
                const ys = Math.max(0, Math.floor(rawDS + bs * stepY));
                const ye = Math.min(h - 1, Math.floor(rawDS + ty * stepY));
                if (ye > ys) {
                  ctx.fillStyle = this.fog(cur.r, cur.g, cur.b, pwd);
                  ctx.fillRect(x, ys, 1, ye - ys);
                }
              }
              cur = col;
              bs = ty;
            }
          }
        }
      }
    }
  }

  drawSprites() {
    const { screenWidth: w, screenHeight: h, ctx } = this;
    type R = { kind: string; obj: any; dist: number };
    const list: R[] = [];
    for (const e of this.enemies) if (e.alive) list.push({ kind: 'enemy', obj: e, dist: (this.player.x - e.x) ** 2 + (this.player.y - e.y) ** 2 });
    for (const p of this.projectiles) list.push({ kind: 'proj', obj: p, dist: (this.player.x - p.x) ** 2 + (this.player.y - p.y) ** 2 });
    for (const i of this.items) if (i.active) list.push({ kind: 'item', obj: i, dist: (this.player.x - i.x) ** 2 + (this.player.y - i.y) ** 2 });
    list.sort((a, b) => b.dist - a.dist);

    for (const r of list) {
      const o = r.obj;
      const sx = o.x - this.player.x, sy = o.y - this.player.y;
      const invDet = 1.0 / (this.player.planeX * this.player.dirY - this.player.dirX * this.player.planeY);
      const tX = invDet * (this.player.dirY * sx - this.player.dirX * sy);
      const tY = invDet * (-this.player.planeY * sx + this.player.planeX * sy);
      if (tY <= 0) continue;
      const screenX = Math.floor((w / 2) * (1 + tX / tY));
      const sH = Math.abs(Math.floor(h / tY));
      const sW = sH;
      let dsY = 0, deY = 0, dsX = 0, deX = 0, origStartX = 0;
      if (r.kind === 'proj') {
        const sz = sH / 4;
        dsY = Math.max(0, Math.floor(-sz / 2 + h / 2));
        deY = Math.min(h - 1, Math.floor(sz / 2 + h / 2));
        dsX = Math.max(0, Math.floor(-sz / 2 + screenX));
        deX = Math.min(w - 1, Math.floor(sz / 2 + screenX));
        origStartX = Math.floor(-sW / 2 + screenX);
      } else if (r.kind === 'item' && o.type !== 'sign') {
        const bob = Math.sin(o.bob || 0) * 3;
        const iSz = o.type === 'exit' ? sH : sH / 2;
        dsY = Math.max(0, Math.floor(h / 2 + sH / 2 - iSz + bob));
        deY = Math.min(h - 1, Math.floor(h / 2 + sH / 2 + bob));
        dsX = Math.max(0, Math.floor(-iSz / 2 + screenX));
        deX = Math.min(w - 1, Math.floor(iSz / 2 + screenX));
        if (o.type === 'exit') dsY = Math.max(0, Math.floor(-sH / 2 + h / 2 + bob));
        origStartX = Math.floor(-sW / 2 + screenX);
      } else {
        const scale = (r.kind === 'enemy' && o.boss) ? 1.6 : 1;
        const adjH = sH * scale;
        dsY = Math.floor(-adjH / 2 + h / 2);
        deY = Math.floor(adjH / 2 + h / 2);
        dsX = Math.max(0, Math.floor(-(sW * scale) / 2 + screenX));
        deX = Math.min(w - 1, Math.floor((sW * scale) / 2 + screenX));
        origStartX = Math.floor(-sW / 2 + screenX);
      }

      for (let stripe = dsX; stripe < deX; stripe++) {
        if (stripe <= 0 || stripe >= w || tY >= this.ZBuffer[stripe]) continue;
        if (r.kind === 'proj') {
          ctx.fillStyle = this.fog(255, 255, 0, tY);
          ctx.fillRect(stripe, dsY, 1, deY - dsY);
        } else if (r.kind === 'item' && o.type === 'sign') {
          const tex = this.signTextures[o.text];
          if (!tex) continue;
          const texX = Math.floor((stripe - origStartX) * 64 / sW);
          if (texX < 0 || texX >= 64) continue;
          const stepY = sH / 64;
          let cur: any = null, bs = 0;
          for (let ty = 0; ty <= 64; ty++) {
            const col = ty < 64 ? tex[ty][texX] : null;
            if (col !== cur) {
              if (cur) {
                const ys = Math.max(0, Math.floor(dsY + bs * stepY));
                const ye = Math.min(h - 1, Math.floor(dsY + ty * stepY));
                if (ye > ys) {
                  ctx.fillStyle = this.fog(cur.r, cur.g, cur.b, tY);
                  ctx.fillRect(stripe, ys, 1, ye - ys);
                }
              }
              cur = col; bs = ty;
            }
          }
        } else if (r.kind === 'item') {
          const cols: Record<string, { r: number; g: number; b: number }> = {
            treasure: { r: 255, g: 215, b: 0 },
            exit: { r: 30, g: 220, b: 30 },
            health: { r: 255, g: 255, b: 255 },
            ammo: { r: 255, g: 170, b: 0 },
            key: { r: 255, g: 50, b: 255 },
            powerup: { r: 0, g: 200, b: 255 },
          };
          const c = cols[o.type] || { r: 200, g: 200, b: 200 };
          ctx.fillStyle = this.fog(c.r, c.g, c.b, tY);
          ctx.fillRect(stripe, dsY, 1, deY - dsY);
          // Inner marker for health/ammo/key
          const texX = (stripe - dsX) / (deX - dsX);
          if (o.type === 'health' && texX > 0.4 && texX < 0.6) {
            const hz = deY - dsY;
            ctx.fillStyle = this.fog(255, 0, 0, tY);
            ctx.fillRect(stripe, dsY + hz * 0.2, 1, hz * 0.6);
          } else if (o.type === 'key' && texX > 0.3 && texX < 0.7) {
            const hz = deY - dsY;
            ctx.fillStyle = this.fog(255, 255, 100, tY);
            ctx.fillRect(stripe, dsY + hz * 0.3, 1, hz * 0.4);
          } else if (o.type === 'exit' && texX > 0.3 && texX < 0.7) {
            const hz = deY - dsY;
            ctx.fillStyle = this.fog(0, 0, 0, tY);
            ctx.fillRect(stripe, dsY + hz * 0.35, 1, hz * 0.3);
          }
        } else if (r.kind === 'enemy') {
          const custom = this.settings.customSprite;
          if (custom) {
            const texX = Math.floor((stripe - origStartX) * 32 / sW);
            if (texX < 0 || texX >= 32) continue;
            const stepY = sH / 32;
            let cur: any = null, bs = 0;
            for (let ty = 0; ty <= 32; ty++) {
              const col = ty < 32 ? custom[ty]?.[texX] : null;
              if (col !== cur) {
                if (cur) {
                  const ys = Math.max(0, Math.floor(dsY + bs * stepY));
                  const ye = Math.min(h - 1, Math.floor(dsY + ty * stepY));
                  if (ye > ys) {
                    let cr = cur.r, cg = cur.g, cb = cur.b;
                    if (o.hitFlash > 0) { cr = 255; cg = 255; cb = 255; }
                    ctx.fillStyle = this.fog(cr, cg, cb, tY);
                    ctx.fillRect(stripe, ys, 1, ye - ys);
                  }
                }
                cur = col; bs = ty;
              }
            }
          } else {
            let base = { r: 220, g: 50, b: 50 };
            if (o.boss) base = { r: 140, g: 0, b: 140 };
            else if (o.type === 'melee' && o.movement === 'static') base = { r: 220, g: 120, b: 0 };
            else if (o.type === 'ranged' && o.movement === 'active') base = { r: 50, g: 50, b: 220 };
            else if (o.type === 'ranged' && o.movement === 'static') base = { r: 50, g: 220, b: 220 };
            if (o.hitFlash > 0) base = { r: 255, g: 255, b: 255 };
            const ys = Math.max(0, dsY), ye = Math.min(h - 1, deY);
            ctx.fillStyle = this.fog(base.r, base.g, base.b, tY);
            ctx.fillRect(stripe, ys, 1, ye - ys);
            const tx = (stripe - origStartX) / sW;
            if ((tx > 0.25 && tx < 0.4) || (tx > 0.6 && tx < 0.75)) {
              const es = Math.max(ys, dsY + sH * 0.2);
              const ee = Math.min(ye, dsY + sH * 0.35);
              if (ee > es) {
                ctx.fillStyle = this.fog(o.boss ? 255 : 0, o.boss ? 50 : 0, 0, tY);
                ctx.fillRect(stripe, es, 1, ee - es);
              }
            }
          }
        }
      }
    }
  }

  drawWeapon() {
    if (this.player.health <= 0) return;
    const { screenWidth: w, screenHeight: h, ctx } = this;
    const cx = w / 2;
    const scale = h / 480;
    const bob = Math.abs(Math.sin(this.player.weaponBob)) * 15 * scale;
    const recoilY = this.player.isShooting ? 30 * scale : 0;
    const recoilX = this.player.isShooting ? (Math.random() * 8 - 4) * scale : 0;
    let reloadOff = 0;
    if (this.player.isReloading) {
      const p = this.player.reloadTimer / 1.5;
      reloadOff = Math.sin(p * Math.PI) * 120 * scale;
    }
    const gx = cx + recoilX;
    const gy = h + bob + recoilY + reloadOff;

    ctx.fillStyle = '#222';
    ctx.fillRect(gx - 15 * scale, gy - 160 * scale, 30 * scale, 160 * scale);
    ctx.fillStyle = '#111';
    ctx.fillRect(gx - 5 * scale, gy - 160 * scale, 10 * scale, 140 * scale);
    ctx.fillStyle = '#444';
    ctx.fillRect(gx - 35 * scale, gy - 70 * scale, 70 * scale, 90 * scale);

    if (this.player.isShooting && !this.player.isReloading) {
      ctx.fillStyle = 'rgba(255, 140, 0, 0.8)';
      ctx.beginPath(); ctx.arc(gx, gy - 170 * scale, (30 + Math.random() * 15) * scale, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 50, 0.9)';
      ctx.beginPath(); ctx.arc(gx, gy - 175 * scale, (15 + Math.random() * 10) * scale, 0, Math.PI * 2); ctx.fill();
    }

    // Dash motion blur
    if (this.player.dashTimer > 0) {
      ctx.fillStyle = `rgba(0, 255, 204, ${this.player.dashTimer * 0.8})`;
      ctx.fillRect(0, 0, w, h);
    }
    // Invincible glow
    if (this.powerup === 'invincible' || this.player.invincibleTimer > 0) {
      const a = 0.1 + 0.1 * Math.sin(performance.now() / 100);
      ctx.fillStyle = `rgba(0, 200, 255, ${a})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  drawMinimap() {
    if (!this.minimap || !this.mctx) return;
    const m = this.minimap, ctx = this.mctx;
    ctx.clearRect(0, 0, m.width, m.height);
    const cw = m.width / COLS, ch = m.height / ROWS;
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (this.map[y][x] > 0) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
          ctx.fillRect(x * cw, y * ch, cw + 0.5, ch + 0.5);
        }
      }
    }
    for (const it of this.items) {
      if (!it.active) continue;
      const col: Record<string, string> = {
        exit: '#00ff66', health: '#ff5555', treasure: '#ffd700',
        ammo: '#ffaa00', key: '#ff00ff', powerup: '#00ccff', sign: '#ff9900',
      };
      ctx.fillStyle = col[it.type] || 'cyan';
      ctx.fillRect(it.x * cw - 1.5, it.y * ch - 1.5, 3, 3);
    }
    for (const en of this.enemies) {
      if (!en.alive) continue;
      ctx.fillStyle = en.boss ? '#ff00ff' : '#ff3366';
      const s = en.boss ? 4 : 2.5;
      ctx.fillRect(en.x * cw - s / 2, en.y * ch - s / 2, s, s);
    }
    ctx.fillStyle = '#00ffcc';
    ctx.beginPath();
    ctx.arc(this.player.x * cw, this.player.y * ch, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 255, 204, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(this.player.x * cw, this.player.y * ch);
    ctx.lineTo((this.player.x + this.player.dirX * 1.5) * cw, (this.player.y + this.player.dirY * 1.5) * ch);
    ctx.stroke();
  }
}
