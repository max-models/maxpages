import { describe, expect, it } from 'vitest';
import { appPlotlyTemplate } from '../lib/plotly-app-theme.ts';

describe('appPlotlyTemplate', () => {
	const tokens: Record<string, string> = { '--mm-text': ' #eee ', '--mm-text-muted': '#aaa', '--mm-hairline': 'rgba(1,1,1,.1)', '--mm-hairline-strong': 'rgba(1,1,1,.2)', '--mm-font': 'Sans', '--mm-font-headings': 'Serif' };
	for (let k = 1; k <= 8; k++) tokens[`--mm-data-${k}`] = `#00000${k}`;
	const template = appPlotlyTemplate((name) => tokens[name] ?? '');

	it('takes the colorway from the data palette and the text from the page', () => {
		expect(template.layout.colorway).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((k) => `#00000${k}`));
		expect(template.layout.font.color).toBe('#eee');
		expect(template.layout.title.font.family).toBe('Serif');
	});
	it('leaves the background to the page', () => {
		expect(template.layout.paper_bgcolor).toBe('rgba(0,0,0,0)');
		expect(template.layout.plot_bgcolor).toBe('rgba(0,0,0,0)');
	});
});
