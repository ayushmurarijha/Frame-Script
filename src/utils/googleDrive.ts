/**
 * Google Drive Upload via Google Identity Services (GIS) OAuth 2.0 Token Client.
 * Works cleanly on http://localhost:3000 using your own VITE_GOOGLE_CLIENT_ID in .env.local
 * (no hardcoded AI Studio Firebase project that blocks localhost).
 */

const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

let inMemoryDriveAccessToken: string | null = null;
let inMemoryUserEmail: string | null = null;
let inMemoryDisplayName: string | null = null;
const authListeners = new Set<(state: DriveAuthState) => void>();

export interface DriveAuthState {
  configured: boolean;
  signedIn: boolean;
  hasDriveToken: boolean;
  email: string | null;
  displayName: string | null;
}

export interface DriveUploadResult {
  id: string;
  name: string;
  webViewLink: string;
}


export interface ElectronDriveBridge {
  driveConfig?: () => Promise<{ configured: boolean }>;
  openSettings?: () => Promise<{ ok: boolean }>;
  onSettingsChanged?: (callback: (payload: { driveConfigured?: boolean }) => void) => () => void;
  youtubeSignIn?: () => Promise<{ accessToken: string; email: string | null; displayName: string | null }>;
  driveSignIn?: () => Promise<{ accessToken: string; email: string | null; displayName: string | null }>;
  saveMp4Native?: (defaultName: string, bytes: Uint8Array) => Promise<{ canceled: boolean; filePath?: string }>;
}

export function getElectronBridge(): ElectronDriveBridge | null {
  if (typeof window === 'undefined') return null;
  const b = (window as unknown as { studioSettings?: ElectronDriveBridge }).studioSettings;
  return b && typeof b.driveSignIn === 'function' ? b : null;
}

let electronDriveConfigured = false;

/**
 * Asks the desktop shell whether a Google Client ID is saved. Called at start-up, whenever the
 * Settings window saves, and when the app window regains focus, so the UI never stays stuck on
 * "not configured" after the user fills in the Client ID.
 */
export async function refreshElectronDriveConfig(): Promise<boolean> {
  const bridge = getElectronBridge();
  if (!bridge?.driveConfig) return electronDriveConfigured;
  try {
    const res = await bridge.driveConfig();
    const next = Boolean(res?.configured);
    if (next !== electronDriveConfigured) {
      electronDriveConfigured = next;
      notifyAuthListeners();
    }
  } catch {
    // keep the previous value
  }
  return electronDriveConfigured;
}

/** True when running inside the desktop app. */
export function hasDesktopBridge(): boolean {
  return getElectronBridge() !== null;
}

/** Opens the desktop Settings window (no-op in a normal browser). */
export function openDesktopSettings(): boolean {
  const bridge = getElectronBridge();
  if (!bridge?.openSettings) return false;
  void bridge.openSettings();
  return true;
}

if (typeof window !== 'undefined') {
  void refreshElectronDriveConfig();
  getElectronBridge()?.onSettingsChanged?.((payload) => {
    if (typeof payload?.driveConfigured === 'boolean') {
      electronDriveConfigured = payload.driveConfigured;
      notifyAuthListeners();
    }
    void refreshElectronDriveConfig();
  });
  window.addEventListener('focus', () => void refreshElectronDriveConfig());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshElectronDriveConfig();
  });
}

export function getGoogleClientId(): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return (env?.VITE_GOOGLE_CLIENT_ID || '').trim();
}

export function isGoogleDriveConfigured(): boolean {
  if (getElectronBridge()) return electronDriveConfigured;
  return getGoogleClientId().length > 10;
}

function notifyAuthListeners() {
  const state = getDriveAuthState();
  authListeners.forEach((cb) => cb(state));
}

export function getDriveAuthState(): DriveAuthState {
  const hasToken = Boolean(inMemoryDriveAccessToken);
  return {
    configured: isGoogleDriveConfigured(),
    signedIn: hasToken,
    hasDriveToken: hasToken,
    email: inMemoryUserEmail,
    displayName: inMemoryDisplayName,
  };
}

export function subscribeDriveAuth(callback: (state: DriveAuthState) => void): () => void {
  authListeners.add(callback);
  callback(getDriveAuthState());
  return () => {
    authListeners.delete(callback);
  };
}

interface GisTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

export interface GoogleOAuth2Api {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (resp: GisTokenResponse) => void;
    error_callback?: (err: { type?: string; message?: string }) => void;
  }) => GisTokenClient;
  revoke?: (token: string, done?: () => void) => void;
}

let gisLoadPromise: Promise<GoogleOAuth2Api> | null = null;

