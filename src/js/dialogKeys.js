// Per-option key bindings for the dialog boxes used while inspecting and assigning visitors.
// Each dialog has its own set: any key may be used, even one bound elsewhere, because these
// menus take over the keyboard while they're open. Defaults are 1, 2, 3... in on-screen order.
import { el } from './util.js';
import { keyName, padName } from './keys.js';

export const DIALOGS = [
  { id: 'intercom', name: 'Intercom (booth)', opts: [['name', 'State your full name'], ['dob', 'Date of birth'], ['origin', 'Travelling from'], ['purpose', 'Reason for entering'], ['contraband', 'Weapons or contraband'], ['bitten', 'Bitten or irradiated'], ['hangup', 'Hang up']] },
  { id: 'visitor', name: 'Talking to the visitor', opts: [['arms', 'Raise / lower arms'], ['turn', 'Turn around'], ['clothes', 'Give back clothes'], ['decide', 'Decide where they go'], ['back', 'Back']] },
  { id: 'terminal', name: 'Disposition terminal', opts: [['admit', 'Admit'], ['tank', 'Send for treatment'], ['interro', 'Hold for interrogation'], ['deny', 'Deny entry'], ['cancel', 'Cancel']] },
  { id: 'release', name: 'Released patient terminal', opts: [['admit', 'Admit'], ['interro', 'Hold for interrogation'], ['deny', 'Deny entry'], ['cancel', 'Cancel']] },
  { id: 'monitor', name: 'Patient monitor', opts: [['treat', 'Check vitals & treat'], ['release', 'Release patient'], ['close', 'Close'], ['flag', 'Flag ID']] },
  { id: 'releaseConfirm', name: 'Release confirmation', opts: [['release', 'Release'], ['cancel', 'Cancel']] },
  { id: 'interrogation', name: 'Interrogation record', opts: [['admit', 'Admit'], ['deny', 'Deny entry'], ['close', 'Close']] },
  { id: 'inspect', name: 'Clothing inspection', opts: [['search', 'Search pockets / inside'], ['remove', 'Remove and carry'], ['back', 'Back']] },
  { id: 'found', name: 'Found item (pocket search)', opts: [['ask', '"What is this?"'], ['confiscate', 'Confiscate'], ['allow', 'Allow / return to owner']] },
  { id: 'moment', name: 'Emotional moment prompts', opts: [['o1', 'First choice'], ['o2', 'Second choice'], ['o3', 'Third choice'], ['o4', 'Fourth choice']] },
];
const DEFAULTS = Object.fromEntries(DIALOGS.map((d) => [d.id, Object.fromEntries(d.opts.map(([o], i) => [o, 'Digit' + (i + 1)]))]));
let custom = {};
export function setDialogKeys(map) { custom = map && typeof map === 'object' ? JSON.parse(JSON.stringify(map)) : {}; }
export function getDialogKeys() { return custom; }
export function dk(box, opt) { return custom[box]?.[opt] ?? DEFAULTS[box]?.[opt] ?? null; }
export function setDk(box, opt, code) { (custom[box] ||= {})[opt] = code; }
// gamepad buttons for the same options (none by default: A presses the focused one)
let customPad = {};
export function setDialogPad(map) { customPad = map && typeof map === 'object' ? JSON.parse(JSON.stringify(map)) : {}; }
export function getDialogPad() { return customPad; }
export function dpad(box, opt) { return customPad[box]?.[opt] ?? null; }
export function setDpad(box, opt, b) {
  // one option per button within a dialog
  for (const [o, v] of Object.entries(customPad[box] || {})) if (v === b && o !== opt) delete customPad[box][o];
  if (b == null) delete customPad[box]?.[opt]; else (customPad[box] ||= {})[opt] = b;
}

// mark a button as option `opt` of dialog `box`, with its key shown on it
export function dkb(box, opt, btn) {
  if (!btn) return btn;
  btn.dataset.dk = `${box}:${opt}`;
  const code = dk(box, opt);
  if (code) btn.append(' ', el('kbd', { class: 'dk' }, keyName(code)));
  const b = dpad(box, opt);
  if (b != null) btn.append(' ', el('kbd', { class: 'dk pad' }, padName(b)));
  return btn;
}
// let the modal's marked buttons be pressed by their keys (they win over the modal's own keys);
// call after the dialog has set any keys of its own
export function bindDialog(m) {
  if (!m?.el || m._dk) return m;
  m._dk = true;
  const prev = m.keys;
  m.keys = (e) => {
    const b = [...m.el.querySelectorAll('button[data-dk]')].find((x) => { const [bx, o] = x.dataset.dk.split(':'); return dk(bx, o) === e.code && !x.disabled && x.offsetParent !== null; });
    if (b) { e.preventDefault(); b.click(); return true; }
    return prev?.(e);
  };
  return m;
}
