import { useEffect, useState } from 'react';

// Polls the app server for the Solana mainnet slot (the public mainnet RPC blocks browsers).
// The round trip doubles as the latency reading.
export function useNetwork() {
  const [state, setState] = useState({ slot: null, latency: null, error: false });
  useEffect(() => {
    let active = true, timer;
    const poll = async () => {
      const started = performance.now();
      try {
        const response = await fetch('/api/solana-slot', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
        const body = await response.json();
        if (!response.ok || !Number.isSafeInteger(body.slot)) throw new Error(body.error);
        if (active) setState({ slot: body.slot, latency: Math.round(performance.now() - started), error: false });
      } catch {
        if (active) setState(previous => ({ ...previous, error: true }));
      }
      if (active) timer = setTimeout(poll, 10000);
    };
    poll();
    return () => { active = false; clearTimeout(timer); };
  }, []);
  return state;
}

export default function NetInfo({ name }) {
  const { slot, latency, error } = useNetwork();
  return <div className="t-net">
    <div><b className="k">[C]</b><span className={`t-sq${error ? ' is-down' : ''}`} aria-hidden="true" /><span className="w">{name}</span></div>
    <div>{error ? <span className="r">rpc unreachable</span> : <><span className={latency > 800 ? 'y' : 'w'}>{latency == null ? '—' : `${latency}ms`}</span> latency</>}</div>
    <div className="num"><span className="w">{slot == null ? '—' : slot.toLocaleString('en-US')}</span> slot</div>
  </div>;
}
