// OmniFi wordmark drawn on a 5×7 pixel grid: the letters in text ink, the mark in the accent.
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
  GLYPHS[name].forEach((row, y) => [...row].forEach((bit, i) => { if (bit === '1') cells.push([x + i * U, y * U, name === 'mark']); }));
  x += name === 'mark' ? 7 * U : 5 * U + U * 1.7;
}
const WIDTH = Math.round(x);

export default function Wordmark({ height = 32 }) {
  return <svg className="t-logo" height={height} width={WIDTH * height / (7 * U)} viewBox={`0 0 ${WIDTH} ${7 * U}`} role="img" aria-label="OmniFi">
    {cells.map(([cx, cy, mark]) => <rect key={`${cx}-${cy}`} className={mark ? 't-logo-mark' : undefined} x={cx} y={cy} width={U - 1} height={U - 1} fill="currentColor" />)}
  </svg>;
}
