import { encode } from 'uqr';

const xml = (value: string): string => value
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;');

/**
 * SVG of an otpauth URI, drawn in the browser. The secret stays in the QR modules;
 * the markup never points at an image host.
 */
export function enrollmentQr(uri: string, label: string): string {
  const code = encode(uri, { ecc: 'M', border: 2 });
  const dark = code.data.flatMap((row, y) => row.flatMap((module, x) => (
    module ? [`<rect x="${x}" y="${y}" width="1" height="1"/>`] : []
  )));
  return [
    `<svg role="img" aria-label="${xml(label)}" viewBox="0 0 ${code.size} ${code.size}"`,
    ' width="100%" height="100%" shape-rendering="crispEdges">',
    '<rect width="100%" height="100%" fill="#fff"/>',
    `<g fill="#111">${dark.join('')}</g>`,
    '</svg>',
  ].join('');
}
