import { counts, primeSectors, type Mode, type ObjectType, type Observation, type TheoryDraft, type View } from "./model";

export type Evidence = { mode: Mode; facts: Observation[]; guesses: TheoryDraft[] };
export function evidenceFor(room: View, drafts: TheoryDraft[]): Evidence {
  const facts = [...room.me.observations];
  const guesses = [...room.me.submission, ...drafts];
  for (const [sector, object] of Object.entries(room.confirmed)) {
    facts.push({ type: "count", sectors: [Number(sector)], object, amount: 1 });
  }
  for (const { object, sector, result, playerId } of room.theories) {
    if (!object) continue;
    if (result === "pending") {
      if (playerId === room.me.id) guesses.push({ sector, object });
    } else if (!room.confirmed[sector]) {
      facts.push({ type: "count", sectors: [sector], object, amount: Number(result === "correct") });
    }
  }
  return { mode: room.mode, facts, guesses };
}

// Each bit represents one sector, starting with sector 1 in the low bit.
// A union records every position witnessed in at least one consistent sky.
type Positions = Record<ObjectType, number>;
export type Deductions = { possible: Positions; assumingTheories: Positions | null };
const bit = (sector: number) => 1 << (sector - 1);
const positions = (): Positions => ({ asteroid: 0, comet: 0, cloud: 0, dwarf: 0, empty: 0, x: 0 });
function merge(into: Positions, sky: Positions) {
  into.asteroid |= sky.asteroid;
  into.comet |= sky.comet;
  into.cloud |= sky.cloud;
  into.dwarf |= sky.dwarf;
  into.empty |= sky.empty;
  into.x |= sky.x;
}
function countBits(mask: number) {
  let n = 0;
  while (mask) { mask &= mask - 1; n++; }
  return n;
}

export function deduce({ mode, facts, guesses }: Evidence): Deductions {
  const size = mode === "expert" ? 18 : 12;
  const all = (1 << size) - 1;
  const rotate = (mask: number, distance: number) => ((mask << distance) | (mask >>> (size - distance))) & all;
  const neighbors = (mask: number, distance = 1) => rotate(mask, distance) | rotate(mask, size - distance);
  const totals = counts(mode);
  const primeMask = [...primeSectors].reduce((mask, n) => mask | bit(n), 0);
  const ranges = new Map<ObjectType, { mask: number; amount: number }[]>();
  for (const fact of facts) {
    if (fact.type !== "count") continue;
    const list = ranges.get(fact.object) ?? [];
    list.push({ mask: fact.sectors.reduce((mask, n) => mask | bit(n), 0), amount: fact.amount });
    ranges.set(fact.object, list);
  }
  const relations = facts.filter(f => f.type === "relation");
  const searches = facts.filter(f => f.type === "locate");
  function matches(object: ObjectType, mask: number) {
    for (const r of ranges.get(object) ?? []) if (countBits(mask & r.mask) !== r.amount) return false;
    return true;
  }

  // Generate legal placements for an entire object type before combining them.
  const belts = Array.from({ length: size }, (_, i) => ({ span: rotate(0b111111, i), ends: rotate(0b100001, i) }));
  function placements(object: ObjectType, legal: (mask: number) => boolean) {
    const list: number[] = [];
    function choose(start: number, left: number, mask: number) {
      if (!left) {
        if (legal(mask) && matches(object, mask)) list.push(mask);
        return;
      }
      for (let i = start; i <= size - left; i++) choose(i + 1, left - 1, mask | (1 << i));
    }
    choose(0, totals[object], 0);
    return list;
  }
  const dwarfs = placements("dwarf", m => mode === "standard" || belts.some(b => !(m & ~b.span) && (m & b.ends) === b.ends));
  const comets = placements("comet", m => !(m & ~primeMask));
  const asteroids = placements("asteroid", m => !(m & ~neighbors(m)));
  const clouds = placements("cloud", () => true);
  const allowedX = ranges.has("x") ? placements("x", () => true).reduce((a, b) => a | b, 0) : all;
  const sky = positions(), possible = positions(), conditional = positions();

  function fitsEvidence() {
    for (const r of relations) {
      const related = neighbors(sky[r.a], r.distance);
      if (Boolean(related & sky[r.b]) !== r.exists) return false;
    }
    for (const s of searches) {
      // An unsuccessful search rules out only the exact triple.
      const found = Boolean((sky.x & bit(s.sector)) && (sky[s.left] & rotate(sky.x, size - 1)) && (sky[s.right] & rotate(sky.x, 1)));
      if (found !== s.success) return false;
    }
    return true;
  }

  for (sky.dwarf of dwarfs) {
    const nearDwarf = neighbors(sky.dwarf);
    for (sky.comet of comets) {
      if (sky.comet & sky.dwarf) continue;
      const occupied = sky.comet | sky.dwarf;
      for (sky.asteroid of asteroids) {
        if (sky.asteroid & occupied) continue;
        const free = all & ~(occupied | sky.asteroid);
        for (sky.cloud of clouds) {
          if (sky.cloud & ~free) continue;
          // Both the survey and the telescope see X as empty. Clouds require actual emptiness.
          const apparentlyEmpty = free & ~sky.cloud;
          if (!matches("empty", apparentlyEmpty)) continue;
          for (let candidates = apparentlyEmpty & allowedX & ~nearDwarf; candidates; candidates &= candidates - 1) {
            sky.x = candidates & -candidates;
            sky.empty = apparentlyEmpty ^ sky.x;
            if ((sky.cloud & ~neighbors(sky.empty)) || !fitsEvidence()) continue;
            merge(possible, sky);
            if (guesses.length && guesses.every(g => sky[g.object] & bit(g.sector))) merge(conditional, sky);
          }
        }
      }
    }
  }
  return { possible, assumingTheories: conditional.x ? conditional : null };
}
