// Paper rounds: up/down stakes priced and settled by live prediction-market rounds.

export function roundRefusal(state, round, direction, stake, now) {
  if (!round?.open) return 'No open round right now.';
  if (now >= round.endsAt) return 'This round has ended. Wait for the next one.';
  if (!Number.isFinite(round.fetchedAt) || now - round.fetchedAt > 12_000) return 'Prices are out of date. Wait for a refresh.';
  const price = round[direction]?.buy;
  if (!Number.isFinite(price) || price < 0.01 || price > 0.99) return 'This side has no tradable price right now.';
  if (!Number.isFinite(stake) || stake < 1 || stake > state.balance) return 'Stake must be between $1 and your available paper balance.';
  return null;
}

export function openRound(state, round, direction, stake, now = Date.now()) {
  if (roundRefusal(state, round, direction, stake, now)) return state;
  const price = round[direction].buy;
  const call = { id: `${now}-${Math.random().toString(36).slice(2, 8)}`, kind: 'round', asset: round.asset, minutes: round.minutes,
    direction, margin: stake, price, contracts: stake / price, eventId: round.eventId, upMarketId: round.up.marketId,
    downMarketId: round.down.marketId, openedAt: now, expiresAt: round.endsAt, status: 'open' };
  return { balance: state.balance - stake, calls: [call, ...state.calls] };
}

export function roundsAwaitingResult(calls, now) {
  return calls.filter(call => call.kind === 'round' && call.status === 'open' && now >= call.expiresAt);
}

export function settleRounds(state, results, now = Date.now()) {
  let balance = state.balance;
  let changed = false;
  const calls = state.calls.map(call => {
    if (call.kind !== 'round' || call.status !== 'open') return call;
    const up = results[call.upMarketId]?.result;
    const down = results[call.downMarketId]?.result;
    const winner = up === 'yes' || down === 'no' ? 'up' : down === 'yes' || up === 'no' ? 'down' : null;
    if (!winner) return call;
    const payout = winner === call.direction ? call.contracts : 0;
    balance += payout;
    changed = true;
    return { ...call, status: 'settled', settledAt: now, pnl: payout - call.margin, winner, reason: 'round result' };
  });
  return changed ? { balance, calls } : state;
}
