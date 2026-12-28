/**
 * Direct YouTube upload (YouTube Data API v3, resumable `videos.insert`).
 *
 * Videos are always created as Private or Unlisted drafts so nothing goes public by accident.
 * Sign-in uses the same Google Desktop Client ID as Drive: in the desktop app through the
 * system browser (loopback OAuth), in a normal browser through Google Identity Services.
 * The YouTube Data API v3 must be enabled in the same Google Cloud project.
 */
import { getElectronBridge, getGoogleClientId, loadGoogleIdentityServices, refreshElectronDriveConfig } from './googleDrive.ts';

export const YOUTUBE_UPLOAD_SCOPE = 'https://www.googleapis.com/auth/youtube.upload';

export type YouTubePrivacy = 'private' | 'unlisted';

export interface YouTubeDraftInput {
  title: string;
  description: string;
  tags?: string[];
  privacy?: YouTubePrivacy;
  /** YouTube category id. 27 = Education, 22 = People & Blogs, 25 = News & Politics. */
  categoryId?: string;
}

export interface YouTubeVideoMetadata {
  snippet: {
    title: string;
    description: string;
    tags: string[];
    categoryId: string;
  };
  status: {
    privacyStatus: YouTubePrivacy;
    selfDeclaredMadeForKids: false;
  };
}

export interface YouTubeUploadResult {
  id: string;
  url: string;
  studioUrl: string;
}

const MAX_TITLE_CHARS = 100;
const MAX_DESCRIPTION_BYTES = 4900;
const MAX_TAG_CHARS_TOTAL = 480;

const stripAngle = (text: string): string => text.replace(/[<>]/g, '');

function truncateUtf8(text: string, maxBytes: number): string {
  const enc = new TextEncoder();
  if (enc.encode(text).length <= maxBytes) return text;
  let out = text;
  while (out.length > 0 && enc.encode(out).length > maxBytes) {
    out = out.slice(0, Math.max(0, out.length - Math.max(1, Math.ceil(out.length * 0.02))));
  }
  return out.trimEnd();
}

/** Builds a request body that obeys YouTube's field limits (title, description size, tag budget). */
export function buildYouTubeVideoMetadata(input: YouTubeDraftInput): YouTubeVideoMetadata {
  const title = stripAngle((input.title || '').replace(/\s+/g, ' ').trim()).slice(0, MAX_TITLE_CHARS) || 'Untitled video';
  const description = truncateUtf8(stripAngle(input.description || ''), MAX_DESCRIPTION_BYTES);

  const tags: string[] = [];
  let tagChars = 0;
  const seen = new Set<string>();
  for (const raw of input.tags || []) {
    const tag = stripAngle(String(raw)).replace(/[,#]/g, ' ').replace(/\s+/g, ' ').trim();
    const key = tag.toLowerCase();
    if (!tag || tag.length > 60 || seen.has(key)) continue;
    // YouTube counts quotes around multi-word tags toward the 500 character budget.
    const cost = tag.length + (tag.includes(' ') ? 2 : 0) + 1;
    if (tagChars + cost > MAX_TAG_CHARS_TOTAL) break;
    seen.add(key);
    tags.push(tag);
    tagChars += cost;
  }

  return {
    snippet: { title, description, tags, categoryId: input.categoryId || '27' },
    status: {
      privacyStatus: input.privacy === 'unlisted' ? 'unlisted' : 'private',
      selfDeclaredMadeForKids: false,
    },
  };
}

let youtubeToken: string | null = null;

export function isYouTubeSignedIn(): boolean {
  return Boolean(youtubeToken);
}

export function signOutYouTube(): void {
  youtubeToken = null;
}

/** True when a Google Client ID is available (desktop settings or VITE_GOOGLE_CLIENT_ID). */
export async function isYouTubeConfigured(): Promise<boolean> {
  if (getElectronBridge()) return refreshElectronDriveConfig();
  return getGoogleClientId().length > 10;
}

export async function signInWithYouTube(): Promise<void> {
  const bridge = getElectronBridge();
  if (bridge?.youtubeSignIn) {
    if (!(await refreshElectronDriveConfig())) {
      throw new Error('Add your Google Desktop Client ID in Settings first (File → Settings, or Cmd/Ctrl+,).');
    }
    const res = await bridge.youtubeSignIn();
    youtubeToken = res.accessToken;
    return;
  }

  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error('YouTube upload is not configured yet. Add VITE_GOOGLE_CLIENT_ID to .env.local and restart the dev server.');
  }
  const oauth2 = await loadGoogleIdentityServices();
  youtubeToken = await new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: YOUTUBE_UPLOAD_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'YouTube sign-in was cancelled.'));
          return;
        }
        resolve(resp.access_token);
      },
      error_callback: (err) => reject(new Error(err?.message || 'YouTube sign-in popup was blocked or closed.')),
    });
    client.requestAccessToken({ prompt: 'consent' });
  });
}

