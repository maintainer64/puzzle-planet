import test from "node:test";
import assert from "node:assert/strict";
import { deduce, evidenceFor, type Deductions } from "../lib/deduction";
import { OBJECTS, visibleSectors, type Mode, type ObjectType, type Observation } from "../lib/model";
import { applyAction, createRoom, GameError, joinRoom, projectRoom } from "../lib/server/engine";

function count(object: ObjectType, sectors: number[], amount = 1): Observation {
  return { type: "count", sectors, object, amount };
}
function solve(facts: Observation[], mode: Mode = "standard") {
  return deduce({ mode, facts, guesses: [] }).possible;
}
function at(positions: Deductions["possible"], sector: number) {
  return OBJECTS.filter(t => positions[t] & (1 << (sector - 1)));
}

test("room hints are opt-in, host controlled before start and fixed for everyone afterwards", () => {
  const room = createRoom("ROOM22", "a", "Анна", "expert");
  joinRoom(room, "b", "Борис");
  assert.equal(projectRoom(room, "b").hintsEnabled, false);
  assert.throws(() => applyAction(room, "b", { type: "hints", enabled: true }), GameError);
  applyAction(room, "a", { type: "hints", enabled: true });
  assert.equal(projectRoom(room, "b").hintsEnabled, true);
  applyAction(room, "a", { type: "start" });
  assert.throws(() => applyAction(room, "a", { type: "hints", enabled: false }), GameError);
  const p = room.players.find(p => p.id === projectRoom(room, "a").activeId)!;
  const other = room.players.find(other => other !== p)!;
  const before = structuredClone(projectRoom(room, other.userId).me.observations);
  const sector = room.board.indexOf("x") + 1;
  room.earth = sector - 1;
  room.players.forEach(p => { p.time = room.earth; });
  applyAction(room, p.userId, { type: "target", sector });
  const own = projectRoom(room, p.userId), peer = projectRoom(room, other.userId);
  assert.deepEqual(own.me.observations.at(-1), count("empty", [sector]));
  assert.equal(peer.me.observations.length, 4);
  assert.deepEqual(peer.me.observations, before);
  assert.equal(peer.board, null);
  assert.equal(own.board, null);
});

test("overlapping surveys and totals constrain sectors across the boundary", () => {
  const positions = solve([count("asteroid", [11, 12, 1], 2), count("asteroid", [12, 1], 2)]);
  assert.ok(!at(positions, 11).includes("asteroid"));
  assert.deepEqual(at(positions, 1), ["asteroid"]);
  const allFour = solve([count("asteroid", [11, 12, 1, 2], 4)]);
  assert.ok(!at(allFour, 3).includes("asteroid"));
  assert.deepEqual(at(allFour, 12), ["asteroid"]);
});

test("apparent emptiness permits X, but an adjacent cloud needs an actual empty sector", () => {
  assert.deepEqual(at(solve([count("empty", [1])]), 1), ["empty", "x"]);
  const positions = solve([count("cloud", [1]), count("asteroid", [2])]);
  assert.deepEqual(at(positions, 12), ["empty"]);
  assert.deepEqual(at(positions, 3), ["asteroid"]);
});

test("positive and negative relations support opposites and adjacency", () => {
  const facts: Observation[] = [count("comet", [3, 7], 2), { type: "relation", a: "x", b: "comet", distance: 6, exists: true }];
  assert.equal(solve(facts).x, 1 | (1 << 8));
  const negative = solve([count("comet", [3]), { type: "relation", a: "asteroid", b: "comet", distance: 1, exists: false }]);
  assert.ok(negative.asteroid);
  assert.ok(!at(negative, 2).includes("asteroid") && !at(negative, 4).includes("asteroid"));
});

test("failed search excludes only the matching triple including both neighbors", () => {
  const search: Observation = { type: "locate", sector: 1, left: "asteroid", right: "comet", success: false };
  assert.ok(at(solve([search]), 1).includes("x"));
  const neighbors = [count("asteroid", [12]), count("comet", [2])];
  assert.ok(at(solve(neighbors), 1).includes("x"));
  const narrowed = solve([search, ...neighbors]);
  assert.ok(narrowed.x && !at(narrowed, 1).includes("x"));
  const located = solve([{ ...search, success: true }]);
  assert.deepEqual(at(located, 1), ["x"]);
  assert.deepEqual(at(located, 12), ["asteroid"]);
  assert.deepEqual(at(located, 2), ["comet"]);
});

test("expert dwarf belt wraps and rules out adjacent X on both ends", () => {
  const positions = solve([count("dwarf", [18]), count("dwarf", [5])], "expert");
  assert.equal(positions.dwarf, (1 << 17) | 0b11111);
  assert.ok(positions.x && !at(positions, 17).includes("x") && !at(positions, 6).includes("x"));
});

test("drafts, private submissions and pending theories change conditional deductions only", () => {
  const room = createRoom("ROOM22", "a", "Анна", "standard", true);
  joinRoom(room, "b", "Борис");
  room.status = "theory";
  const draft = [{ sector: 1, object: "dwarf" as const }];
  const preview = evidenceFor(projectRoom(room, "a"), draft);
  const { possible, assumingTheories } = deduce(preview);
  assert.ok(at(possible, 12).includes("x"));
  assert.ok(assumingTheories && !at(assumingTheories, 12).includes("x"));
  applyAction(room, "a", { type: "theory", theories: draft });
  assert.deepEqual(evidenceFor(projectRoom(room, "a"), []), preview);
  assert.deepEqual(projectRoom(room, "b").me.submission, []);
  applyAction(room, "b", { type: "theory", theories: [] });
  assert.deepEqual(evidenceFor(projectRoom(room, "a"), []), preview);
  const other = evidenceFor(projectRoom(room, "b"), []);
  assert.deepEqual(other.guesses, []);
  assert.deepEqual(other.facts, []);
  const conflict = deduce({ ...preview, guesses: [...draft, { sector: 2, object: "dwarf" }] });
  assert.deepEqual(conflict.possible, possible);
  assert.equal(conflict.assumingTheories, null);
  room.theories[0].result = "wrong";
  const refuted = deduce(evidenceFor(projectRoom(room, "b"), []));
  assert.ok(!at(refuted.possible, 1).includes("dwarf"));
  room.confirmed[1] = "asteroid";
  assert.deepEqual(at(deduce(evidenceFor(projectRoom(room, "b"), [])).possible, 1), ["asteroid"]);
});

for (const mode of ["standard", "expert"] as const) test(`${mode}: private observations and conferences never rule out the actual sky`, () => {
  const room = createRoom("GAME22", "a", "Анна", mode, true);
  applyAction(room, "a", { type: "start" });
  function skipTheories() {
    while (room.status === "theory") applyAction(room, "a", { type: "theory", theories: [] });
  }
  for (let i = 0; i < 6; i++) {
    skipTheories();
    applyAction(room, "a", { type: "research", topic: i });
    skipTheories();
    const start = visibleSectors(room.earth, room.size)[0];
    applyAction(room, "a", { type: "survey", object: i % 2 ? "empty" : "asteroid", start, length: 6 });
  }
  const view = projectRoom(JSON.parse(JSON.stringify(room)), "a");
  const input = evidenceFor(view, []);
  assert.equal(view.conferences.length, 2);
  assert.equal(input.facts.filter(f => f.type === "relation").length, 8);
  assert.equal(input.facts.filter(f => f.type === "count").length, 10);
  const { possible } = deduce(input);
  room.board.forEach((actual, index) => assert.ok(at(possible, index + 1).includes(actual)));
});
