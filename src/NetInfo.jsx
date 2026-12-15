import { useEffect, useState } from 'react';
import { useConnection } from '@solana/wallet-adapter-react';

// Polls the RPC for the current slot; the round trip doubles as the latency reading.
export function useNetwork() {
  const { connection } = useConnection();
  const [state, setState] = useState({ slot: null, latency: null, error: false });
  useEffect(() => {
    if (!connection) return;
    let active = true, timer;
    const poll = async () => {
      const started = performance.now();
      try {
        const slot = await connection.getSlot();
        if (active) setState({ slot, latency: Math.round(performance.now() - started), error: false });
      } catch {
        if (active) setState(previous => ({ ...previous, error: true }));
      }
      if (active) timer = setTimeout(poll, 10000);
    };
    poll();
    return () => { active = false; clearTimeout(timer); };
  }, [connection]);
  return state;
}

export default function NetInfo({ name }) {
  const { slot, latency, error } = useNetwork();
  return <div className="t-net">
    <div><b className="k">[C]</b><span className="t-sq" aria-hidden="true" /><span className="w">{name}</span></div>
    <div>{error ? <span className="r">rpc unreachable</span> : <><span className={latency > 800 ? 'y' : 'g'}>{latency == null ? '—' : `${latency}ms`}</span> latency</>}</div>
    <div className="num">{slot == null ? '—' : slot.toLocaleString('en-US')} slot</div>
  </div>;
}
