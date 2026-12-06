const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers/load-lib.cjs');
const { TimelinePlayer, routeKey } = load('playback');
const { PACKS } = load('scene3d-industries');
const { buildFloorPlan } = load('scene3d-layout');
const { resolveIndustry, archetypeFor } = load('scene3d-resolve');
const { actorTargets, MAX_ACTORS } = load('scene3d-entities');
const { areaSummary, explainZone, floorNumbers, headline, indexFloorRun, kpis } = load('scene3d-copy');
const fixture = require('../dev/clinic-playback.json');
const stress = require('../dev/stress-playback.json');
const templates = { hospital: 'clinic', bank: 'bank', restaurant: 'restaurant', warehouse: 'warehouse', 'customer-service': 'call-center' };

for (const [template, expected] of Object.entries(templates)) {
  const input = require(`../../backend/app/templates/data/${template}.json`);
  const model = input.model ?? input;

  test(`${template} resolves automatically and respects a saved scene style`, () => {
    assert.equal(resolveIndustry(model, null, template), expected);
    assert.equal(resolveIndustry(model, 'retail', template), 'retail');
  });

  for (const pack of Object.values(PACKS)) {
    test(`${template} as ${pack.label} has separate areas, complete routes and deterministic placement`, () => {
      const plan = buildFloorPlan(model, pack);
      const zones = [...plan.zones.values(), ...plan.companion ? [plan.companion] : []];
      assert.deepEqual(plan, buildFloorPlan(model, pack));
      assert.equal(plan.zones.size, model.nodes.length);
      assert.equal(plan.routes.size, new Set(model.edges.map(e => routeKey(e.source, e.target))).size);
      for (const edge of model.edges) {
        const route = plan.routes.get(routeKey(edge.source, edge.target));
        assert.deepEqual(route.points[0], plan.zones.get(edge.source).exit);
        assert.deepEqual(route.points.at(-1), plan.zones.get(edge.target).entry);
        assert.ok(route.length >= 0);
      }
      for (const [i, a] of zones.entries()) {
        for (const b of zones.slice(i + 1)) assert.ok(Math.abs(a.center.x - b.center.x) >= (a.w + b.w) / 2 ||
          Math.abs(a.center.z - b.center.z) >= (a.d + b.d) / 2, `${a.name} overlaps ${b.name}`);
        for (const slot of [...a.waitSlots, ...a.workers, ...a.serviceSlots]) {
          assert.ok(Math.abs(a.center.x - slot.x) < a.w / 2);
          assert.ok(Math.abs(a.center.z - slot.z) < a.d / 2);
        }
        if (a.kind === 'process') assert.equal(a.serviceSlots.length, Math.min(12, model.nodes.find(n => n.id === a.nodeId).config.resource_count));
      }
    });
  }
}

test('industry ties fall back and archetype keywords respect the kind of step', () => {
  assert.equal(resolveIndustry({ name: 'Bank Clinic', nodes: [] }, null), 'generic');
  assert.equal(resolveIndustry({ name: 'Untitled', nodes: [] }, null), 'generic');
  assert.equal(archetypeFor({ type: 'queue', name: 'Kitchen Queue' }, PACKS.restaurant), 'conveyor-buffer');
  assert.equal(archetypeFor({ type: 'queue', name: 'Kitchen' }, PACKS.restaurant), 'standing-line');
  assert.equal(archetypeFor({ type: 'process', name: 'Picking' }, PACKS.warehouse), 'pallet-rack');
});

test('a collapsed graph with a loop or an empty draft produces a finite plan', () => {
  const model = { ...fixture.model, nodes: fixture.model.nodes.map(n => ({ ...n, position: { x: 0, y: 0 } })),
    edges: [...fixture.model.edges, { id: 'loop', source: fixture.model.nodes.at(-1).id, target: fixture.model.nodes[1].id }] };
  for (const input of [model, { ...model, nodes: [], edges: [] }]) {
    const plan = buildFloorPlan(input, PACKS.clinic);
    assert.equal(plan.zones.size, input.nodes.length);
    assert.ok(Object.values(plan.bounds).every(Number.isFinite));
  }
});

for (const run of [fixture, stress]) test(`engine occupancy reconciles while seeking ${run.model.name}`, () => {
  for (const pack of [PACKS.clinic, PACKS.restaurant, PACKS.warehouse]) {
    const plan = buildFloorPlan(run.model, pack);
    const player = new TimelinePlayer(run.events, run.duration);
    player.prepareSnapshots();
    for (const limit of [MAX_ACTORS, 10000, 3]) for (let sample = 0; sample <= 50; sample++) {
      const t = (sample % 2 ? 50 - sample : sample) * run.duration / 50;
      while (!player.seek(t)) { /* Consume complete seek prefix. */ }
      const { targets, overflow } = actorTargets(player, plan, pack, limit);
      assert.ok(targets.length <= limit);
      const used = new Set();
      for (const zone of plan.zones.values()) {
        const shown = targets.filter(actor => actor.zoneId === zone.nodeId);
        assert.equal(shown.length + (overflow.get(zone.nodeId) ?? 0), player.atNode(zone.nodeId).length);
        for (const actor of shown) {
          const key = `${actor.zoneId}:${actor.slot.x}:${actor.slot.z}`;
          assert.ok(!used.has(key), `Shared spot at ${key}`);
          used.add(key);
          if (actor.status === 'serving') assert.equal(actor.slot, zone.serviceSlots[player.active.get(actor.entityId).serviceSlot]);
        }
      }
    }
  }
});

test('business-facing copy stays plain for each template, step kind and style', () => {
  const banned = /\b(entit(?:y|ies)|sinks?|sources?|queues?|utili[sz]ation|throughput|resources?|nodes?|distributions?|exponential|bottlenecks?|cycle time)\b/i;
  for (const template of Object.keys(templates)) for (const pack of Object.values(PACKS)) {
    const input = require(`../../backend/app/templates/data/${template}.json`);
    const run = { ...fixture, model: input.model ?? input, events: [] };
    const player = new TimelinePlayer(run.events, run.duration);
    const plan = buildFloorPlan(run.model, pack);
    const live = floorNumbers(player, plan, pack, indexFloorRun(run), run);
    const copy = [headline(run, pack, player, live), ...kpis(live, pack)];
    for (const node of run.model.nodes) {
      const zone = plan.zones.get(node.id);
      copy.push(explainZone(zone, node, pack, live, run), areaSummary(zone, node, pack, live));
    }
    assert.doesNotMatch(JSON.stringify(copy), banned, pack.id);
  }
});

test('exact event prefixes preserve individual arrivals and departures at equal timestamps', () => {
  const player = new TimelinePlayer(fixture.events, fixture.duration);
  const pack = PACKS.clinic;
  const plan = buildFloorPlan(fixture.model, pack);
  const index = indexFloorRun(fixture);
  for (let i = 0; i <= fixture.events.length; i++) {
    player.seekIndex(i);
    const live = floorNumbers(player, plan, pack, index, fixture);
    assert.equal(live.count('entrance', 'entity_created'), player.arrived);
    assert.equal(live.count('exit', 'entity_completed'), player.completed);
    assert.ok(live.busy >= 0 && live.busy <= 1);
  }
});
