import { describe, expect, test } from 'bun:test';
import SourceHostGroups from './source-groups';

describe('039/FR-029 source host groups', () => {
  test('039/AC-029.1 several URLs of one host form one group', () => {
    const groups = new SourceHostGroups([
      { host: 'en.wikipedia.org', url: 'https://en.wikipedia.org/wiki/Carrot' },
      { host: 'en.wikipedia.org', url: 'https://en.wikipedia.org/wiki/Tofu' },
    ]).groups();
    expect(groups).toHaveLength(1);
    expect(groups[0]?.host).toBe('en.wikipedia.org');
    expect(groups[0]?.rows.map((row) => row.url)).toEqual([
      'https://en.wikipedia.org/wiki/Carrot',
      'https://en.wikipedia.org/wiki/Tofu',
    ]);
    expect(SourceHostGroups.pageCount(2)).toBe('2 páginas');
  });

  test('039/AC-029.4 a later URL joins the host already grouped', () => {
    const first = [
      { host: '127.0.0.1:18742', url: 'http://127.0.0.1:18742/banana' },
      { host: '127.0.0.1:18742', url: 'http://127.0.0.1:18742/carrot' },
    ];
    const next = new SourceHostGroups([
      ...first,
      { host: '127.0.0.1:18742', url: 'http://127.0.0.1:18742/spinach' },
    ]).groups();
    expect(next).toHaveLength(1);
    expect(next[0]?.rows).toHaveLength(3);
    expect(next[0]?.rows[2]?.url).toBe('http://127.0.0.1:18742/spinach');
  });

  test('empty host takes the host from the URL, otherwise Origem sem host', () => {
    const groups = new SourceHostGroups([
      { host: '', url: 'https://en.wikipedia.org/wiki/Banana' },
      { host: '', url: 'not-a-url' },
    ]).groups();
    expect(groups.find((group) => group.host === 'en.wikipedia.org')?.rows).toHaveLength(1);
    expect(groups.find((group) => group.host === 'Origem sem host')?.rows[0]?.url).toBe('not-a-url');
  });
});
