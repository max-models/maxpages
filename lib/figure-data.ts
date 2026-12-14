// The numbers behind a Plotly figure, for the "Data" and "CSV" actions of PlotlyFigure. Only the
// Cartesian traces (x and y arrays) can be written as a table; a heatmap or a 3-D surface is left
// to the figure itself.
//
// maxplotlib (and Plotly itself) writes a numeric array as {"dtype": "f8", "bdata": "..."} with the
// values little-endian in base64, not as a JSON list; both forms are read here.
import type { Figure } from './plotly-theme.ts';

interface Trace {
	name?: string;
	x?: unknown;
	y?: unknown;
}

const BYTES: Record<string, { size: number; read: (view: DataView, at: number) => number }> = {
	i1: { size: 1, read: (view, at) => view.getInt8(at) },
	u1: { size: 1, read: (view, at) => view.getUint8(at) },
	i2: { size: 2, read: (view, at) => view.getInt16(at, true) },
	u2: { size: 2, read: (view, at) => view.getUint16(at, true) },
	i4: { size: 4, read: (view, at) => view.getInt32(at, true) },
	u4: { size: 4, read: (view, at) => view.getUint32(at, true) },
	i8: { size: 8, read: (view, at) => Number(view.getBigInt64(at, true)) },
	u8: { size: 8, read: (view, at) => Number(view.getBigUint64(at, true)) },
	f4: { size: 4, read: (view, at) => view.getFloat32(at, true) },
	f8: { size: 8, read: (view, at) => view.getFloat64(at, true) },
};

function base64(text: string): Uint8Array {
	// atob is in the browser and in Node 18+
	return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}

/** The values of an array field: a JSON list, a typed array, or Plotly's {dtype, bdata}. */
export function valuesOf(field: unknown): unknown[] | null {
	if (Array.isArray(field)) return field;
	if (ArrayBuffer.isView(field)) return Array.from(field as unknown as ArrayLike<number>);
	if (!field || typeof field !== 'object') return null;
	const { dtype, bdata, shape } = field as { dtype?: unknown; bdata?: unknown; shape?: unknown };
	// a 2-D array (a heatmap's z) is not a column of a table
	if (Array.isArray(shape) && shape.length > 1) return null;
	if (typeof dtype !== 'string' || typeof bdata !== 'string') return null;
	const type = BYTES[dtype];
	if (!type) return null;
	const bytes = base64(bdata);
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const count = Math.floor(bytes.byteLength / type.size);
	return Array.from({ length: count }, (_, index) => type.read(view, index * type.size));
}

const value = (item: unknown): string => {
	if (item === null || item === undefined) return '';
	if (item instanceof Date) return item.toISOString();
	return String(item);
};

const traceName = (trace: Trace, index: number): string => (typeof trace.name === 'string' && trace.name ? trace.name : `trace ${index + 1}`);

/** The Cartesian traces of a figure with their x and y arrays. */
export function cartesian(figure: Figure): { name: string; x: unknown[]; y: unknown[] }[] {
	const data = (figure.data ?? []) as Trace[];
	const traces: { name: string; x: unknown[]; y: unknown[] }[] = [];
	data.forEach((trace, index) => {
		const x = valuesOf(trace.x);
		const y = valuesOf(trace.y);
		if (x && y) traces.push({ name: traceName(trace, index), x, y });
	});
	return traces;
}

const escape = (text: string): string => (/[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);

/** The figure as CSV (`trace,x,y`), or null when it has no Cartesian trace. */
export function csvOf(figure: Figure): string | null {
	const traces = cartesian(figure);
	if (traces.length === 0) return null;
	const rows: string[][] = [['trace', 'x', 'y']];
	for (const trace of traces) {
		const n = Math.min(trace.x.length, trace.y.length);
		for (let i = 0; i < n; i++) rows.push([trace.name, value(trace.x[i]), value(trace.y[i])]);
	}
	return `${rows.map((row) => row.map(escape).join(',')).join('\n')}\n`;
}

/** A table of the first `limit` rows of the Cartesian traces, for the accessible data disclosure. */
export function tableOf(figure: Figure, limit = 200): { rows: string[][]; truncated: boolean } | null {
	const traces = cartesian(figure);
	if (traces.length === 0) return null;
	const rows: string[][] = [];
	let total = 0;
	for (const trace of traces) {
		const n = Math.min(trace.x.length, trace.y.length);
		total += n;
		for (let i = 0; i < n && rows.length < limit; i++) rows.push([trace.name, value(trace.x[i]), value(trace.y[i])]);
	}
	return { rows, truncated: total > rows.length };
}
