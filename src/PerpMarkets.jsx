import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { rankMarkets } from './perpRanking.js';

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 });
const usd = value => value == null ? '—' : dollars.format(value);
const signed = (value, digits) => value.toLocaleString('en-US', { signDisplay: 'exceptZero', maximumFractionDigits: digits });

function age(traded, now) {
  if (!traded || traded * 1000 > now) return 'Unknown';
  const minutes = Math.floor((now - traded * 1000) / 60000);
  return minutes < 1 ? '<1 min' : minutes < 60 ? minutes + ' min' : Math.floor(minutes / 60) + ' hr';
}

export default function PerpMarkets({ asset, side }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [sort, setSort] = useState('funding');
  const [expanded, setExpanded] = useState(false);
  const [retry, setRetry] = useState(0);
  const valid = /^[A-Z0-9]{2,10}$/.test(asset);

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const response = await fetch('/api/perps?scope=dex&asset=' + asset, { signal: controller.signal });
        const result = await response.json();
        if (!response.ok || !Array.isArray(result.rows)) throw new Error(result.error);
        if (!controller.signal.aborted) {
          setData(result);
          setError('');
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setData(null);
          setError(err.message?.startsWith('CoinGecko') ? err.message : 'Could not load perpetual markets.');
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 60000);
      }
    }
    timer = setTimeout(load, 450);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [asset, valid, retry]);

  const now = Date.now();
  const rows = rankMarkets(data?.rows ?? [], side, sort, now);
  const label = side === 'long' ? 'Long' : 'Short';
  return <section className="panel perp-markets" aria-labelledby="perp-title">
    <div className="panel-title-row flex-wrap">
      <div>
        <div className="panel-kicker">{asset || 'Asset'} · {label}{data?.coin && ' · ' + data.coin}</div>
        <h2 id="perp-title">Perp funding &amp; basis · DEXs only</h2>
      </div>
      {rows.length > 0 && <label>Sort by{' '}
        <select value={sort} onChange={event => setSort(event.target.value)}>
          <option value="funding">Funding for {side}s</option>
          <option value="basis">Basis closest to zero</option>
          <option value="volume">Highest 24h volume</option>
          <option value="interest">Highest open interest</option>
        </select>
      </label>}
    </div>
    {error ? <p role="alert">{error} <Button variant="outline" onClick={() => { setError(''); setRetry(n => n + 1); }}>Retry</Button></p>
      : !rows.length ? <p role="status">{!valid ? 'Enter an asset symbol to compare markets.' : data ? 'No supported DEX perpetuals found for ' + asset + '.' : 'Loading perpetual markets…'}</p>
      : <>
        <p>{rows.length} contracts{data.partial && ' · Partial coverage'} · {sort === 'funding' && (side === 'long' ? 'Lowest rates first. ' : 'Highest rates first. ')}Funding intervals vary by venue. Check the interval and fees before comparing costs.</p>
        <Table>
          <TableHeader><TableRow>
            <TableHead className="w-10 text-right" aria-label="Row number">#</TableHead>
            <TableHead>Venue / contract</TableHead>
            {['Funding', label + ' side', 'Basis (bps)', 'Open interest', '24h volume', 'Last trade'].map(name =>
              <TableHead className="text-right" key={name}>{name}</TableHead>)}
          </TableRow></TableHeader>
          <TableBody>{(expanded ? rows : rows.slice(0, 5)).map((row, index) =>
            <TableRow key={row.id}>
              <TableCell className="text-right num text-muted-foreground">{index + 1}</TableCell>
              <TableCell>{row.venue}<small className="block">{row.contract}</small></TableCell>
              <TableCell className="text-right num">{row.funding == null ? '—' : signed(row.funding, 6) + '%'}</TableCell>
              <TableCell className={'text-right ' + (row.cashFlow > 0 ? 'positive' : row.cashFlow < 0 ? 'negative' : '')}>
                {row.cashFlow == null ? '—' : row.cashFlow > 0 ? 'Receives' : row.cashFlow < 0 ? 'Pays' : 'Flat'}
              </TableCell>
              <TableCell className="text-right num">{row.basis == null ? '—' : signed(row.basis * 100, 2)}</TableCell>
              <TableCell className="text-right num">{usd(row.interest)}</TableCell>
              <TableCell className="text-right num">{usd(row.volume)}</TableCell>
              <TableCell className="text-right num">{age(row.traded, now)}{!row.recent && ' · Older or unknown'}</TableCell>
            </TableRow>)}</TableBody>
        </Table>
        {rows.length > 5 && <Button variant="outline" size="sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show fewer' : 'Show all ' + rows.length + ' contracts'}
        </Button>}
        <p>Basis is the reported gap to the index in basis points (1 bp = 0.01%). Contracts traded within 15 minutes appear first. Funding is excluded from calculator P&amp;L.</p>
      </>}
    <a href="https://www.coingecko.com/en/exchanges/derivatives/decentralized" target="_blank" rel="noopener noreferrer">Data by CoinGecko</a>
  </section>;
}
