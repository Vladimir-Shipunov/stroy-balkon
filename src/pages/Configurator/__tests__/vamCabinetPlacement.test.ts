import assert from 'node:assert/strict';
import test from 'node:test';
import { CABINET_PICK_KEY, vamScreen, vamViewLayerUrls } from '../vamCatalog';

test('the loggia cabinet is shown only in the right camera view', () => {
  const screen = vamScreen({ shape: 'loggia', glazing: 'parapet', picks: {} });
  const picks = { [CABINET_PICK_KEY]: { o: '3j', k: 2 } };

  assert.equal(vamViewLayerUrls(screen, 0, picks).some((url) => url.includes('/shkaf/')), false);
  assert.equal(vamViewLayerUrls(screen, 1, picks).some((url) => url.includes('/shkaf/')), true);
});
