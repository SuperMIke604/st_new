import test from 'node:test';
import assert from 'node:assert/strict';
import { readingSettings, applyReading, sendCostPreview } from '../reading.js';
test('reading settings survive persisted values and support zero spacing', () => {
    const input = { fontSize: '96', letterSpacing: '0', lineHeight: '2.25', paragraphSpacing: '0' };
    const value = readingSettings(input, true);
    assert.deepEqual(value, { fontSize: 96, inputFontSize: '', letterSpacing: 0, lineHeight: 2.25, paragraphSpacing: 0, dialogueColor: '', sendDelay: 5,
        costEstimate: { enabled: false, inputPrice: 0, outputPrice: 0, outputTokens: 0, warningThreshold: 0 } });
    assert.deepEqual(readingSettings(JSON.parse(JSON.stringify(value))), value);
    const style = new Map(); applyReading(value, { style: { setProperty: (key, value) => style.set(key, value) } });
    assert.equal(style.get('--reading-fontSize'), '96px'); assert.equal(style.get('--reading-lineHeight'), '2.25'); assert.equal(style.get('--reading-paragraphSpacing'), '0px');
});

test('the chat input size persists independently and can return to the device default', () => {
    const value = readingSettings({ fontSize: 21, inputFontSize: '24.5' }, true);
    assert.deepEqual(readingSettings(JSON.parse(JSON.stringify(value))), value);
    const style = new Map();
    const root = { style: { setProperty: (key, value) => style.set(key, value) } };
    applyReading(value, root);
    assert.equal(style.get('--reading-fontSize'), '21px');
    assert.equal(style.get('--reading-inputFontSize'), '24.5px');
    applyReading({ ...value, inputFontSize: '' }, root);
    assert.equal(style.get('--reading-inputFontSize'), '');
    assert.throws(() => readingSettings({ inputFontSize: 37 }, true), /输入框字号/);
});

test('font colors normalize, survive persistence and clear back to the theme', () => {
    for (const [input, expected] of [[' #AbC ', '#abc'], ['68280F', '#68280f'], ['#123456', '#123456'], ['', '']]) {
        const value = readingSettings({ dialogueColor: input }, true);
        assert.equal(value.dialogueColor, expected);
        assert.deepEqual(readingSettings(JSON.parse(JSON.stringify(value))), value);
        const style = new Map();
        applyReading(value, { style: { setProperty: (key, value) => style.set(key, value) } });
        assert.equal(style.get('--reading-dialogueColor'), expected);
    }
    assert.equal(readingSettings({ fontSize: 21 }).dialogueColor, '');
    for (const dialogueColor of ['red', '#12', '#ggg', '#12345678', 'var(--ink)', '#123; color:red']) {
        assert.equal(readingSettings({ dialogueColor }).dialogueColor, '');
        assert.throws(() => readingSettings({ dialogueColor }, true), /对话文字颜色/);
    }
});
test('invalid settings fall back safely on load and are rejected on save', () => {
    assert.equal(readingSettings({ fontSize: 'oops' }).fontSize, 15);
    assert.equal(readingSettings({ fontSize: 11 }).fontSize, 12);
    for (const value of [{ fontSize: 11 }, { fontSize: Infinity }, { letterSpacing: -1 }, { lineHeight: 0 }, { paragraphSpacing: -2 }]) assert.throws(() => readingSettings(value, true));
});

test('reading settings preserve immediate send and custom delays', () => {
    for (const sendDelay of [0, 2, 10]) {
        const value = readingSettings({ sendDelay: String(sendDelay) }, true);
        assert.equal(readingSettings(JSON.parse(JSON.stringify(value))).sendDelay, sendDelay);
    }
    for (const sendDelay of [-1, 1.5, Infinity, 2147484]) {
        assert.equal(readingSettings({ sendDelay }).sendDelay, 5);
        assert.throws(() => readingSettings({ sendDelay }, true), /发送延迟/);
    }
});

test('the optional cost estimate persists decimal prices and counts per million tokens', () => {
    const reading = readingSettings({ sendTokenLimit: 4096, costEstimate: { enabled: true, inputPrice: '2.5', outputPrice: '10', outputTokens: '600', warningThreshold: '0.02' } }, true);
    assert.equal(Object.hasOwn(reading, 'sendTokenLimit'), false);
    assert.deepEqual(readingSettings(JSON.parse(JSON.stringify(reading))), reading);
    assert.match(sendCostPreview(7200, reading.costEstimate).message, /\$0\.024（输入 7200 Token，预计输出 600 Token）/);
    assert.match(sendCostPreview(undefined, reading.costEstimate).message, /预计输出费用 \$0\.006.*总费用暂无法估算/);
    assert.match(sendCostPreview(undefined, { ...reading.costEstimate, inputPrice: 0 }).message, /预计消耗 \$0\.006.*输入免费/);
    assert.match(sendCostPreview(1, { inputPrice: 0.001, outputPrice: 0, outputTokens: 0 }).message, /< \$0\.00000001/);
    for (const costEstimate of [{ inputPrice: -0.1 }, { outputPrice: Infinity }, { outputTokens: 1.5 }, { warningThreshold: -0.5 }, { warningThreshold: Infinity }]) {
        assert.throws(() => readingSettings({ costEstimate }, true), /数值无效/);
        assert.deepEqual(readingSettings({ costEstimate }).costEstimate, readingSettings().costEstimate);
    }
});

test('the dollar warning triggers only above a positive threshold and with a known total', () => {
    const estimate = { inputPrice: 7.2, outputPrice: 36, outputTokens: 2760 };
    const above = sendCostPreview(123892, { ...estimate, warningThreshold: 0.991382 });
    assert.equal(above.exceedsThreshold, true);
    assert.match(above.message, /\$0\.9913824.*超过设定的 \$0\.991382/);
    for (const warningThreshold of [0, 0.9913824, 1]) {
        assert.equal(sendCostPreview(123892, { ...estimate, warningThreshold }).exceedsThreshold, false);
    }
    assert.equal(sendCostPreview(undefined, { ...estimate, warningThreshold: 0.01 }).exceedsThreshold, false);
});
