// The design tokens (styles/tokens.css): both colour schemes define the same tokens, the docs'
// Starlight variables are mapped onto them, and the app components use only tokens.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const tokens = read('styles/tokens.css');
const names = (css: string) => new Set([...css.matchAll(/(--mm-[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
// the block of a selector, up to its closing brace
const block = (css: string, selector: string) => {
	const start = css.indexOf(selector + ' {');
	return css.slice(start, css.indexOf('\n}', start));
};
const dark = block(tokens, ':root');
const light = block(tokens, ":root[data-theme='light']");

describe('tokens.css', () => {
	it('gives the light scheme a value for every colour the dark one has', () => {
		const colours = [...names(dark)].filter((n) => !/space|text-(xs|sm|base|lg|xl)|font|radius|focus|ease|height|text-muted|text-faint|bg-raised|bg-inset|shadow/.test(n));
		const missing = colours.filter((n) => !names(light).has(n));
		expect(missing).toEqual([]);
	});
	it('defines the eight data colours in both schemes', () => {
		for (let k = 1; k <= 8; k++) {
			expect(names(dark).has(`--mm-data-${k}`)).toBe(true);
			expect(names(light).has(`--mm-data-${k}`)).toBe(true);
		}
	});
});

describe('theme.css', () => {
	const theme = read('styles/theme.css');
	it("maps Starlight's colours onto tokens, with no colour of its own", () => {
		const mapping = block(theme, ':root,\n:root[data-theme=\'light\']');
		const colours = [...mapping.matchAll(/(--sl-color-[a-z0-9-]+):\s*([^;]+);/g)];
		expect(colours.length).toBeGreaterThan(15);
		for (const [, name, value] of colours) expect(value, name).toMatch(/^var\(--mm-/);
	});
});

describe('app.css', () => {
	it('uses only tokens that exist', () => {
		const used = [...read('styles/app.css').matchAll(/var\((--mm-[a-z0-9-]+)/g)].map((m) => m[1]);
		const defined = names(tokens);
		expect(used.filter((n) => !defined.has(n))).toEqual([]);
	});
});
