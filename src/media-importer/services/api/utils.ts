// --- UTILS ---
// Helper: Convert array to TiddlyWiki list string "[[Item]] [[Item2]]"
export function makeList(array: any[] | undefined): string {
  if (!array || !Array.isArray(array) || array.length === 0) return '';
  return array
    .map(function (item) {
      // Support objects with `name` or plain strings
      const name =
        typeof item === 'string' ? item : item && item.name ? item.name : '';
      if (!name) return '';
      // Wrap items in double brackets for TiddlyWiki
      return '[[' + name.trim() + ']]';
    })
    .filter(Boolean)
    .join(' ');
}

// Helper: Format Date for TiddlyWiki modified field (returns Date object for standard TW serialization)
export function formatCustomDate(): Date {
  return new Date();
}

// Helper: Infer image MIME type from URL or path extension
export function inferImageMimeType(uri: string): string {
  const clean = (uri || '').split('?')[0].split('#')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  if (clean.endsWith('.avif')) return 'image/avif';
  return 'image/jpeg';
}

// Helper: Normalize provider IDs across search drafts and imported tiddlers
export function normalizeMediaId(
  mediaType: string,
  rawId: string | undefined,
): string {
  const trimmed = String(rawId || '').trim();
  if (!trimmed) return '';
  if (mediaType === 'Comic') {
    const match = trimmed.match(/4050-(\d+)/);
    if (match) return match[1];
  }
  return trimmed;
}

// Helper: Clean HTML tags and markdown footnotes from API descriptions
export function stripHtml(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .trim();
}

let jsonpSeq = 0;

// --- HELPER: JSONP (For ComicVine) with timeout & monotonic callback ID ---
export function fetchJSONP(url: string, timeoutMs = 12000): Promise<any> {
  return new Promise(function (resolve, reject) {
    jsonpSeq += 1;
    const callbackName = 'cv_jsonp_' + jsonpSeq + '_' + Date.now();
    let settled = false;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      delete (window as any)[callbackName];
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('JSONP request timed out'));
    }, timeoutMs);

    (window as any)[callbackName] = function (data: any) {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(data);
    };

    const script = document.createElement('script');
    script.src = url + '&json_callback=' + callbackName;
    script.onerror = function () {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('JSONP request failed'));
    };
    document.body.appendChild(script);
  });
}

// --- HELPER: GraphQL (For AniList) with HTTP and GraphQL error checks ---
export function fetchGraphQL(query: string, variables: any): Promise<any> {
  return fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ query: query, variables: variables }),
  }).then(async r => {
    if (!r.ok) {
      throw new Error(`HTTP ${r.status}`);
    }
    const payload = await r.json();
    if (Array.isArray(payload?.errors) && payload.errors.length > 0) {
      throw new Error(payload.errors[0]?.message || 'GraphQL request failed');
    }
    return payload;
  });
}

const hostQueues = new Map<string, Promise<any>>();
const hostLastCompleted = new Map<string, number>();

// --- HELPER: Fetch JSON with automatic retry, exponential backoff, and per-host rate-limit queueing ---
export function fetchJsonWithRetry(
  url: string,
  retries = 4,
  delayMs = 800,
  minIntervalMs = 0,
): Promise<any> {
  const doRequest = (): Promise<any> => {
    return fetch(url, {
      headers: {
        Accept: 'application/json',
      },
    }).then(res => {
      if (!res.ok) {
        if ((res.status === 503 || res.status === 429) && retries > 0) {
          const nextDelay = Math.max(delayMs, minIntervalMs);
          return new Promise(resolve => setTimeout(resolve, nextDelay)).then(
            () =>
              fetchJsonWithRetry(
                url,
                retries - 1,
                Math.round(delayMs * 1.6),
                minIntervalMs,
              ),
          );
        }
        throw new Error(`HTTP ${res.status}`);
      }
      return res.json();
    });
  };

  if (minIntervalMs <= 0) {
    return doRequest();
  }

  let hostKey = 'default';
  try {
    hostKey = new URL(url).hostname;
  } catch {
    hostKey = url.split('/')[2] || 'default';
  }

  const prev = hostQueues.get(hostKey) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(() => {
      const last = hostLastCompleted.get(hostKey) || 0;
      const elapsed = Date.now() - last;
      const waitMs = Math.max(0, minIntervalMs - elapsed);
      return waitMs > 0
        ? new Promise(resolve => setTimeout(resolve, waitMs))
        : Promise.resolve();
    })
    .then(() => doRequest())
    .finally(() => {
      hostLastCompleted.set(hostKey, Date.now());
    });

  hostQueues.set(hostKey, next);
  return next;
}

// Helper: Calculate pagination slicing for APIs with fixed page sizes (e.g., TMDB returns 20)
export function getPagedSlice(
  uiPage: number,
  uiPageSize: number,
  apiPageSize: number,
) {
  const p = uiPage || 1;
  const globalStart = (p - 1) * uiPageSize;
  const apiPage = Math.floor(globalStart / apiPageSize) + 1;
  const sliceStart = globalStart % apiPageSize;
  const sliceEnd = sliceStart + uiPageSize;
  return { apiPage, start: sliceStart, end: sliceEnd };
}
