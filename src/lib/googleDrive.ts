import {
  GoogleAuthProvider,
  User,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
} from 'firebase/auth';
import { auth } from './firebase';

export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
] as const;

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
export const FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  iconLink?: string;
  parents?: string[];
}

export class DriveApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

// In-memory cache only (never stored in localStorage or sessionStorage).
let cachedDriveAccessToken: string | null = null;
let cachedDriveEmail: string | null = null;

// Always clear the cached Drive token when the Firebase Auth user signs out.
onAuthStateChanged(auth, (user: User | null) => {
  if (!user) {
    cachedDriveAccessToken = null;
    cachedDriveEmail = null;
  }
});

export function getCachedDriveToken(): string | null {
  return cachedDriveAccessToken;
}

export function getCachedDriveEmail(): string | null {
  return cachedDriveEmail;
}

export function clearDriveToken(): void {
  cachedDriveAccessToken = null;
  cachedDriveEmail = null;
}

function buildDriveProvider(loginHint?: string | null): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of GOOGLE_DRIVE_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = {
    prompt: 'consent',
  };
  if (loginHint) {
    params.login_hint = loginHint;
  }
  provider.setCustomParameters(params);
  return provider;
}

export async function connectGoogleDrive(): Promise<{
  accessToken: string;
  email: string;
}> {
  const currentUser = auth.currentUser;
  const provider = buildDriveProvider(currentUser?.email);

  try {
    const result = currentUser
      ? await reauthenticateWithPopup(currentUser, provider)
      : await signInWithPopup(auth, provider);

    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Não foi possível obter autorização temporária para o Google Drive. Permita pop-ups e tente novamente.'
      );
    }

    cachedDriveAccessToken = credential.accessToken;
    cachedDriveEmail = result.user.email || currentUser?.email || '';
    return {
      accessToken: cachedDriveAccessToken,
      email: cachedDriveEmail,
    };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (code === 'auth/popup-blocked') {
      throw new Error(
        'O navegador bloqueou a janela de autorização do Google Drive. Libere pop-ups para este site (ou abra fora do modo embutido) e tente novamente.'
      );
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Autorização do Google Drive cancelada antes da conclusão.');
    }
    if (code === 'auth/user-mismatch') {
      throw new Error('Selecione a mesma conta Google usada no login do ALMOX.');
    }
    throw err instanceof Error
      ? err
      : new Error('Falha ao conectar com o Google Drive.');
  }
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function parseDriveError(res: Response): Promise<DriveApiError> {
  if (res.status === 401) {
    clearDriveToken();
    return new DriveApiError(
      401,
      'A sessão do Google Drive expirou. Reconecte sua conta Google para continuar.'
    );
  }
  let detail = `Erro ao comunicar com o Google Drive (${res.status}).`;
  try {
    const body = await res.json();
    if (body?.error?.message) {
      detail = body.error.message;
    }
  } catch {
    // ignore invalid json
  }
  if (res.status === 403) {
    return new DriveApiError(
      403,
      `Permissão insuficiente no Google Drive (${detail}).`
    );
  }
  return new DriveApiError(res.status, detail);
}

export async function listDriveFiles(params: {
  token: string;
  folderId?: string;
  search?: string;
  pageSize?: number;
}): Promise<DriveFileItem[]> {
  const { token, folderId = 'root', search = '', pageSize = 60 } = params;
  const clauses: string[] = ['trashed = false'];
  const trimmed = search.trim();

  if (trimmed) {
    clauses.push(`name contains '${escapeDriveQueryValue(trimmed)}'`);
  } else {
    clauses.push(`'${escapeDriveQueryValue(folderId)}' in parents`);
  }

  const url = new URL(`${DRIVE_API_BASE}/files`);
  url.searchParams.set('q', clauses.join(' and '));
  url.searchParams.set('pageSize', String(Math.min(Math.max(pageSize, 1), 100)));
  url.searchParams.set('orderBy', 'folder,modifiedTime desc');
  url.searchParams.set(
    'fields',
    'files(id,name,mimeType,size,modifiedTime,webViewLink,iconLink,parents)'
  );
  url.searchParams.set('supportsAllDrives', 'true');
  url.searchParams.set('includeItemsFromAllDrives', 'true');

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return Array.isArray(data.files) ? data.files : [];
}

export async function createDriveFolder(params: {
  token: string;
  name: string;
  parentId?: string;
}): Promise<DriveFileItem> {
  const { token, name, parentId = 'root' } = params;
  const metadata = {
    name: name.trim(),
    mimeType: FOLDER_MIME,
    parents: [parentId],
  };

  const res = await fetch(`${DRIVE_API_BASE}/files?fields=id,name,mimeType,modifiedTime,webViewLink,parents`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(metadata),
  });

  if (!res.ok) {
    throw await parseDriveError(res);
  }
  return (await res.json()) as DriveFileItem;
}

export async function uploadBlobToDrive(params: {
  token: string;
  name: string;
  blob: Blob;
  mimeType?: string;
  parentId?: string;
}): Promise<DriveFileItem> {
  const { token, name, blob, mimeType, parentId = 'root' } = params;
  const metadata = {
    name: name.trim(),
    parents: [parentId],
    ...(mimeType ? { mimeType } : {}),
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', blob, name.trim());

  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink,parents`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    }
  );

  if (!res.ok) {
    throw await parseDriveError(res);
  }
  return (await res.json()) as DriveFileItem;
}

export async function renameDriveFile(params: {
  token: string;
  fileId: string;
  newName: string;
}): Promise<DriveFileItem> {
  const { token, fileId, newName } = params;
  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,modifiedTime,webViewLink,parents`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: newName.trim() }),
    }
  );
  if (!res.ok) {
    throw await parseDriveError(res);
  }
  return (await res.json()) as DriveFileItem;
}

export async function trashDriveFile(params: {
  token: string;
  fileId: string;
}): Promise<void> {
  const { token, fileId } = params;
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ trashed: true }),
  });
  if (!res.ok) {
    throw await parseDriveError(res);
  }
}

export async function downloadDriveFile(params: {
  token: string;
  file: DriveFileItem;
}): Promise<void> {
  const { token, file } = params;
  let url = `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}?alt=media`;
  let fileName = file.name;

  if (file.mimeType === 'application/vnd.google-apps.document') {
    url = `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}/export?mimeType=application/pdf`;
    fileName = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  } else if (file.mimeType === 'application/vnd.google-apps.spreadsheet') {
    url = `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}/export?mimeType=application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`;
    fileName = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  } else if (file.mimeType === 'application/vnd.google-apps.presentation') {
    url = `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}/export?mimeType=application/pdf`;
    fileName = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  }

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw await parseDriveError(res);
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}
