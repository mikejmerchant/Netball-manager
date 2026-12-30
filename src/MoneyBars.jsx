/* Money in and money out as bars, all to one scale, so the longest bar is the
   most money. The amount is always written at the end of the bar. */
import { bd, dyslexic, fg, fs, palette } from './theme.js';
import { money } from './finance.js';

const LABEL = {
  board: 'From the board', sponsor: 'Sponsor', gate: 'Gate money', prize: 'Prize money',
  wages: 'Wages', running: 'Running costs',
};
const colours = () => (dyslexic() && palette().light ? { in: '#1F6FB8', out: '#C65A11' } : { in: '#4F94DB', out: '#DB7234' });
const total = (rows) => Object.values(rows || {}).reduce((t, v) => t + (v || 0), 0);

function Row({ label, value, max, colour, strong }) {
  return (
    <div style={{ padding: '4px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: fs(11.5), color: fg(strong ? '#E8DCC6' : '#C4B49A'), fontWeight: strong ? 700 : 400 }}>
        <span>{label}</span><span>{money(value)}</span>
      </div>
      <div aria-hidden="true" style={{ height: strong ? 16 : 11, marginTop: 2, width: `${value > 0 ? Math.max(1, (100 * value) / max) : 0}%`, background: colour, borderRadius: '0 4px 4px 0' }} />
    </div>
  );
}

/* `income` and `costs`: { sponsor: 5000, … }. `words`: the two headings. */
export function MoneyBars({ income, costs, words = ['Money in', 'Money out'] }) {
  const c = colours();
  const ins = total(income), outs = total(costs);
  const max = Math.max(1, ins, outs);
  const parts = (rows, colour) => Object.entries(rows || {}).filter(([, v]) => v).sort((a, b) => b[1] - a[1])
    .map(([k, v]) => <Row key={k} label={LABEL[k] || k} value={v} max={max} colour={colour} />);
  const side = (word, sum, rows, colour) => (
    <div style={{ borderTop: `1px solid ${bd('#2C251C')}`, paddingTop: 6, marginTop: 6 }}>
      <Row label={word} value={sum} max={max} colour={colour} strong />
      <div style={{ paddingLeft: 16 }}>{parts(rows, colour)}</div>
    </div>
  );
  return (
    <div data-money-bars>
      {side(words[0], ins, income, c.in)}
      {side(words[1], outs, costs, c.out)}
    </div>
  );
}
