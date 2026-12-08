import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, queryString, request } from './http';

function respond(status: number, body?: unknown) {
  return vi.fn<typeof fetch>().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) throw new SyntaxError('No JSON body');
      return body;
    },
  } as Response);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('queryString', () => {
  it('leaves out empty strings and false, and keeps zero and true', () => {
    expect(queryString({ q: '', page: 0, overdue: false, status: 'open', all: true })).toBe(
      'page=0&status=open&all=true',
    );
  });

  it('encodes values', () => {
    expect(queryString({ q: 'Acme & Co' })).toBe('q=Acme+%26+Co');
  });
});

describe('request', () => {
  it('sends JSON bodies with a content type and decodes the response', async () => {
    const fetchMock = respond(201, { id: 'one' });
    vi.stubGlobal('fetch', fetchMock);

    await expect(request('/api/things', { method: 'POST', body: '{}' })).resolves.toEqual({ id: 'one' });
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it('sends no content type without a body', async () => {
    const fetchMock = respond(200, []);
    vi.stubGlobal('fetch', fetchMock);

    await request('/api/things');
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({});
  });

  it('returns nothing for 204 No Content', async () => {
    vi.stubGlobal('fetch', respond(204));
    await expect(request('/api/things/1', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('throws an ApiError with the backend message and status', async () => {
    vi.stubGlobal('fetch', respond(409, { error: 'An invoice with this number already exists' }));

    const error = await request('/api/invoices').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 409,
      message: 'An invoice with this number already exists',
    });
  });

  it.each([
    ['a body that is not JSON', undefined],
    ['a body without an error message', { detail: 'nope' }],
  ])('falls back to the status for %s', async (_, body) => {
    vi.stubGlobal('fetch', respond(500, body));
    await expect(request('/api/invoices')).rejects.toThrow('Request failed (500)');
  });
});
