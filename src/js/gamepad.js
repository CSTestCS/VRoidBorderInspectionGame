// Gamepad support. In play, the left stick moves, the right stick looks, and buttons stand in
// for the keyboard: a bound button presses that action's key, so everything that listens for
// keys (the checkpoint, the Haven, tutorials) works unchanged. Whenever a menu, dialog or
// screen is up, the pad drives the interface instead: D-pad / left stick move between buttons,
// A presses, B goes back, the right stick scrolls. Buttons are rebindable in Settings.
import { ACTIONS, keys as KB } from './keys.js';
import { TOOLS } from './player.js';

// standard-mapping button names
export const PAD_BUTTONS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L-stick', 'R-stick', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →', 'Home'];
// actions only a pad needs (the mouse does these on a keyboard)
export const PAD_ONLY = [['use', 'Use tool / spray (left mouse)'], ['prevTool', 'Previous tool'], ['nextTool', 'Next tool'], ['pause', 'Pause menu']];
export const PAD_ACTIONS = [...ACTIONS.filter(([id]) => !['forward', 'back', 'left', 'right'].includes(id)).map(([id, label]) => [id, label]), ...PAD_ONLY];
export const DEFAULT_PAD = {
  interact: 0, idcard: 1, arms: 2, turn: 3, prevTool: 4, nextTool: 5, zoom: 6, use: 7, manual: 8, pause: 9, run: 10, crouch: 11, tool1: 12,
};
export const pad = { ...DEFAULT_PAD };
export function setPad(map) { for (const k of Object.keys(pad)) delete pad[k]; Object.assign(pad, DEFAULT_PAD, map || {}); }
export const padName = (b) => (b == null ? '—' : PAD_BUTTONS[b] || 'Button ' + b);

const DEAD = 0.18;
const dz = (v) => (Math.abs(v) < DEAD ? 0 : Math.sign(v) * (Math.abs(v) - DEAD) / (1 - DEAD));
const TOOL_ACTION = { hand: 'tool1', flashlight: 'tool2', uv: 'tool3', geiger: 'tool4', hose: 'tool5', detector: 'tool6' };

export class GamepadInput {
  constructor(app) {
    this.app = app;
    this.prev = [];
    this.held = new Set(); // actions whose key is currently held down
    this.navT = 0; this.navDir = null;
    this.capture = null; // rebinding: called with the next button pressed
    this.lookSpeed = 2.6; // radians per second at full tilt
    this.connected = false;
    this._t = performance.now();
    window.addEventListener('gamepadconnected', () => { this.connected = true; app.ui.toast?.('Controller connected.'); });
    window.addEventListener('gamepaddisconnected', () => { this.connected = false; this.releaseAll(); });
    const loop = () => { this.poll(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  get player() { return this.app.game?.player || null; }
  // in play (not a menu, dialog or screen)
  get playing() {
    const g = this.app.game, ui = this.app.ui;
    if (!g || ui.modalOpen || ui.screenRoot?.children.length || this.app.paused) return false;
    return (g.active || g.haven?.active) && g.player.enabled;
  }

  key(code, down) {
    if (!code) return;
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }));
  }
  press(action, down) {
    if (action === 'use') { if (this.player) this.player.mouse.left = down; return; }
    if (action === 'pause') { if (down) this.pause(); return; }
    if (action === 'prevTool' || action === 'nextTool') { if (down) this.cycleTool(action === 'nextTool' ? 1 : -1); return; }
    const code = KB[action];
    if (down) this.held.add(action); else this.held.delete(action);
    this.key(code, down);
  }
  releaseAll() {
    for (const a of this.held) this.key(KB[a], false);
    this.held.clear();
    if (this.player) { this.player.mouse.left = false; this.player.padMove = null; }
  }
  pause() {
    const app = this.app;
    if (app.ui.modalOpen) { this.key('Escape', true); this.key('Escape', false); return; }
    if (app.paused) { this.key('Escape', true); this.key('Escape', false); return; }
    if (app.game) app.pause();
  }
  cycleTool(step) {
    const p = this.player;
    if (!p || p.carrying) return;
    const list = TOOLS.filter((t) => p.owns(t.id) && p.hasTool(t.id)).map((t) => t.id);
    if (!list.length) return;
    const i = list.indexOf(p.tool);
    const next = list[(i + step + list.length) % list.length];
    this.key(KB[TOOL_ACTION[next]], true); this.key(KB[TOOL_ACTION[next]], false);
  }

