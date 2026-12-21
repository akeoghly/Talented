import { describe, expect, it } from 'vitest';
import { dataGovAcraLookup, namesMatch } from './acra';

describe('ACRA check', () => {
  it('matches names ignoring company suffixes and punctuation', () => {
    expect(namesMatch('Northbay Films', 'NORTHBAY FILMS PTE. LTD.')).toBe(true);
    expect(namesMatch('Starlight Talent Management', 'STARLIGHT TALENT MANAGEMENT PRIVATE LIMITED')).toBe(true);
    expect(namesMatch('Star Search Asia', 'NORTHBAY FILMS PTE. LTD.')).toBe(false);
    expect(namesMatch('Pte Ltd', 'Pte Ltd')).toBe(false);
  });

  it('reads data.gov.sg datastore results and tries each table', async () => {
    const asked: string[] = [];
    const fake = (async (url: URL) => {
      asked.push(url.searchParams.get('resource_id')!);
      const hit = url.searchParams.get('resource_id') === 'd_b';
      return new Response(JSON.stringify({ success: true, result: { records: hit ? [{ uen: '201912345K', entity_name: 'NORTHBAY FILMS PTE. LTD.', uen_status_desc: 'Registered' }] : [] } }));
    }) as unknown as typeof fetch;
    const lookup = dataGovAcraLookup(['d_a', 'd_b', 'd_c'], fake);
    expect(await lookup('201912345K')).toEqual({ found: true, entityName: 'NORTHBAY FILMS PTE. LTD.', entityStatus: 'Registered' });
    expect(asked).toEqual(['d_a', 'd_b']);
    await expect(dataGovAcraLookup([], fake)('x')).rejects.toThrow('not configured');
  });
});
