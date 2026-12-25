import type { Board, State } from './linear-status.ts';

const WIDTH = 720;
const PADDING = 24;
const ROW = 32;
const TOP = 92;
const BAR = { x: 170, width: 400, height: 16 };

/** Draws the board as one self-contained SVG: no script, no font and no external resource. */
export default class StatusBoard {
  constructor(private readonly board: Board) {}

  private static escape(text: string): string {
    return text.replace(/[&<>"']/gu, (character) => `&#${character.charCodeAt(0)};`);
  }

  private row({ name, count }: State, index: number, largest: number): string {
    const top = TOP + index * ROW;
    const middle = top + BAR.height / 2 + 5;
    // A state with one issue keeps a visible mark beside a state with hundreds.
    const width = Math.max(4, Math.round((count / largest) * BAR.width));
    const share = ((count / this.board.total) * 100).toFixed(1);
    return [
      `<text class="name" x="${PADDING}" y="${middle}">${StatusBoard.escape(name)}</text>`,
      `<rect class="bar" x="${BAR.x}" y="${top}" width="${width}" height="${BAR.height}" rx="4"/>`,
      `<text class="value" x="${BAR.x + width + 10}" y="${middle}">${count}`
        + `<tspan class="muted" dx="6">${share}%</tspan></text>`,
    ].join('\n');
  }

  render(commit: string, generatedAt: Date): string {
    if (!/^[a-f0-9]{40}$/u.test(commit)) throw new Error('Expected a full commit SHA.');
    const { states, total } = this.board;
    const height = TOP + states.length * ROW + 40;
    const largest = Math.max(...states.map(({ count }) => count));
    const time = `${generatedAt.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
    const summary = states.map(({ name, count }) => `${name} ${count}`).join(', ');
    // The card has its own background: a page may be dark while the system prefers light.
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}" width="${WIDTH}" height="${height}" role="img" aria-labelledby="title description">
<title id="title">Linear team XNU: ${total} issues by state</title>
<desc id="description">${StatusBoard.escape(summary)}. Generated ${time} for commit ${commit.slice(0, 8)}.</desc>
<style>
text { font: 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; fill: #191919; }
.card { fill: #ffffff; stroke: #d0d0d0; }
.title { font-size: 18px; font-weight: 600; }
.value { font-weight: 600; }
.muted { font-weight: 400; fill: #666666; }
.bar { fill: #257de0; }
@media (prefers-color-scheme: dark) {
text { fill: #efefef; }
.card { fill: #191919; stroke: #444444; }
.muted { fill: #9c9c9c; }
.bar { fill: #338ced; }
}
</style>
<rect class="card" x="0.5" y="0.5" width="${WIDTH - 1}" height="${height - 1}" rx="8"/>
<text class="title" x="${PADDING}" y="38">Linear team XNU</text>
<text class="muted" x="${PADDING}" y="62">${total} issues by state</text>
${states.map((state, index) => this.row(state, index, largest)).join('\n')}
<text class="muted" x="${PADDING}" y="${height - 20}">Generated ${time} for main commit ${commit.slice(0, 8)}</text>
</svg>
`;
  }
}
