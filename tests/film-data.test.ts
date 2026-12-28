import { describe, expect, it } from 'vitest';
import { between, filmOf, numbers, spanOf, stillOf, traceAt } from '../lib/film-data.ts';

const typed = (values: number[], shape?: string) => ({
	dtype: 'f4',
	bdata: btoa(String.fromCharCode(...new Uint8Array(new Float32Array(values).buffer))),
	...(shape ? { shape } : {}),
});

/** Two frames of a field of 2 rows and 3 columns with an outline. */
const animation = (): any => ({
	data: [
		{ type: 'heatmap', x: [0, 1, 2], y: [0, 2], z: typed([1, 2, 3, 4, 5, 6], '2, 3'), coloraxis: 'coloraxis' },
		{ type: 'scatter', mode: 'lines', x: [0, 1], y: [0, 1] },
	],
	frames: [0, 1].map((i) => ({
		name: String(i),
		traces: [0, 1],
		data: [{ type: 'heatmap', z: typed([1, 2, 3, 4, 5, 6 + i], '2, 3') }, { x: [0, i], y: [0, i] }],
		layout: { title: { text: `at ${i}` } },
	})),
	layout: {
		title: { text: 'at 0', x: 0.5 },
		margin: { b: 150 },
		coloraxis: { cmin: 0, cmax: 7, colorscale: [[0, '#000'], [1, '#fff']] },
		sliders: [{ currentvalue: { prefix: 't = ' }, steps: [0, 1].map((i) => ({ label: `${i}.5`, method: 'animate', args: [[String(i)], {}] })) }],
		updatemenus: [{ buttons: [{ method: 'animate', args: [null, { frame: { duration: 40 } }] }] }],
	},
});

describe('filmOf', () => {
	it('reads the fields, the lines and the controls', () => {
		expect(filmOf(animation())).toMatchObject({
			count: 2,
			labels: ['0.5', '1.5'],
			prefix: 't = ',
			interval: 40,
			moving: [],
			layers: [
				{ kind: 'field', trace: 0, rows: 2, columns: 3, extent: [-0.5, 2.5, -1, 3] },
				{ kind: 'lines', trace: 1 },
			],
		});
	});

	it('finds the axes of a zoom', () => {
		const zoom = animation();
		zoom.frames[1].layout.xaxis = { range: [0, 1] };
		expect(filmOf(zoom)!.moving).toEqual(['xaxis']);
	});

	it.each<[string, (figure: any) => void]>([
		['no frames', (f) => (f.frames = [])],
		['no slider', (f) => (f.layout.sliders = [])],
		['steps of other frames', (f) => (f.layout.sliders[0].steps[1].args[0] = ['0'])],
		['uneven cells', (f) => (f.data[0].x = [0, 1, 5])],
		['cells that move', (f) => (f.frames[1].data[0].x = [1, 2, 3])],
		['another number of cells', (f) => (f.frames[1].data[0].z = typed([1, 2, 3, 4], '2, 2'))],
		['no fixed colour scale', (f) => delete f.layout.coloraxis.cmin],
		['a colour scale that changes', (f) => (f.frames[1].layout.coloraxis = { cmin: 1 })],
		['a logarithmic axis', (f) => (f.layout.xaxis = { type: 'log' })],
		['smoothed cells', (f) => (f.data[0].zsmooth = 'best')],
		['markers that move', (f) => (f.data[1].mode = 'markers')],
		['shapes that change', (f) => (f.frames[1].layout.shapes = [{ type: 'line' }])],
		['only lines', (f) => (f.data[0] = { type: 'scatter', mode: 'lines', x: [0], y: [0] })],
	])('leaves %s to plotly.js', (_, change) => {
		const figure = animation();
		change(figure);
		expect(filmOf(figure)).toBeNull();
	});

	it('leaves a trace that never changes to plotly.js, unless the view moves', () => {
		const figure = animation();
		figure.data.push({ type: 'scatter', mode: 'markers', x: [1], y: [1] });
		expect(filmOf(figure)!.layers).toHaveLength(2);
		figure.frames[1].layout.xaxis = { range: [0, 1] };
		expect(filmOf(figure)).toBeNull();
	});
});

describe('the frames of a film', () => {
	it('are the traces of the figure with the changes of the frame', () => {
		const film = filmOf(animation())!;
		expect(traceAt(film, 0, 1)).toMatchObject({ coloraxis: 'coloraxis', x: [0, 1, 2] });
		expect([...Array.from(numbers(traceAt(film, 0, 1).z)!)]).toEqual([1, 2, 3, 4, 5, 7]);
	});

	it('are still figures without controls', () => {
		const still = stillOf(filmOf(animation())!, 1);
		expect(still.frames).toBeUndefined();
		expect(still.layout).toMatchObject({ title: { text: 'at 1', x: 0.5 }, margin: { b: 60 } });
		expect(still.layout).not.toHaveProperty('sliders');
		expect(still.layout).not.toHaveProperty('updatemenus');
	});
});

describe('numbers', () => {
	it('reads lists, rows and typed arrays', () => {
		expect(numbers([1, null])).toEqual([1, NaN]);
		expect(numbers([[1, 2], [3, 4]])).toEqual([1, 2, 3, 4]);
		expect(Array.from(numbers(typed([1, 2]))!)).toEqual([1, 2]);
		expect(numbers(['a'])).toBeNull();
		expect(numbers(undefined)).toBeNull();
	});
});

describe('between', () => {
	it('shifts a view of the same size evenly', () => {
		expect(between([0, 2], [1, 3], 0.5)).toEqual([0.5, 2.5]);
	});

	it('shrinks a zoom by the same factor in the same time, around the point it aims at', () => {
		const [low, high] = between([-4, 4], [-1, 1], 0.5);
		expect(low).toBeCloseTo(-2);
		expect(high).toBeCloseTo(2);
		expect(between([0, 8], [0, 2], 0.5)[0]).toBeCloseTo(0);
		expect(between([0, 8], [3, 5], 1)).toEqual([3, 5]);
	});
});

describe('spanOf', () => {
	it('gives the edges of the view in shares of the field, whose rows may decrease', () => {
		expect(spanOf([0, 1, 0, 1], [0, 4, 2, 0])).toEqual([0, 0.25, 1, 0.5]);
	});

	it('tells the cells apart a billion times into a zoom', () => {
		const [x, size] = [-0.743643887037151, 4 / 2 ** 30];
		const [left, right] = spanOf([x, x + size / 2, 0, 1], [x - size, x + size, 0, 1]);
		expect(left).toBeCloseTo(0.5, 6);
		expect(right).toBeCloseTo(0.75, 6);
	});
});