export function loadGoogleIdentityServices(): Promise<GoogleOAuth2Api> {
  const win = window as unknown as { google?: { accounts?: { oauth2?: GoogleOAuth2Api } } };
  if (win.google?.accounts?.oauth2) {
    return Promise.resolve(win.google.accounts.oauth2);
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<GoogleOAuth2Api>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => {
        const api = win.google?.accounts?.oauth2;
        if (api) resolve(api);
        else reject(new Error('Google Identity Services failed to initialize.'));
      });
      existing.addEventListener('error', () => reject(new Error('Could not load Google Sign-In script.')));
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      const api = win.google?.accounts?.oauth2;
      if (api) resolve(api);
      else reject(new Error('Google Identity Services failed to initialize.'));
    };
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Could not load Google Sign-In script. Check your internet connection.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export async function signInWithGoogleDrive(): Promise<DriveAuthState> {
  const electronBridge = getElectronBridge();
  if (electronBridge?.driveSignIn) {
    if (!(await refreshElectronDriveConfig())) {
      throw new Error(
        'Google Drive is not configured yet. Open Settings (File → Settings, or Cmd/Ctrl+,) and paste your Google Desktop Client ID.',
      );
    }
    const res = await electronBridge.driveSignIn();
    inMemoryDriveAccessToken = res.accessToken;
    inMemoryUserEmail = res.email;
    inMemoryDisplayName = res.displayName;
    electronDriveConfigured = true;
    notifyAuthListeners();
    return getDriveAuthState();
  }

  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error(
      'Google Drive is not configured yet. Add VITE_GOOGLE_CLIENT_ID to .env.local and restart the dev server.',
    );
  }

  const oauth2 = await loadGoogleIdentityServices();

  const token = await new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: `${DRIVE_FILE_SCOPE} https://www.googleapis.com/auth/userinfo.email`,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Google Drive sign-in was cancelled.'));
          return;
        }
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(new Error(err?.message || 'Google Sign-In popup was blocked or closed.'));
      },
    });
    client.requestAccessToken({ prompt: 'consent' });
  });

  inMemoryDriveAccessToken = token;

  // Best-effort fetch of user email for UI display
  try {
    const infoResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (infoResp.ok) {
      const info = (await infoResp.json()) as { email?: string; name?: string };
      inMemoryUserEmail = info.email || null;
      inMemoryDisplayName = info.name || null;
    }
  } catch {
    // non-fatal
  }

  notifyAuthListeners();
  return getDriveAuthState();
}

export async function signOutGoogleDrive(): Promise<void> {
  const token = inMemoryDriveAccessToken;
  inMemoryDriveAccessToken = null;
  inMemoryUserEmail = null;
  inMemoryDisplayName = null;
  notifyAuthListeners();

  if (token) {
    const win = window as unknown as { google?: { accounts?: { oauth2?: GoogleOAuth2Api } } };
    try {
      win.google?.accounts?.oauth2?.revoke?.(token);
    } catch {
      // ignore revoke errors
    }
  }
}

/**
 * Uploads the exported MP4 video directly to the user's Google Drive via resumable upload
 * using the in-memory OAuth access token (drive.file scope).
 */
export async function uploadMp4ToGoogleDrive(
  blob: Blob,
  filename: string,
  description: string,
  onProgress?: (pct: number) => void,
): Promise<DriveUploadResult> {
  if (!inMemoryDriveAccessToken) {
    const auth = await signInWithGoogleDrive();
    if (!auth.hasDriveToken || !inMemoryDriveAccessToken) {
      throw new Error('Please sign in with Google to grant Drive upload access.');
    }
  }

  const metadata = {
    name: filename,
    mimeType: blob.type || 'video/mp4',
    description,
  };

  onProgress?.(5);

  const initResp = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${inMemoryDriveAccessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': blob.type || 'video/mp4',
        'X-Upload-Content-Length': String(blob.size),
      },
      body: JSON.stringify(metadata),
    },
  );

  if (initResp.status === 401) {
    inMemoryDriveAccessToken = null;
    notifyAuthListeners();
    throw new Error('Google Drive session expired. Please click Save to Drive again.');
  }

  if (!initResp.ok) {
    const errText = await initResp.text();
    throw new Error(`Google Drive upload init failed (${initResp.status}): ${errText.slice(0, 160)}`);
  }

  const uploadUrl = initResp.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive did not return a resumable upload location.');
  }

  onProgress?.(20);

  const uploaded = await new Promise<DriveUploadResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', blob.type || 'video/mp4');

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        const pct = 20 + Math.round((ev.loaded / ev.total) * 76);
        onProgress?.(Math.min(96, pct));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = JSON.parse(xhr.responseText) as {
            id?: string;
            name?: string;
            webViewLink?: string;
          };
          onProgress?.(100);
          resolve({
            id: data.id || '',
            name: data.name || filename,
            webViewLink:
              data.webViewLink ||
              (data.id ? `https://drive.google.com/file/d/${data.id}/view` : 'https://drive.google.com'),
          });
        } catch {
          reject(new Error('Invalid response from Google Drive after upload.'));
        }
      } else if (xhr.status === 401) {
        inMemoryDriveAccessToken = null;
        notifyAuthListeners();
        reject(new Error('Google Drive authorization expired. Please sign in again.'));
      } else {
        reject(new Error(`Google Drive upload failed (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading video to Google Drive.'));
    xhr.send(blob);
  });

  return uploaded;
}
