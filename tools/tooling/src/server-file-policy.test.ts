import { describe, expect, it } from 'bun:test';
import ServerFilePolicy from './server-file-policy.ts';

const svg = (content: string) => `<svg xmlns="http://www.w3.org/2000/svg">${content}</svg>`;
const documentation = ['192.0.2.9', '198.51.100.7', '203.0.113.6'];

describe('repository server privacy (035/NFR-004)', () => {
  it('allows only official documentation ranges in the two exact network fixtures', () => {
    [
      'test/guard-open-drill.ts', 'test/request-volume-fixture.ts',
      'test/panel-mail-drill.ts', 'panel/dev/mail-traffic.ts',
    ].forEach((file) => {
      expect(ServerFilePolicy.findings(file, documentation.join(' '))).toEqual([]);
      expect(ServerFilePolicy.findings(file, '8.8.8.8')).toEqual(['address']);
      expect(ServerFilePolicy.findings(file, '192.0.3.9')).toEqual(['address']);
      expect(ServerFilePolicy.findings(file, '198.51.101.7')).toEqual(['address']);
      expect(ServerFilePolicy.findings(file, '203.0.114.6')).toEqual(['address']);
      expect(ServerFilePolicy.findings(file, 'PRIVATE KEY account@example.com'))
        .toEqual(['key', 'account']);
    });
    ['panel/agent.ts', 'test/other.ts', 'test/nested/guard-open-drill.ts',
      '../test/guard-open-drill.ts'].forEach((file) => {
      expect(ServerFilePolicy.findings(file, documentation.join(' '))).toEqual(['address']);
    });
  });

  it('retains the existing precise loopback and public sender exceptions', () => {
    expect(ServerFilePolicy.findings(
      'settings.sh',
      '127.0.0.0 127.0.0.1 127.0.0.2 127.0.0.53 no-reply@x-coach.app',
    )).toEqual([]);
    expect(ServerFilePolicy.findings('settings.sh', '127.0.0.54 no-reply@x-coach.app.evil.net'))
      .toEqual(['address', 'account']);
    expect(ServerFilePolicy.findings('settings.sh', 'other-no-reply@x-coach.app')).toEqual(['account']);
  });

  it('recognizes complete numeric path and points geometry without ignoring SVG files', () => {
    expect(ServerFilePolicy.findings('panel/flags/example.svg', svg(
      '<path d="M.1.2.3.4L9 10z"/><polygon points=" .1.2.3.4"/>',
    ))).toEqual([]);
    expect(ServerFilePolicy.findings('panel/flags/example.svg', svg(
      '<path d="m.1.2.3.4h5v6c1 2 3 4 5 6s1 2 3 4q1 2 3 4t1 2a3 4 0 0 1 5 6z"/>',
    ))).toEqual([]);
    expect(ServerFilePolicy.findings('panel/flags/example.txt', svg('<path d="M.1.2.3.4"/>')))
      .toEqual(['address']);
  });

  it('detects addresses in SVG links, text, comments, unrelated attributes and non-geometric elements', () => {
    ['<a href="https://8.8.8.8/"/>', '<text>8.8.8.8</text>', '<!-- 8.8.8.8 -->',
      '<path d="M.1.2.3.4" data-source="8.8.8.8"/>', '<g d="M.1.2.3.4"/>',
      '<path data-note=" d=\'M.8.8.8.8\'" d="M.1.2.3.4"/>',
      '<foreignObject xmlns="urn:other"><path d="M.1.2.3.4"/></foreignObject>']
      .forEach((content) => {
        expect(ServerFilePolicy.findings('panel/flags/example.svg', svg(content))).toEqual(['address']);
      });
  });

  it('fails closed on invalid XML and incomplete or invalid geometry', () => {
    ['<path d="M.1.2.3.4 L5"/>', '<path d="1.2.3.4"/>', '<path d="M.1.2.3.4 invalid"/>',
      '<path d="M.1.2.3.4 A1 2 0 9 0 1 2"/>', '<polygon points=".1.2.3.4 5"/>',
      '<path d="M,.1.2.3.4"/>', '<path d="M.1.2.3.4,,5 6"/>',
      '<path d="M.1.2.3.4"/><broken>'].forEach((content) => {
      expect(ServerFilePolicy.findings('panel/flags/example.svg', svg(content))).toEqual(['address']);
    });
  });

  it('always scans key and account markers in the entire SVG, including numeric attributes', () => {
    ['<path d="M.1.2.3.4 PRIVATE KEY"/>', '<!-- AGE-SECRET-KEY -->',
      '<path d="M.1.2.3.4" data-key="ssh-ed25519 AAAA"/>'].forEach((content) => {
      expect(ServerFilePolicy.findings('panel/flags/example.svg', svg(content))).toContain('key');
    });
    expect(ServerFilePolicy.findings('panel/flags/example.svg', svg('<path d="account@example.com"/>')))
      .toContain('account');
  });

  it('requires literal arc flags and unsigned radii instead of coercing numeric lookalikes', () => {
    ['+1', '1.0', '1e0', '-0'].forEach((flag) => {
      [3, 4].forEach((position) => {
        const arc = ['1', '2', '0', '0', '1', '1', '2'];
        arc[position] = flag;
        expect(ServerFilePolicy.findings('panel/flags/example.svg', svg(
          `<path d="M.1.2.3.4 A${arc.join(' ')}"/>`,
        ))).toEqual(['address']);
      });
    });
    ['+1', '-0', '-1'].forEach((radius) => {
      expect(ServerFilePolicy.findings('panel/flags/example.svg', svg(
        `<path d="M.1.2.3.4 A${radius} 2 0 0 1 1 2"/>`,
      ))).toEqual(['address']);
    });
  });
});
