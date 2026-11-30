import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { replyCost } from '../reading.js';

const source = await fs.readFile(new URL('../main.js', import.meta.url), 'utf8');
const context = vm.createContext({ replyCost });
vm.runInContext(source.slice(source.indexOf('const replyUsd ='), source.indexOf('function renderMessage(')), context);
const label = context.messageNumber;
const timing = { gen_started: '2026-10-28T00:00:00.000Z', gen_finished: '2026-10-28T00:00:12.600Z' };

test('AI generation seconds follow tokens; user messages and unknown durations retain their labels', () => {
    assert.equal(label(timing, 2, 123), '#2 · 123 · 13s');
    assert.equal(label({ ...timing, is_user: true }, 1, 3), '#1 · 3');
    assert.equal(label({}, 0, 188), '#0 · 188');
    assert.equal(label({ ...timing, gen_finished: null }, 2), '#2 · -');
    assert.equal(label({ ...timing, gen_finished: 'invalid' }, 2), '#2 · -');
    assert.equal(label({ ...timing, gen_finished: '2026-10-27T00:00:00Z' }, 2), '#2 · -');
    assert.equal(label({ ...timing, gen_finished: timing.gen_started }, 2, 0), '#2 · 0 · 0s');
});

test('reply candidates use their own timing even when their text and token count match', () => {
    const message = { ...timing, swipe_id: 1, swipe_info: [timing, { ...timing, gen_finished: '2026-10-28T00:00:25Z' }] };
    assert.equal(label(message, 2, 123), '#2 · 123 · 25s');
    message.swipe_id = 0;
    assert.equal(label(message, 2, 123), '#2 · 123 · 13s');
    message.swipe_info[0] = { extra: {} };
    assert.equal(label(message, 2, 123), '#2 · 123');
});

test('reply metadata shows saved fees and labels estimates by selected branch', () => {
    const direct = { ...timing, extra: { independentCost: { usd: 0.9913824, estimated: false } } };
    assert.equal(label(direct, 0, 7), '#0 · 7 · 13s · $0.991');
    assert.equal(label({ ...direct, is_user: true }, 0, 7), '#0 · 7');
    const estimated = { ...timing, extra: { independentCost: { usd: 0.1, estimated: true } } };
    const branched = { ...direct, swipes: ['same', 'same', 'same'], swipe_info: [direct, estimated, timing], swipe_id: 1 };
    assert.equal(label(branched, 0, 7), '#0 · 7 · 13s · 约 $0.100');
    branched.swipe_id = 2;
    assert.equal(label(branched, 0, 7), '#0 · 7 · 13s');
});

test('replies with recorded output tokens can show the output subtotal using the current rate', () => {
    const recorded = { ...timing, extra: { token_count: 179 } };
    assert.equal(label(recorded, 2, 183, 36), '#2 · 183 · 13s · $0.006');
    assert.equal(label(recorded, 2, 183), '#2 · 183 · 13s');
    assert.equal(label({ extra: { token_count: 179 } }, 2, 183, 36), '#2 · 183');
    const selected = { ...recorded, swipes: ['a', 'b'], swipe_id: 1, swipe_info: [recorded, { ...timing, extra: { token_count: 200 } }] };
    assert.equal(label(selected, 2, 183, 36), '#2 · 183 · 13s · $0.007');
    selected.swipe_info[1] = timing;
    assert.equal(label(selected, 2, 183, 36), '#2 · 183 · 13s');
    selected.swipe_info[1] = { ...timing, extra: { token_count: 200, independentCost: { usd: 0.0065, estimated: false } } };
    assert.equal(label(selected, 2, 183, 36), '#2 · 183 · 13s · $0.007');
});
