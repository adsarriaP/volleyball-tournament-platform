import { useAuthStore } from '../store/useAuthStore';

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL ?? 'http://localhost:3005'
)
  .trim()
  .replace(/\/+$/, '');

export function resolveTeamLogoUrl(logoUrl?: string | null): string | null {
  const trimmed = logoUrl?.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  return `${API_BASE_URL}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

/**
 * Optimiza y redimensiona el escudo en cliente (máx. 256x256 px preservando transparencia)
 * para cargas rápidas y livianas en cualquier red móvil o almacenamiento persistente.
 */
export async function optimizeLogoImageFile(
  file: File,
  maxDimension = 256,
): Promise<File> {
  if (typeof document === 'undefined' || !file.type.startsWith('image/')) {
    return file;
  }

  return new Promise<File>((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      try {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        const outputType =
          file.type === 'image/jpeg' || file.type === 'image/jpg'
            ? 'image/jpeg'
            : 'image/png';
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file);
              return;
            }
            const ext = outputType === 'image/jpeg' ? '.jpg' : '.png';
            const cleanBase = file.name.replace(/\.[^/.]+$/, '') || 'escudo';
            resolve(
              new File([blob], `${cleanBase}${ext}`, { type: outputType }),
            );
          },
          outputType,
          0.88,
        );
      } catch {
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

export function normalizeExternalUrl(url?: string | null): string | null {
  const trimmed = url?.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export async function apiFetch<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const token = useAuthStore.getState().token;
  const headers = new Headers(options.headers ?? {});

  const isFormData =
    typeof FormData !== 'undefined' && options.body instanceof FormData;

  if (!headers.has('Content-Type') && options.body && !isFormData) {
    headers.set('Content-Type', 'application/json');
  }

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    if (response.status === 401 && token && !endpoint.startsWith('/auth/login')) {
      useAuthStore.getState().logout();
    }

    let errorMessage = `Error HTTP ${response.status}`;
    try {
      const errBody = await response.json();
      if (errBody?.message) {
        errorMessage = Array.isArray(errBody.message)
          ? errBody.message.join(', ')
          : errBody.message;
      }
    } catch {
      // Ignorar si no es JSON
    }
    throw new Error(errorMessage);
  }

  return (await response.json()) as T;
}
