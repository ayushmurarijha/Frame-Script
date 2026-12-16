import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

// OAuth access token kept strictly in JS memory (never persisted to localStorage/sessionStorage)
let inMemoryDriveAccessToken: string | null = null;

function getFirebaseAuth() {
  const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  return getAuth(app);
}

export interface DriveAuthState {
  signedIn: boolean;
  hasDriveToken: boolean;
  email: string | null;
  displayName: string | null;
}

export function getDriveAuthState(): DriveAuthState {
  const auth = getFirebaseAuth();
  const user: User | null = auth.currentUser;
  return {
    signedIn: Boolean(user),
    hasDriveToken: Boolean(user && inMemoryDriveAccessToken),
    email: user?.email || null,
    displayName: user?.displayName || null,
  };
}

export function subscribeDriveAuth(callback: (state: DriveAuthState) => void): () => void {
  const auth = getFirebaseAuth();
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      inMemoryDriveAccessToken = null;
    }
    callback({
      signedIn: Boolean(user),
      hasDriveToken: Boolean(user && inMemoryDriveAccessToken),
      email: user?.email || null,
      displayName: user?.displayName || null,
    });
  });
}

export async function signInWithGoogleDrive(): Promise<DriveAuthState> {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_FILE_SCOPE);
  provider.setCustomParameters({ prompt: 'consent select_account' });

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken || null;
  if (!accessToken) {
    throw new Error('Google sign-in completed, but Drive permission was not granted.');
  }
  inMemoryDriveAccessToken = accessToken;

  return {
    signedIn: true,
    hasDriveToken: true,
    email: result.user.email || null,
    displayName: result.user.displayName || null,
  };
}

export async function signOutGoogleDrive(): Promise<void> {
  inMemoryDriveAccessToken = null;
  const auth = getFirebaseAuth();
  await signOut(auth);
}

export interface DriveUploadResult {
  id: string;
  name: string;
  webViewLink: string;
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
    throw new Error('Google Drive session expired. Please click Sign in with Google again.');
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

  // Upload MP4 binary via XHR so browsers report smooth upload progress events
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
