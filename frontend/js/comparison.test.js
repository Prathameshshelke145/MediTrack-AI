import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupReadings } from './comparison.js';

test('comparison groups only matching tests with the same stated unit across three reports', () => {
  const groups = groupReadings([
    { id: 'a', readings: [{ test: 'Hemoglobin', unit: 'g/dL', value: '11.2' }, { test: 'TSH', unit: '' }] },
    { id: 'b', readings: [{ test: 'hemoglobin', unit: 'g/dL', value: '13.1' }, { test: 'TSH', unit: '' }] },
    { id: 'c', readings: [{ test: 'Hemoglobin', unit: 'g/L', value: '112' }] },
  ]);
  assert.equal(groups.length, 4);
  assert.deepEqual(groups[0].entries.map(({ source, reading }) => [source, reading.value]), [[1, '11.2'], [2, '13.1']]);
  assert.equal(groups[0].sources.size, 2);
  assert.ok(groups.some(({ unit, sources }) => unit === 'g/L' && sources.size === 1));
  assert.equal(groups.filter(({ unit }) => !unit).length, 2);
});
