import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  VAM_AVAILABLE_SHAPES,
  normalizeVamSelection,
  pickKey,
  vamScreen,
  vamShapeGlazings,
  vamViewLayerUrls,
} from '../vamCatalog';
import type { AppOption } from '../vamCatalog';
import type { VamPick } from '../vamCatalog';

test('photo-scene tile options offer only the new white and black finishes with projected assets for both views', () => {
  let testedVariants = 0;
  for (const shape of VAM_AVAILABLE_SHAPES) {
    for (const glazing of vamShapeGlazings(shape)) {
      const screen = vamScreen({ shape: shape.id, glazing: glazing.id, picks: {} });
      const floor = screen.views.flatMap((view) => view.hotspots).find((hotspot) => hotspot.kind === 'floor');
      assert.ok(floor, `Expected a floor hotspot for ${shape.id}/${glazing.id}`);
      const slot = floor.slots[0];
      assert.ok(slot, `Expected a floor slot for ${shape.id}/${glazing.id}`);
      const tile = slot.options.find((option) => option.id === 'plitka');
      assert.ok(tile, `Expected a tile option for ${shape.id}/${glazing.id}`);
      assert.deepEqual(tile.colors.map((color) => color.k), [1, 2]);
      assert.deepEqual(tile.colors.map((color) => color.name), ['Белая плитка', 'Чёрная плитка']);

      for (const color of tile.colors) {
        assert.ok(color.swatch, `Expected a swatch for ${color.name}`);
        const swatchPath = path.resolve('public', color.swatch.slice('/'.length).replace(/\//g, path.sep));
        assert.ok(existsSync(swatchPath), `Missing tile swatch ${swatchPath}`);
        const picks: Readonly<Record<string, VamPick>> = {
          [pickKey(floor.id, slot.id)]: { o: tile.id, k: color.k },
        };
        for (const viewIndex of [0, 1] as const) {
          const layer: AppOption['layers'][number] | undefined = tile.layers.find((candidate) => candidate.v === viewIndex);
          assert.ok(layer, `Expected floor layer for view ${viewIndex}`);
          const url: string = `/vam/tiles/${layer.p}${color.k}.webp`;
          assert.ok(vamViewLayerUrls(screen, viewIndex, picks).includes(url), `Missing projected layer URL ${url}`);
          const localPath = path.resolve('public', url.slice('/'.length).replace(/\//g, path.sep));
          assert.ok(existsSync(localPath), `Missing generated tile asset ${localPath}`);
        }
      }
      testedVariants += 1;
    }
  }
  assert.ok(testedVariants > 0);
});

test('saved tile selections using the old empty colour migrate to the new white tile', () => {
  const screen = vamScreen({ shape: 'loggia', glazing: 'parapet', picks: {} });
  const floor = screen.views.flatMap((view) => view.hotspots).find((hotspot) => hotspot.kind === 'floor');
  assert.ok(floor);
  const key = pickKey(floor.id, floor.slots[0]!.id);

  const selection = normalizeVamSelection({
    shape: 'loggia',
    glazing: 'parapet',
    picks: { [key]: { o: 'plitka', k: 0 } },
  });

  assert.deepEqual(selection.picks[key], { o: 'plitka', k: 1 });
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
