export const readingFields = [
    ['fontSize', '聊天正文字号（px）', 15, 12, null, 1],
    ['inputFontSize', '输入框字号（px）', '', 12, 36, 'any'],
    ['letterSpacing', '字间距（px）', .15, 0, 6, .1],
    ['lineHeight', '行间距（倍）', 1.95, 1.2, 3.5, .05],
    ['paragraphSpacing', '段间距（px）', 10, 0, 60, 1],
];
export const maxSendDelay = Math.floor(2147483647 / 1000);

export function sendDelaySeconds(value, strict = false) {
    const seconds = value == null || value === '' ? 5 : Number(value);
    if (Number.isInteger(seconds) && seconds >= 0 && seconds <= maxSendDelay) return seconds;
    if (strict) throw new Error('发送延迟须为有效的非负整数秒。');
    return 5;
}

export function sendCostSettings(value, strict = false) {
    const enabled = value?.enabled === true;
    const number = (key, label, valid) => {
        const amount = Number(value?.[key] ?? 0);
        if (amount >= 0 && valid(amount)) return amount || 0;
        if (strict) throw new Error(`${label}的数值无效。`);
        return 0;
    };
    return {
        enabled,
        inputPrice: number('inputPrice', '输入计费', Number.isFinite),
        outputPrice: number('outputPrice', '输出计费', Number.isFinite),
        outputTokens: number('outputTokens', '预计输出 Token', Number.isSafeInteger),
        warningThreshold: number('warningThreshold', '预计费用阈值', Number.isFinite),
    };
}

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 8 });

export function formatUsd(amount) {
    return amount > 0 && amount < 1e-8 ? '< $0.00000001' : usd.format(amount);
}

function tokenCost(tokens, price) {
    return tokens / 1_000_000 * price;
}

export function replyCost(inputTokens, outputTokens, { inputPrice, outputPrice }, estimated) {
    const valid = value => Number.isSafeInteger(value) && value >= 0;
    if ((inputPrice > 0 && !valid(inputTokens)) || (outputPrice > 0 && !valid(outputTokens))) return;
    const usd = tokenCost(inputPrice ? inputTokens : 0, inputPrice) + tokenCost(outputPrice ? outputTokens : 0, outputPrice);
    if (Number.isFinite(usd) && usd >= 0) return { usd, estimated };
}

export function sendCostPreview(inputTokens, { inputPrice, outputPrice, outputTokens, warningThreshold }) {
    const outputCost = tokenCost(outputTokens, outputPrice);
    const counted = Number.isSafeInteger(inputTokens) && inputTokens > 0;
    const total = counted ? tokenCost(inputTokens, inputPrice) + outputCost : inputPrice === 0 ? outputCost : undefined;
    const output = `预计输出 ${outputTokens} Token`;
    if (Number.isFinite(total)) {
        // Ignore rounding noise from binary multiplication at the threshold boundary.
        const exceedsThreshold = warningThreshold > 0 && total - warningThreshold > Number.EPSILON * total * 4;
        const detail = counted ? `输入 ${inputTokens} Token，${output}` : `${output}，输入免费`;
        const warning = exceedsThreshold ? `已超过设定的 $${warningThreshold} 阈值。` : '';
        return { message: `本次预计消耗 ${formatUsd(total)}（${detail}）。${warning}`, exceedsThreshold };
    }
    let message;
    if (counted) message = '本次预计费用超出可计算范围，请检查计费设置。';
    else if (!Number.isFinite(outputCost)) message = '无法统计本次输入 Token，且预计输出费用超出可计算范围。';
    else message = `无法统计本次输入 Token。预计输出费用 ${formatUsd(outputCost)}（${output}），总费用暂无法估算。`;
    return { message, exceedsThreshold: false };
}

export function readingSettings(value = {}, strict = false) {
    const settings = Object.fromEntries(readingFields.map(([key, label, fallback, min, max]) => {
        const number = value[key] === '' || value[key] == null ? fallback : Number(value[key]);
        if (number === '') return [key, ''];
        const upperBound = max ?? Infinity;
        if (strict && (!Number.isFinite(number) || number < min || number > upperBound)) {
            throw new Error(max == null ? `${label}须为不小于 ${min} 的有限数字。` : `${label}的范围是 ${min}–${max}。`);
        }
        return [key, Number.isFinite(number) ? Math.min(upperBound, Math.max(min, number)) : fallback];
    }));
    const color = String(value.dialogueColor ?? '').trim();
    const validColor = /^#?(?:[\da-f]{3}|[\da-f]{6})$/i.test(color);
    if (strict && color && !validColor) throw new Error('对话文字颜色请填写 3 位或 6 位十六进制色号，例如 #68280f；留空跟随主题。');
    settings.dialogueColor = validColor ? `#${color.replace(/^#/, '').toLowerCase()}` : '';
    settings.sendDelay = sendDelaySeconds(value.sendDelay, strict);
    settings.costEstimate = sendCostSettings(value.costEstimate, strict);
    return settings;
}
export function applyReading(value, root = document.documentElement) {
    const settings = readingSettings(value);
    for (const [key, unit] of [['fontSize', 'px'], ['letterSpacing', 'px'], ['lineHeight', ''], ['paragraphSpacing', 'px']]) root.style.setProperty(`--reading-${key}`, `${settings[key]}${unit}`);
    root.style.setProperty('--reading-dialogueColor', settings.dialogueColor);
    root.style.setProperty('--reading-inputFontSize', settings.inputFontSize === '' ? '' : `${settings.inputFontSize}px`);
}
