// Default keybindings, Gamepad bindings & Mobile touch/gyro configuration

export const KEYBIND_ACTIONS = [
  { id: 'throttle', label: 'アクセル', sub: 'Throttle', hold: true, analog: true },
  { id: 'brake', label: 'ブレーキ', sub: 'Brake / Reverse', hold: true, analog: true },
  { id: 'handbrake', label: 'サイドブレーキ', sub: 'Handbrake', hold: true, analog: false },
  { id: 'steerLeft', label: '左ステアリング', sub: 'Steer Left', hold: true, analog: true },
  { id: 'steerRight', label: '右ステアリング', sub: 'Steer Right', hold: true, analog: true },
  { id: 'shiftUp', label: 'シフトアップ', sub: 'Shift Up (MT)', hold: false, analog: false },
  { id: 'shiftDown', label: 'シフトダウン', sub: 'Shift Down (MT)', hold: false, analog: false },
  { id: 'pause', label: 'ポーズ', sub: 'Pause Menu', hold: false, analog: false },
  { id: 'garage', label: 'ガレージ', sub: 'Open Garage (Instant Apply)', hold: false, analog: false },
  { id: 'camera', label: 'カメラ切替', sub: 'Switch Camera View', hold: false, analog: false },
  { id: 'mfdPrev', label: 'MFD切替 (逆)', sub: 'Previous MFD Page', hold: false, analog: false },
  { id: 'mfdNext', label: 'MFD切替 (順)', sub: 'Next MFD Page', hold: false, analog: false },
  { id: 'tcs', label: 'TCS切替', sub: 'Cycle Traction Control (0-5)', hold: false, analog: false },
  { id: 'respawn', label: '即時リスポーン', sub: 'Instant Respawn (Before Final Corner)', hold: false, analog: false },
];

export const DEFAULT_KEYBINDS = {
  throttle: { code: 'Period', key: '.', label: '.' },
  brake: { code: 'Comma', key: ',', label: ',' },
  handbrake: { code: 'Space', key: ' ', label: 'SPACE' },
  steerRight: { code: 'KeyX', key: 'x', label: 'X' },
  steerLeft: { code: 'KeyZ', key: 'z', label: 'Z' },
  // Special dual-layout support for '@' (JIS '@' key has code 'BracketLeft' & key '@';
  // US keyboard produces '@' with Shift+2 or has '[' at physical BracketLeft right next to P)
  shiftUp: { code: 'BracketLeft', key: '@', label: '@', dualAtLayout: true },
  shiftDown: { code: 'KeyP', key: 'p', label: 'P' },
  pause: { code: 'Backspace', key: 'Backspace', label: 'BACKSPACE' },
  garage: { code: 'KeyG', key: 'g', label: 'G' },
  camera: { code: 'KeyC', key: 'c', label: 'C' },
  mfdPrev: { code: 'KeyQ', key: 'q', label: 'Q' },
  mfdNext: { code: 'KeyW', key: 'w', label: 'W' },
  tcs: { code: 'KeyT', key: 't', label: 'T' },
  respawn: { code: 'KeyR', key: 'r', label: 'R' },
};

// Standard W3C Gamepad API mapping (DualSense / DualShock / Xbox / Switch Pro compatible)
const STANDARD_BUTTON_LABELS = {
  0: '× / A',
  1: '○ / B',
  2: '□ / X',
  3: '△ / Y',
  4: 'L1 / LB',
  5: 'R1 / RB',
  6: 'L2 / LT',
  7: 'R2 / RT',
  8: 'SHARE / VIEW',
  9: 'OPTIONS / MENU',
  10: 'L3',
  11: 'R3',
  12: 'D-PAD ↑',
  13: 'D-PAD ↓',
  14: 'D-PAD ←',
  15: 'D-PAD →',
  16: 'HOME / PS',
};

export function formatGamepadButton(index) {
  return STANDARD_BUTTON_LABELS[index] || `BTN ${index}`;
}

export function formatGamepadAxis(index, dir) {
  const sign = dir < 0 ? '-' : '+';
  if (index === 0) return dir < 0 ? 'L-STICK ←' : 'L-STICK →';
  if (index === 1) return dir < 0 ? 'L-STICK ↑' : 'L-STICK ↓';
  if (index === 2) return dir < 0 ? 'R-STICK ←' : 'R-STICK →';
  if (index === 3) return dir < 0 ? 'R-STICK ↑' : 'R-STICK ↓';
  return `AXIS ${index} (${sign})`;
}

export const DEFAULT_GAMEPAD_BINDS = {
  throttle: { type: 'button', index: 7, label: formatGamepadButton(7) },
  brake: { type: 'button', index: 6, label: formatGamepadButton(6) },
  handbrake: { type: 'button', index: 1, label: formatGamepadButton(1) },
  steerLeft: { type: 'axis', index: 0, dir: -1, label: formatGamepadAxis(0, -1) },
  steerRight: { type: 'axis', index: 0, dir: 1, label: formatGamepadAxis(0, 1) },
  shiftUp: { type: 'button', index: 5, label: formatGamepadButton(5) },
  shiftDown: { type: 'button', index: 4, label: formatGamepadButton(4) },
  pause: { type: 'button', index: 9, label: formatGamepadButton(9) },
  garage: { type: 'button', index: 2, label: formatGamepadButton(2) },
  camera: { type: 'button', index: 3, label: formatGamepadButton(3) },
  mfdPrev: { type: 'button', index: 14, label: formatGamepadButton(14) },
  mfdNext: { type: 'button', index: 15, label: formatGamepadButton(15) },
  tcs: { type: 'button', index: 12, label: formatGamepadButton(12) },
  respawn: { type: 'button', index: 8, label: formatGamepadButton(8) },
};

