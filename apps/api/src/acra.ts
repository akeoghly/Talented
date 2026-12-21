/**
 * Automatic check of an organisation's UEN against ACRA's corporate entity
 * data, published free on data.gov.sg (B7, F11). It helps the reviewer; it
 * doesn't verify anyone by itself: a person always decides.
 */

export interface AcraResult {
  found: boolean;
  entityName?: string;
  entityStatus?: string;
}

export type AcraLookup = (uen: string) => Promise<AcraResult>;

/** Looks a UEN up in each configured data.gov.sg table until one has it. */
export function dataGovAcraLookup(resourceIds: string[], fetchImpl: typeof fetch = fetch): AcraLookup {
  return async (uen) => {
    if (!resourceIds.length) throw new Error('ACRA check not configured (ACRA_RESOURCE_IDS)');
    for (const id of resourceIds) {
      const url = new URL('https://data.gov.sg/api/action/datastore_search');
      url.searchParams.set('resource_id', id);
      url.searchParams.set('filters', JSON.stringify({ uen }));
      url.searchParams.set('limit', '1');
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`data.gov.sg answered ${res.status}`);
      const body = (await res.json()) as { result?: { records?: Array<Record<string, unknown>> } };
      const rec = body.result?.records?.[0];
      if (rec) {
        const pick = (...keys: string[]) => keys.map((k) => rec[k]).find((v): v is string => typeof v === 'string' && v.length > 0);
        return { found: true, entityName: pick('entity_name', 'ENTITY_NAME'), entityStatus: pick('uen_status_desc', 'entity_status_description', 'entity_status') };
      }
    }
    return { found: false };
  };
}

const SUFFIXES = /\b(pte|ltd|private|limited|llp|llc|inc|company|co|singapore|sg)\b/g;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(SUFFIXES, ' ').replace(/\s+/g, ' ').trim();

/** Whether the name an organisation gave matches its registered name, ignoring "Pte Ltd" and punctuation. */
export function namesMatch(given: string, registered: string): boolean {
  const a = norm(given), b = norm(registered);
  return !!a && !!b && (a === b || a.includes(b) || b.includes(a));
}
