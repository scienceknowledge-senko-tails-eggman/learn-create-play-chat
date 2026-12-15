import assert from 'node:assert/strict';
import test from 'node:test';
import { submitSessionAction } from '../pillars/learn/learning-round.js';

const busy = Object.assign(new Error('Busy'), { status: 503 });

test('simultaneous learners can retry a temporarily unavailable round', async () => {
  for (const action of ['answer', 'question']) {
    let attempts = 0;
    const result = await submitSessionAction(action, async () => {
      if (++attempts === 1) throw busy;
      return 'ok';
    }, () => true);
    assert.equal(result, 'ok');
    assert.equal(attempts, 2);
  }
});

test('retries are bounded and skip other actions, invalid input and abandoned rounds', async () => {
  for (const [action, status, active, limit] of [
    ['answer', 503, true, 3], ['create', 503, true, 1],
    ['answer', 409, true, 1], ['question', 503, false, 1],
  ]) {
    let attempts = 0;
    const send = async () => {
      attempts++;
      throw Object.assign(new Error('Failed'), { status });
    };
    await assert.rejects(submitSessionAction(action, send, () => active), { status });
    assert.equal(attempts, limit);
  }
});
