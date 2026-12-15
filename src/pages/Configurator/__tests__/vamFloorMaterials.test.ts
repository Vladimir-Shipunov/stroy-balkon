import assert from 'node:assert/strict';
import test from 'node:test';
import {
  VAM_AVAILABLE_SHAPES,
  normalizeVamSelection,
  pickKey,
  vamAutoPicks,
  vamPlanHotspots,
  vamScreen,
  vamShapeGlazings,
} from '../vamCatalog';

test('tile is not offered as a floor finish in photo scenes or plan hotspots', () => {
  for (const shape of VAM_AVAILABLE_SHAPES) {
    for (const glazing of vamShapeGlazings(shape)) {
      const screen = vamScreen({ shape: shape.id, glazing: glazing.id, picks: {} });
      const floorHotspots = screen.views.flatMap((view) => view.hotspots).filter((hotspot) => hotspot.kind === 'floor');
      assert.ok(floorHotspots.length > 0, `Expected a floor hotspot for ${shape.id}/${glazing.id}`);
      for (const hotspot of floorHotspots) {
        for (const slot of hotspot.slots) {
          assert.ok(!slot.options.some((option) => option.id === 'plitka'));
        }
      }
    }

    const planFloor = vamPlanHotspots(shape.id).find((hotspot) => hotspot.kind === 'floor');
    assert.ok(planFloor, `Expected a plan floor hotspot for ${shape.id}`);
    assert.ok(!planFloor.slots[0]!.options.some((option) => option.id === 'plitka'));
  }
});

test('saved and assistant-selected tile floor finishes are discarded', () => {
  const screen = vamScreen({ shape: 'loggia', glazing: 'parapet', picks: {} });
  const floor = screen.views.flatMap((view) => view.hotspots).find((hotspot) => hotspot.kind === 'floor');
  assert.ok(floor);
  const key = pickKey(floor.id, floor.slots[0]!.id);

  const selection = normalizeVamSelection({
    shape: 'loggia',
    glazing: 'parapet',
    picks: { [key]: { o: 'plitka', k: 0 } },
  });
  assert.equal(selection.picks[key], undefined);

  const assistantPicks = vamAutoPicks(selection, ['floor'], 'plitka', 1);
  assert.equal(assistantPicks[key], undefined);
});

test('ordinary loggia exposes the added first-view wall hotspot with MDF finish', () => {
  const screen = vamScreen({ shape: 'loggia', glazing: 'parapet', picks: {} });
  const wall = screen.views[0].hotspots.find((hotspot) => hotspot.id === '9');
  assert.ok(wall);
  assert.equal(wall.kind, 'wall');
  const slot = wall.slots.find((candidate) => candidate.id === 'main');
  assert.ok(slot);
  assert.deepEqual(
    slot.options.map((option) => option.id),
    ['laminat', 'vagonka', 'parket', 'mdf'],
  );
  assert.ok(slot.options.find((option) => option.id === 'mdf')?.layers.some((layer) => layer.v === 0));
});