function explainYouTubeError(status: number, body: string): string {
  const text = body.slice(0, 400);
  if (/quotaExceeded/i.test(text)) return 'YouTube daily upload quota is used up. It resets at midnight Pacific time; try again tomorrow.';
  if (/youtubeSignupRequired|channelNotFound/i.test(text)) return 'This Google account has no YouTube channel yet. Create one at youtube.com and try again.';
  if (/accessNotConfigured|has not been used in project|SERVICE_DISABLED/i.test(text)) {
    return 'YouTube Data API v3 is not enabled in your Google Cloud project. Enable it in the Cloud Console and try again.';
  }
  if (status === 401) return 'YouTube session expired. Click upload again to sign in.';
  if (status === 403) return `YouTube refused the upload (403). ${text}`;
  return `YouTube upload failed (${status}). ${text}`;
}

/**
 * Uploads `blob` as a private/unlisted video. Uses the resumable protocol so large MP4s work
 * and progress can be shown.
 */
export async function uploadVideoToYouTube(
  blob: Blob,
  input: YouTubeDraftInput,
  onProgress?: (pct: number) => void,
): Promise<YouTubeUploadResult> {
  if (!youtubeToken) await signInWithYouTube();
  if (!youtubeToken) throw new Error('YouTube sign-in did not return an access token.');

  const metadata = buildYouTubeVideoMetadata(input);
  onProgress?.(3);

  const init = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${youtubeToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': blob.type || 'video/mp4',
        'X-Upload-Content-Length': String(blob.size),
      },
      body: JSON.stringify(metadata),
    },
  );
  if (!init.ok) {
    if (init.status === 401) youtubeToken = null;
    throw new Error(explainYouTubeError(init.status, await init.text()));
  }
  const uploadUrl = init.headers.get('Location');
  if (!uploadUrl) throw new Error('YouTube did not return an upload location.');
  onProgress?.(8);

  const videoId = await new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', blob.type || 'video/mp4');
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) onProgress?.(Math.min(97, 8 + Math.round((ev.loaded / ev.total) * 89)));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = JSON.parse(xhr.responseText) as { id?: string };
          if (!data.id) throw new Error('missing id');
          onProgress?.(100);
          resolve(data.id);
        } catch {
          reject(new Error('YouTube accepted the file but returned an unexpected response.'));
        }
      } else {
        if (xhr.status === 401) youtubeToken = null;
        reject(new Error(explainYouTubeError(xhr.status, xhr.responseText || '')));
      }
    };
    xhr.onerror = () => reject(new Error('Network error while uploading to YouTube.'));
    xhr.send(blob);
  });

  return {
    id: videoId,
    url: `https://youtu.be/${videoId}`,
    studioUrl: `https://studio.youtube.com/video/${videoId}/edit`,
  };
}

/**
 * Sets a custom thumbnail. Needs a phone-verified channel; callers should treat a failure as
 * non-fatal because the video itself is already uploaded.
 */
export async function setYouTubeThumbnail(videoId: string, image: Blob): Promise<void> {
  if (!youtubeToken) throw new Error('Sign in to YouTube first.');
  if (image.size > 2 * 1024 * 1024) throw new Error('Thumbnail must be under 2 MB.');
  const res = await fetch(
    `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${youtubeToken}`, 'Content-Type': image.type || 'image/jpeg' },
      body: image,
    },
  );
  if (!res.ok) throw new Error(explainYouTubeError(res.status, await res.text()));
}
