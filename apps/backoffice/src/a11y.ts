export const shellChecks = [
  '1.1.1',
  '1.3.1',
  '2.4.2',
  '3.1.1',
  '4.1.2',
] as const;

export function checkShell(html: string): string[] {
  const problems: string[] = [];
  if (!html.includes('<html lang="en">')) {
    problems.push('3.1.1');
  }
  if (!/<title>[^<]+<\/title>/u.test(html)) {
    problems.push('2.4.2');
  }
  if (!html.includes('<main')) {
    problems.push('1.3.1');
  }
  const images = html.match(/<img\b[^>]*>/gu) ?? [];
  images.forEach((tag) => {
    if (!tag.includes('alt="')) {
      problems.push('1.1.1');
    }
  });
  const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/gu) ?? [];
  if (buttons.length === 0) {
    problems.push('4.1.2');
  }
  buttons.forEach((tag) => {
    const text = tag.replace(/<[^>]+>/gu, '').trim();
    if (text.length === 0) {
      problems.push('4.1.2');
    }
  });
  return problems;
}
