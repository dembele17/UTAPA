import type { Player, Unit } from './model';

export function playerLabels(players: readonly Player[]) {
  const counts = new Map<string, number>();
  for (const {name} of players) counts.set(name, (counts.get(name) ?? 0) + 1);

  const used = new Set(counts.keys());
  const lastNumber = new Map<string, number>();
  return new Map(players.map(({id,name})=>{
    if (counts.get(name) === 1) return [id,name];
    let number = lastNumber.get(name) ?? 0;
    let label: string;
    do {
      label = `${name}（${++number}）`;
    } while (used.has(label));
    lastNumber.set(name, number);
    used.add(label);
    return [id,label];
  }));
}

export function unitLabel(unit: Unit | undefined, labels: ReadonlyMap<string,string>) {
  return unit ? labels.get(unit.id) ?? unit.name : '';
}
