/**
 * Whether the server may use a local voice (Kokoro / Piper / macOS say) when the cloud voice
 * fails (quota, outage). Stored per device because the engines are installed on this machine.
 */
const KEY = 'framescript_offline_tts';

export function getOfflineTtsFallback(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setOfflineTtsFallback(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    // storage unavailable; the toggle just won't persist
  }
}
