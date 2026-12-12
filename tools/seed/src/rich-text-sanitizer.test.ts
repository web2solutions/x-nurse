import { describe, expect, it } from 'bun:test';
import RichTextSanitizer from './rich-text-sanitizer.ts';

describe('RichTextSanitizer (006/T-011, FR-008, AC-008.1)', () => {
  const sanitizer = new RichTextSanitizer();

  it('removes a script element with its code', () => {
    const dirty = '<p>guide</p><script>window.exfil = true;</script>';
    const clean = sanitizer.sanitize(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('window.exfil');
  });

  it('removes inline event handlers', () => {
    const dirty = '<p onclick="steal()">text</p><img src="x" onerror="steal()">';
    const clean = sanitizer.sanitize(dirty);
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('onerror');
    expect(clean).not.toContain('steal()');
  });

  it('removes style elements and style attributes', () => {
    const dirty = '<style>body { display: none; }</style><p style="color: red">text</p>';
    const clean = sanitizer.sanitize(dirty);
    expect(clean).not.toContain('<style');
    expect(clean).not.toContain('display: none');
    expect(clean).not.toContain('style=');
  });

  it('removes external embeds', () => {
    const dirty = '<iframe src="https://evil.example/x"></iframe>'
      + '<object data="https://evil.example/y"></object>'
      + '<embed src="https://evil.example/z">';
    const clean = sanitizer.sanitize(dirty);
    expect(clean).not.toContain('<iframe');
    expect(clean).not.toContain('<object');
    expect(clean).not.toContain('<embed');
    expect(clean).not.toContain('evil.example');
  });

  it('keeps allowed formatting elements', () => {
    const dirty = '<h2>Title</h2><p>A <strong>bold</strong> and <em>emphasized</em> sentence.</p>'
      + '<ul><li>one</li><li>two</li></ul>';
    const clean = sanitizer.sanitize(dirty);
    expect(clean).toContain('<h2>Title</h2>');
    expect(clean).toContain('<strong>bold</strong>');
    expect(clean).toContain('<em>emphasized</em>');
    expect(clean).toContain('<li>one</li>');
  });

  it('keeps links but only safe href protocols', () => {
    const study = '<a href="https://pubmed.example/1">study</a>';
    // eslint-disable-next-line no-script-url -- hostile input the sanitizer must strip
    const trap = '<a href="javascript:alert(1)">trap</a>';
    const clean = sanitizer.sanitize(study + trap);
    expect(clean).toContain('href="https://pubmed.example/1"');
    // eslint-disable-next-line no-script-url -- the sanitized output must not keep the scheme
    expect(clean).not.toContain('javascript:');
    expect(clean).not.toContain('alert(1)');
  });

  it('returns plain text unchanged', () => {
    const text = 'just words, no markup at all';
    expect(sanitizer.sanitize(text)).toBe(text);
  });

  it('survives hostile nesting without keeping executable markup', () => {
    const dirty = '<p><script><p>nested</p></script><a href="#" onmouseover="x()">l</a></p>';
    const clean = sanitizer.sanitize(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onmouseover');
  });
});
