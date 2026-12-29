import { useCallback, useEffect, useState } from 'react';

export const seasons = {
  'spring-summer': 'Spring / Summer',
  'fall-winter': 'Fall / Winter',
  'resort': 'Resort',
  'pre-fall': 'Pre-Fall',
  'other': 'Other',
} as const;

export type Season = keyof typeof seasons;
export type Page<T> = { items: T[]; page: number; size: number; totalElements: number; totalPages: number };
export type Designer = { id: number; name: string; country: string | null; yearFounded: number | null };
export type Collection = {
  id: number; designerId: number; designerName: string; title: string; season: Season; year: number;
  collectionType: string; sourceUrl: string; developmentFixture: boolean;
};
export type ImageAsset = {
  url: string; sourceUrl: string; credit: string; license: string; rightsStatus: 'approved' | 'development-fixture';
  width: number; height: number; altText: string;
};
export type Attribute = { category: string; slug: string; label: string };
export type Look = {
  id: number; title: string; lookNumber: number | null; description: string | null;
  collection: Collection; image: ImageAsset; attributes: Attribute[];
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type LoadState<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error'; error: ApiError };

const loading = { status: 'loading' } as const;

async function get<T>(url: string, signal: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json, application/problem+json' }, signal });
  } catch {
    throw new ApiError(0, 'The archive is currently unreachable.');
  }
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    const detail = typeof problem?.detail === 'string' ? problem.detail : undefined;
    throw new ApiError(response.status, detail ?? 'The archive could not complete this request.');
  }
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new ApiError(0, 'The archive API returned an unexpected response.');
  }
  return response.json();
}

export function useApi<T>(url: string, enabled = true) {
  const [snapshot, setSnapshot] = useState<{ url: string; result: LoadState<T> }>();
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setSnapshot(undefined);
    setAttempt(previous => previous + 1);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    get<T>(url, controller.signal).then(
      data => { if (!controller.signal.aborted) setSnapshot({ url, result: { status: 'ready', data } }); },
      error => {
        if (!controller.signal.aborted) {
          const issue = error instanceof ApiError ? error : new ApiError(0, 'The archive response could not be read.');
          setSnapshot({ url, result: { status: 'error', error: issue } });
        }
      },
    );
    return () => controller.abort();
  }, [url, attempt, enabled]);

  return { result: snapshot?.url === url ? snapshot.result : loading, retry };
}

export function archiveUrl(params: Record<string, string | number>) {
  return '/archive?' + new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)]));
}

