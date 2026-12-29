// Only non-sensitive ICE metadata is returned; never display candidate addresses.
export function summarizeIceStats(report: RTCStatsReport): { local: string; remote: string; rttMs: number | null } | null {
  let selected: any;
  let fallback: any;
  report.forEach(stat => {
    if (stat.type === 'transport' && stat.selectedCandidatePairId) selected = report.get(stat.selectedCandidatePairId);
    if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && (stat.nominated || stat.selected)) fallback = stat;
  });
  const pair = selected ?? fallback;
  if (!pair) return null;
  const local = report.get(pair.localCandidateId)?.candidateType;
  const remote = report.get(pair.remoteCandidateId)?.candidateType;
  if (typeof local !== 'string' || typeof remote !== 'string') return null;
  const rtt = pair.currentRoundTripTime;
  return { local, remote, rttMs: typeof rtt === 'number' && Number.isFinite(rtt) ? Math.round(rtt*1000) : null };
}
