// Default keybindings & JIS/US '@' key compatibility

export const KEYBIND_ACTIONS = [
  { id: 'throttle', label: 'アクセル', sub: 'Throttle', hold: true },
  { id: 'brake', label: 'ブレーキ', sub: 'Brake / Reverse', hold: true },
  { id: 'handbrake', label: 'サイドブレーキ', sub: 'Handbrake', hold: true },
  { id: 'steerLeft', label: '左ステアリング', sub: 'Steer Left', hold: true },
  { id: 'steerRight', label: '右ステアリング', sub: 'Steer Right', hold: true },
  { id: 'shiftUp', label: 'シフトアップ', sub: 'Shift Up (MT)', hold: false },
  { id: 'shiftDown', label: 'シフトダウン', sub: 'Shift Down (MT)', hold: false },
  { id: 'pause', label: 'ポーズ', sub: 'Pause Menu', hold: false },
  { id: 'garage', label: 'ガレージ', sub: 'Open Garage (Instant Apply)', hold: false },
  { id: 'camera', label: 'カメラ切替', sub: 'Switch Camera View', hold: false },
  { id: 'tcs', label: 'TCS切替', sub: 'Cycle Traction Control (0-5)', hold: false },
  { id: 'respawn', label: '即時リスポーン', sub: 'Instant Respawn (Before Final Corner)', hold: false },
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
  tcs: { code: 'KeyT', key: 't', label: 'T' },
  respawn: { code: 'KeyR', key: 'r', label: 'R' },
};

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