  poll() {
    const now = performance.now(), dt = Math.min(0.1, (now - this._t) / 1000); this._t = now;
    const gp = [...(navigator.getGamepads?.() || [])].find((g) => g && g.connected);
    if (!gp) return;
    const btn = gp.buttons.map((b) => b.pressed || b.value > 0.5);
    const was = this.prev;
    this.prev = btn;
    const pressed = (i) => btn[i] && !was[i];
    // rebinding in Settings: the next button pressed
    if (this.capture) {
      const i = btn.findIndex((b, k) => b && !was[k]);
      if (i >= 0) { const cb = this.capture; this.capture = null; cb(i); }
      return;
    }
    const [lx, ly, rx, ry] = [dz(gp.axes[0] || 0), dz(gp.axes[1] || 0), dz(gp.axes[2] || 0), dz(gp.axes[3] || 0)];
    // the pad takes over from the mouse: no pointer lock needed to start playing
    const g = this.app.game, ui = this.app.ui;
    if (g && (g.active || g.haven?.active) && !g.player.enabled && !ui.modalOpen && !ui.screenRoot?.children.length && !this.app.paused && !g.haven?.busy
      && (btn.some((b, k) => b && !was[k]) || lx || ly || rx || ry)) g.player.enabled = true;
    if (!this.playing) {
      if (this.held.size || this.player?.padMove) this.releaseAll();
      this.navigate(gp, btn, was, lx, ly, ry, dt);
      // Start opens / closes the pause menu from anywhere in a game
      if (pressed(pad.pause ?? 9) && this.app.paused) this.pause();
      return;
    }
    const p = this.player;
    // sticks: analogue movement and look
    p.padMove = Math.hypot(lx, ly) > 0 ? { x: lx, y: ly } : null;
    if (rx || ry) {
      const s = this.lookSpeed * (p.sensitivity || 1) * (1 - p.zoom * 0.6) * dt;
      p.yaw -= rx * Math.abs(rx) * s;
      p.pitch = Math.max(-1.45, Math.min(1.45, p.pitch - ry * Math.abs(ry) * s * (p.invertY ? -1 : 1)));
    }
    // bound buttons
    for (const [action, b] of Object.entries(pad)) {
      if (b == null) continue;
      if (btn[b] && !was[b]) this.press(action, true);
      else if (!btn[b] && was[b]) this.press(action, false);
    }
  }

  // ---- menus and dialogs ----------------------------------------------------------
  root() {
    const ui = this.app.ui;
    const top = ui.modals[ui.modals.length - 1];
    if (top) return top.box;
    const scr = ui.screenRoot?.lastElementChild;
    if (scr) return scr;
    return [...document.querySelectorAll('.screen')].reverse().find((e) => e.offsetParent !== null && getComputedStyle(e).display !== 'none') || document.body;
  }
  targets(root) {
    return [...root.querySelectorAll('button, input, select, summary, a[href], [tabindex]:not([tabindex="-1"])')]
      .filter((e) => !e.disabled && e.offsetParent !== null && e.getClientRects().length);
  }
  focus(e) {
    document.querySelectorAll('.pad-focus').forEach((x) => x.classList.remove('pad-focus'));
    if (!e) return;
    e.classList.add('pad-focus');
    e.focus({ preventScroll: false });
    e.scrollIntoView?.({ block: 'nearest' });
  }
  navigate(gp, btn, was, lx, ly, ry, dt) {
    const root = this.root();
    const list = this.targets(root);
    let cur = document.activeElement;
    if (!list.includes(cur)) cur = null;
    const pressed = (i) => btn[i] && !was[i];
    // direction: D-pad, or the left stick with key-repeat
    let dir = pressed(12) ? 'up' : pressed(13) ? 'down' : pressed(14) ? 'left' : pressed(15) ? 'right' : null;
    const stick = Math.abs(ly) > 0.5 ? (ly < 0 ? 'up' : 'down') : Math.abs(lx) > 0.5 ? (lx < 0 ? 'left' : 'right') : null;
    if (stick) {
      if (stick !== this.navDir) { this.navDir = stick; this.navT = 0.35; dir = dir || stick; }
      else if ((this.navT -= dt) <= 0) { this.navT = 0.12; dir = dir || stick; }
    } else this.navDir = null;
    if (dir) {
      if (!cur) this.focus(list[0]);
      else if (cur.type === 'range' && (dir === 'left' || dir === 'right')) {
        const step = Number(cur.step) || (Number(cur.max) - Number(cur.min)) / 20;
        cur.value = Math.max(Number(cur.min), Math.min(Number(cur.max), Number(cur.value) + (dir === 'right' ? step : -step)));
        cur.dispatchEvent(new Event('input', { bubbles: true })); cur.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (cur.tagName === 'SELECT' && (dir === 'left' || dir === 'right')) {
        cur.selectedIndex = Math.max(0, Math.min(cur.options.length - 1, cur.selectedIndex + (dir === 'right' ? 1 : -1)));
        cur.dispatchEvent(new Event('change', { bubbles: true }));
      } else this.focus(this.nearest(cur, list, dir) || cur);
    }
    if (pressed(0)) {
      if (!cur) this.focus(list[0]);
      else if (cur.tagName === 'SELECT') { cur.selectedIndex = (cur.selectedIndex + 1) % cur.options.length; cur.dispatchEvent(new Event('change', { bubbles: true })); }
      else cur.click();
    }
    if (pressed(1)) { this.key('Escape', true); this.key('Escape', false); }
    if (ry) { const sc = root.querySelector('.dialog-log') || root; sc.scrollTop += ry * 600 * dt; }
  }
  // the closest control in a direction from the current one
  nearest(cur, list, dir) {
    const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bestS = Infinity;
    for (const e of list) {
      if (e === cur) continue;
      const b = e.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
      const dx = bx - ax, dy = by - ay;
      const along = { up: -dy, down: dy, left: -dx, right: dx }[dir];
      const across = dir === 'up' || dir === 'down' ? Math.abs(dx) : Math.abs(dy);
      if (along <= 2) continue;
      const score = along + across * 2.5;
      if (score < bestS) { bestS = score; best = e; }
    }
    return best;
  }
}
