import { afterEach, describe, expect, it, vi } from 'vitest';
import { listIncomes, setIncomeArchive } from './incomeApi';

afterEach(() => vi.unstubAllGlobals());

describe('Income API module', () => {
  it('sends the archive view with the other list filters and the abort signal', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);
    const { signal } = new AbortController();

    await listIncomes({
      archived: true,
      page: 2,
      per_page: 8,
      q: 'client & co',
      category: 'Freelance',
      from: '',
      to: '',
      sort_by: 'received_on',
      sort_order: 'desc',
    }, signal);

    const [[url, options]] = fetchMock.mock.calls;
    const parsed = new URL(url, 'http://localhost');
    expect(parsed.pathname).toBe('/api/incomes');
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      archived: 'true', page: '2', per_page: '8', q: 'client & co', category: 'Freelance',
      sort_by: 'received_on', sort_order: 'desc',
    });
    expect(options.signal).toBe(signal);
  });

  it.each([true, false])('sets the archive state to %s using PATCH', async (archived) => {
    const record = { id: 'income-1', archived };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(record)));
    vi.stubGlobal('fetch', fetchMock);

    await expect(setIncomeArchive('income-1', archived)).resolves.toEqual(record);
    expect(fetchMock).toHaveBeenCalledWith('/api/incomes/income-1/archive', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archived }),
    });
  });

  it('reports the API error when the record is missing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ error: 'Income record not found' }), { status: 404 },
    )));

    await expect(setIncomeArchive('missing', true)).rejects.toThrow('Income record not found');
  });
});
