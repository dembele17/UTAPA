export function voteCounts(ballots: readonly (string | null)[]) {
  const counts: Record<string,number> = Object.create(null);
  for (const id of ballots) {
    if (id) counts[id] = (counts[id] ?? 0) + 1;
  }
  return counts;
}

export function voteLeaders(ballots: readonly (string | null)[]) {
  const counts = voteCounts(ballots);
  const max = Math.max(...Object.values(counts));
  return Object.keys(counts).filter(id=>counts[id]===max);
}
