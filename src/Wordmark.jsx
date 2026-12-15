// OmniFi wordmark drawn on a 5×7 pixel grid, filled with the theme gradient.
const GLYPHS = {
  mark: ['10000', '10000', '11000', '01100', '00110', '00011', '00001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
};
const U = 9;
const cells = [];
let x = 0;
for (const name of ['mark', ...'OMNIFI']) {
  GLYPHS[name].forEach((row, y) => [...row].forEach((bit, i) => { if (bit === '1') cells.push([x + i * U, y * U]); }));
  x += name === 'mark' ? 7 * U : 5 * U + U * 1.7;
}
const WIDTH = Math.round(x);

export default function Wordmark({ height = 64 }) {
  return <svg className="t-logo" height={height} width={WIDTH * height / (7 * U)} viewBox={`0 0 ${WIDTH} ${7 * U}`} role="img" aria-label="OmniFi">
    <defs><linearGradient id="omnifi-wordmark" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={WIDTH} y2={7 * U}>
      <stop offset="0" style={{ stopColor: 'var(--g1)' }} /><stop offset=".55" style={{ stopColor: 'var(--g2)' }} /><stop offset="1" style={{ stopColor: 'var(--g3)' }} />
    </linearGradient></defs>
    {cells.map(([cx, cy]) => <rect key={`${cx}-${cy}`} x={cx} y={cy} width={U - 1} height={U - 1} fill="url(#omnifi-wordmark)" />)}
  </svg>;
}
