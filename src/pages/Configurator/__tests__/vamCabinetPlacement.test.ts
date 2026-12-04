import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CABINET_PICK_KEY,
  VAM_AVAILABLE_SHAPES,
  vamScreen,
  vamShapeGlazings,
  vamViewLayerUrls,
} from '../vamCatalog';

test('the cabinet is shown only in the right camera view for every available balcony', () => {
  let testedVariants = 0;
  for (const shape of VAM_AVAILABLE_SHAPES) {
    for (const glazing of vamShapeGlazings(shape)) {
      const screen = vamScreen({ shape: shape.id, glazing: glazing.id, picks: {} });
      const cabinet = screen.views[1].hotspots.find((hotspot) => hotspot.kind === 'cabinet');
      if (!cabinet) continue;
      const slot = cabinet.slots[0];
      assert.ok(slot, `Expected a cabinet slot for ${shape.id}/${glazing.id}`);
      const option = slot.options[0];
      assert.ok(option, `Expected a cabinet option for ${shape.id}/${glazing.id}`);
      const color = option.colors.find((candidate) => candidate.k > 0);
      assert.ok(color, `Expected a visible cabinet color for ${shape.id}/${glazing.id}`);
      const picks = { [CABINET_PICK_KEY]: { o: option.id, k: color.k } };

      assert.equal(vamViewLayerUrls(screen, 0, picks).some((url) => url.includes('/shkaf/')), false);
      assert.equal(vamViewLayerUrls(screen, 1, picks).some((url) => url.includes('/shkaf/')), true);
      testedVariants += 1;
    }
  }
  assert.ok(testedVariants > 0);
});

test('a standard loggia uses the native far-wall cabinet image instead of a near-side sprite', () => {
  const screen = vamScreen({ shape: 'loggia', glazing: 'parapet', picks: {} });
  const picks = { [CABINET_PICK_KEY]: { o: '1j', k: 2 } };

  assert.equal(vamViewLayerUrls(screen, 1, picks).find((url) => url.includes('/shkaf/')), '/vam/x/shkaf/shkaf1_2.webp');
});
