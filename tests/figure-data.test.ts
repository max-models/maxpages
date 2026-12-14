import { describe, expect, it } from 'vitest';
import { cartesian, csvOf, tableOf } from '../lib/figure-data.ts';

const figure = {
	data: [
		{ name: 'first, "quoted"', x: [0, 1], y: [2, 3] },
		{ name: 'second', x: [0, 1], y: [4, 5] },
		{ type: 'heatmap', z: [[1, 2]] },
	],
};

describe('figure data', () => {
	it('finds the Cartesian traces', () => {
		expect(cartesian(figure).map((trace) => trace.name)).toEqual(['first, "quoted"', 'second']);
	});

	it('writes CSV with a header and quoted values', () => {
		expect(csvOf(figure)).toBe('trace,x,y\n"first, ""quoted""",0,2\n"first, ""quoted""",1,3\nsecond,0,4\nsecond,1,5\n');
	});

	it('is null without Cartesian data', () => {
		expect(csvOf({ data: [{ type: 'heatmap', z: [[1]] }] })).toBeNull();
		expect(tableOf({ data: [{ type: 'heatmap', z: [[1]] }] })).toBeNull();
	});

	it('reads Plotly\'s typed arrays (dtype, bdata)', () => {
		const bytes = new Uint8Array(new Float64Array([0, 1, 2]).buffer);
		const bdata = btoa(String.fromCharCode(...bytes));
		const encoded = { data: [{ name: 'typed', x: { dtype: 'f8', bdata }, y: { dtype: 'f8', bdata } }] } as any;
		expect(cartesian(encoded)[0].x).toEqual([0, 1, 2]);
		expect(csvOf(encoded)).toBe('trace,x,y\ntyped,0,0\ntyped,1,1\ntyped,2,2\n');
	});

	it('limits the table and says it was cut', () => {
		const long = { data: [{ x: Array.from({ length: 300 }, (_, i) => i), y: Array.from({ length: 300 }, (_, i) => i) }] };
		expect(tableOf(long, 200)).toEqual({
			rows: Array.from({ length: 200 }, (_, i) => ['trace 1', String(i), String(i)]),
			truncated: true,
		});
	});
});
