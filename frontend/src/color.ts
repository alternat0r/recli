// Conversion between "#rrggbb" and hue, saturation, lightness, for the colour picker.

export interface Hsl {
    h: number; // 0 to 360
    s: number; // 0 to 100
    l: number; // 0 to 100
}

export const isHex = (value: string) => /^#[0-9a-f]{6}$/i.test(value);

export function toHsl(hex: string): Hsl {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (d === 0) return {h: 0, s: 0, l: Math.round(l * 100)};
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return {h: Math.round(h * 60), s: Math.round(s * 100), l: Math.round(l * 100)};
}

export function toHex({h, s, l}: Hsl): string {
    const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
    const channel = (n: number) => {
        const k = (n + h / 30) % 12;
        const v = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
        return Math.round(v * 255).toString(16).padStart(2, '0');
    };
    return `#${channel(0)}${channel(8)}${channel(4)}`;
}