export function readGamepadBindingValue(gamepad, binding, deadzone = 0.10) {
  if (!gamepad || !binding) return 0;
  if (binding.type === 'button') {
    const btn = gamepad.buttons?.[binding.index];
    if (!btn) return 0;
    const raw = typeof btn.value === 'number' ? btn.value : (btn.pressed ? 1 : 0);
    // Analog triggers (L2/R2) report continuous 0..1; apply gentle 0.04 noise floor
    return raw > 0.04 ? Math.min(1, raw) : 0;
  }
  if (binding.type === 'axis') {
    const rawAxis = gamepad.axes?.[binding.index];
    if (typeof rawAxis !== 'number' || !Number.isFinite(rawAxis)) return 0;
    const directed = rawAxis * (binding.dir < 0 ? -1 : 1);
    const dz = Math.max(0.02, Math.min(0.4, deadzone));
    if (directed <= dz) return 0;
    return Math.min(1, (directed - dz) / (1 - dz));
  }
  return 0;
}

// Mobile Touch Control Definitions & Customizable Layout Presets (coordinates in viewport %: x 0..100, y 0..100)
export const MOBILE_CONTROL_ITEMS = [
  { id: 'steerLeft', label: '◀', title: '左ステア', kind: 'steer', hideOnGyro: true },
  { id: 'steerRight', label: '▶', title: '右ステア', kind: 'steer', hideOnGyro: true },
  { id: 'throttle', label: 'GAS', title: 'アクセル', kind: 'pedal-gas', hideOnGyro: false },
  { id: 'brake', label: 'BRK', title: 'ブレーキ', kind: 'pedal-brk', hideOnGyro: false },
  { id: 'handbrake', label: 'HB', title: 'サイド', kind: 'aux', hideOnGyro: false },
  { id: 'shiftUp', label: 'SHIFT +', title: 'シフトUP', kind: 'shift', hideOnGyro: false },
  { id: 'shiftDown', label: 'SHIFT -', title: 'シフトDN', kind: 'shift', hideOnGyro: false },
];

export const MOBILE_LAYOUT_PRESETS = {
  standard: {
    id: 'standard',
    name: '標準（左ステア・右ペダル）',
    desc: '左手でステアリング、右手でアクセル・ブレーキ',
    positions: {
      steerLeft: { x: 9, y: 78 },
      steerRight: { x: 23, y: 78 },
      shiftDown: { x: 9, y: 58 },
      shiftUp: { x: 23, y: 58 },
      handbrake: { x: 80, y: 56 },
      brake: { x: 78, y: 78 },
      throttle: { x: 91, y: 76 },
    },
  },
  swapped: {
    id: 'swapped',
    name: '反転（左ペダル・右ステア）',
    desc: '左手でペダル操作、右手でステアリング',
    positions: {
      throttle: { x: 9, y: 76 },
      brake: { x: 22, y: 78 },
      handbrake: { x: 20, y: 56 },
      steerLeft: { x: 77, y: 78 },
      steerRight: { x: 91, y: 78 },
      shiftDown: { x: 77, y: 58 },
      shiftUp: { x: 91, y: 58 },
    },
  },
  split: {
    id: 'split',
    name: 'スプリット（左ブレーキ・右アクセル）',
    desc: '左側にブレーキとステア、右側にアクセルとシフト',
    positions: {
      steerLeft: { x: 8, y: 78 },
      steerRight: { x: 22, y: 78 },
      brake: { x: 14, y: 58 },
      handbrake: { x: 78, y: 78 },
      throttle: { x: 91, y: 76 },
      shiftUp: { x: 91, y: 55 },
      shiftDown: { x: 78, y: 55 },
    },
  },
};

export function createDefaultMobileConfig() {
  return {
    displayMode: 'auto', // 'auto' | 'always' | 'off'
    presetId: 'standard',
    positions: structuredClone(MOBILE_LAYOUT_PRESETS.standard.positions),
    buttonScale: 1.0, // 0.75 .. 1.40
    opacity: 0.78, // 0.35 .. 0.95
    gyroEnabled: false,
    gyroMaxTiltDeg: 28, // 15 .. 45 degrees for full lock
    gyroInvert: false,
  };
}

export function formatKeyDisplay(event) {
  if (event.key === ' ') return 'SPACE';
  if (event.key === 'Backspace') return 'BACKSPACE';
  if (event.key === 'Enter') return 'ENTER';
  if (event.key === 'ArrowUp') return '↑';
  if (event.key === 'ArrowDown') return '↓';
  if (event.key === 'ArrowLeft') return '←';
  if (event.key === 'ArrowRight') return '→';
  if (event.key === '@') return '@';
  if (event.key && event.key.length === 1) {
    return event.key.toUpperCase();
  }
  return event.code.toUpperCase();
}

export function matchesBinding(event, binding) {
  if (!binding) return false;
  if (binding.dualAtLayout) {
    // Matches JIS '@' key (key === '@' or code === 'BracketLeft') AND US Shift+2 ('@')
    if (event.key === '@' || event.code === 'BracketLeft') {
      return true;
    }
    return false;
  }
  if (binding.code && event.code === binding.code) {
    return true;
  }
  if (binding.key && event.key && event.key.toLowerCase() === binding.key.toLowerCase()) {
    return true;
  }
  return false;
}
