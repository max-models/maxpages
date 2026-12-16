// A Plotly layout template from the design tokens, for the figures an app draws itself (the docs'
// PlotlyFigure maps the traces of a web figure to the same palette; see plotly-theme.ts). Pure:
// `read` gives the value of a CSS variable, in a browser
// `(name) => getComputedStyle(document.documentElement).getPropertyValue(name)`. Call it again
// when the colour scheme changes (the `mm-theme` event of app/theme.js).

import { PALETTE_SIZE } from './plotly-theme';

export type ReadToken = (name: string) => string;

/** The template: the data palette as colorway, the page's text, hairline grid, no own background. */
export function appPlotlyTemplate(read: ReadToken): Record<string, any> {
	const token = (name: string) => read(name).trim();
	const text = token('--mm-text');
	const muted = token('--mm-text-muted');
	const grid = token('--mm-hairline');
	const axis = { gridcolor: grid, zerolinecolor: token('--mm-hairline-strong'), linecolor: token('--mm-hairline-strong'), tickcolor: token('--mm-hairline-strong'), automargin: true };
	return {
		layout: {
			colorway: Array.from({ length: PALETTE_SIZE }, (_, k) => token(`--mm-data-${k + 1}`)),
			paper_bgcolor: 'rgba(0,0,0,0)',
			plot_bgcolor: 'rgba(0,0,0,0)',
			font: { family: token('--mm-font'), color: text, size: 12 },
			title: { font: { family: token('--mm-font-headings'), color: text } },
			legend: { font: { color: muted }, bgcolor: 'rgba(0,0,0,0)' },
			xaxis: axis,
			yaxis: axis,
			margin: { l: 56, r: 16, t: 32, b: 48 },
		},
	};
}
