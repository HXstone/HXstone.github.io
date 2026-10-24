/**
 * Rebindable gameplay actions.
 *
 * The game never reads raw key codes for player intent. Each action resolves to
 * a KeyboardEvent.code stored in settings, so a player can remap movement,
 * combat and interaction keys without touching the gameplay systems.
 *
 * Pointer buttons (fire / aim) and Escape stay fixed: browsers reserve Escape
 * for releasing pointer lock, and mouse mapping is not part of this scope.
 */

export const BINDING_ACTIONS = Object.freeze([
  { id: 'forward', label: 'MOVE FORWARD', group: 'MOVEMENT', fallback: 'KeyW' },
  { id: 'back', label: 'MOVE BACK', group: 'MOVEMENT', fallback: 'KeyS' },
  { id: 'left', label: 'STRAFE LEFT', group: 'MOVEMENT', fallback: 'KeyA' },
  { id: 'right', label: 'STRAFE RIGHT', group: 'MOVEMENT', fallback: 'KeyD' },
  { id: 'jump', label: 'JUMP', group: 'MOVEMENT', fallback: 'Space' },
  { id: 'sprint', label: 'SPRINT', group: 'MOVEMENT', fallback: 'ShiftLeft' },
  { id: 'fire', label: 'FIRE', group: 'COMBAT', fallback: 'Mouse0', mouse: true },
  { id: 'aim', label: 'AIM / ADS', group: 'COMBAT', fallback: 'Mouse2', mouse: true },
  { id: 'reload', label: 'RELOAD / REDEPLOY', group: 'COMBAT', fallback: 'KeyR' },
  { id: 'weapon1', label: 'PRIMARY WEAPON', group: 'COMBAT', fallback: 'Digit1' },
  { id: 'weapon2', label: 'SIDEARM', group: 'COMBAT', fallback: 'Digit2' },
  { id: 'swap', label: 'QUICK SWAP', group: 'COMBAT', fallback: 'KeyQ' },
  { id: 'interact', label: 'INTERACT / COLLECT', group: 'SYSTEM', fallback: 'KeyF' },
  { id: 'briefing', label: 'FIELD BRIEFING', group: 'SYSTEM', fallback: 'KeyH' },
]);

export const KEYBOARD_BINDINGS = Object.freeze(
  BINDING_ACTIONS.filter((action) => !action.mouse).map((action) => action.id),
);

export const DEFAULT_BINDINGS = Object.freeze(
  Object.fromEntries(BINDING_ACTIONS.map((action) => [action.id, action.fallback])),
);

const RESERVED = new Set(['Escape', 'Tab', 'F5', 'F11', 'F12']);

const KEY_LABELS = {
  Space: 'SPACE',
  Tab: 'TAB',
  Enter: 'ENTER',
  NumpadEnter: 'NUM ENTER',
  Backspace: 'BACKSPACE',
  CapsLock: 'CAPS',
  ShiftLeft: 'SHIFT',
  ShiftRight: 'SHIFT',
  ControlLeft: 'CTRL',
  ControlRight: 'CTRL',
  AltLeft: 'ALT',
  AltRight: 'ALT',
  MetaLeft: 'META',
  MetaRight: 'META',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
  NumpadAdd: 'NUM +',
  NumpadSubtract: 'NUM -',
  NumpadMultiply: 'NUM *',
  NumpadDivide: 'NUM /',
  Mouse0: 'LMB',
  Mouse2: 'RMB',
};

/** Human-readable key cap for HUD hints and the controls modal. */
export function formatBinding(code) {
  if (!code) return '—';
  if (KEY_LABELS[code]) return KEY_LABELS[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `NUM ${code.slice(6)}`;
  return code.replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase();
}

export function isBindableCode(code) {
  return typeof code === 'string' && code.length > 0 && code.length < 32 && !RESERVED.has(code);
}

/** Returns true when a key is already attached to a different action. */
export function findBindingConflict(bindings, code, exceptAction = null) {
  for (const action of BINDING_ACTIONS) {
    if (action.id === exceptAction) continue;
    if (bindings[action.id] === code) return action.id;
  }
  return null;
}

/**
 * Strict normalisation. A corrupted or duplicate map is discarded as a whole
 * rather than leaving the player with two actions on one key or no way to move.
 */
export function normalizeBindings(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_BINDINGS };
  const next = {};
  const seen = new Set();
  for (const action of BINDING_ACTIONS) {
    const candidate = raw[action.id];
    const code = isBindableCode(candidate) ? candidate : action.fallback;
    if (seen.has(code)) return { ...DEFAULT_BINDINGS };
    next[action.id] = code;
    seen.add(code);
  }
  return next;
}

/**
 * Assign one key, swapping it with whichever action already owns it. This makes
 * rebinding forgiving instead of silently disabling another control.
 */
export function remapBinding(bindings, actionId, code) {
  if (!BINDING_ACTIONS.some((action) => action.id === actionId)) return normalizeBindings(bindings);
  if (!isBindableCode(code)) return normalizeBindings(bindings);
  const next = normalizeBindings(bindings);
  const previous = next[actionId];
  const owner = findBindingConflict(next, code, actionId);
  next[actionId] = code;
  if (owner) next[owner] = previous;
  return normalizeBindings(next);
}

export function getBindingAction(actionId) {
  return BINDING_ACTIONS.find((action) => action.id === actionId) || null;
}
