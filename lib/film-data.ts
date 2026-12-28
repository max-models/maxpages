// The frames of an animated Plotly figure, read for the film player (lib/film.ts), which draws
// them on the GPU instead of having plotly.js redraw its heatmaps. Pure functions, tested in
// tests/film-data.test.ts.
import type { Figure, Trace } from './plotly-theme.ts';

/** A heatmap of a film; its values are read frame by frame. */
export interface FilmField {
	kind: 'field';
	/** The index of the trace in `figure.data`. */
	trace: number;
	columns: number;
	rows: number;
	/** The edges of the heatmap: left, right, first row, last row (either may decrease). */
	extent: [number, number, number, number];
}

/** A trace of plain lines, such as the outlines of patches. */
export interface FilmLines {
	kind: 'lines';
	trace: number;
}

export interface Film {
	figure: Figure;
	/** The number of frames. */
	count: number;
	/** The label of each frame, e.g. its time. */
	labels: string[];
	/** Written before the label, e.g. `t = `. */
	prefix: string;
	/** Milliseconds between two frames. */
	interval: number;
	/** What the player draws, in the order of the traces. */
	layers: (FilmField | FilmLines)[];
	/** The axes whose range changes between frames (a zoom), e.g. `xaxis`. */
	moving: string[];
}

const ARRAYS: Record<string, new (buffer: ArrayBuffer) => ArrayLike<number>> = {
	i1: Int8Array,
	u1: Uint8Array,
	i2: Int16Array,
	u2: Uint16Array,
	i4: Int32Array,
	u4: Uint32Array,
	f4: Float32Array,
	f8: Float64Array,
};

function bytesOf(text: string): ArrayBuffer {
	const native = (Uint8Array as any).fromBase64; // several times faster, where a browser has it
	if (native) return native.call(Uint8Array, text).buffer;
	const binary = atob(text);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes.buffer;
}

/** The numbers of an array of a figure, a list (of lists) or Plotly's typed array; else null. */
export function numbers(source: any): ArrayLike<number> | null {
	if (Array.isArray(source)) {
		const flat = Array.isArray(source[0]) ? source.flat() : source;
		return flat.every((value) => value === null || typeof value === 'number') ? flat.map((value) => value ?? NaN) : null;
	}
	const type = ARRAYS[source?.dtype];
	return type && typeof source.bdata === 'string' ? new type(bytesOf(source.bdata)) : null;
}

/** The edges of evenly spaced cells given by their centres (or edges); null if they are not. */
function edges(source: any, cells: number): [number, number] | null {
	const at = numbers(source);
	if (!at || at.length < 2 || (at.length !== cells && at.length !== cells + 1)) return null;
	const step = (at[at.length - 1] - at[0]) / (at.length - 1);
	for (let i = 0; i < at.length; i++) {
		if (!(Math.abs(at[i] - at[0] - i * step) < 0.01 * Math.abs(step))) return null;
	}
	return at.length === cells ? [at[0] - step / 2, at[at.length - 1] + step / 2] : [at[0], at[at.length - 1]];
}

function shapeOf(z: any): [number, number] | null {
	if (Array.isArray(z)) return Array.isArray(z[0]) ? [z.length, z[0].length] : null;
	const shape = typeof z?.shape === 'string' ? z.shape.split(',').map(Number) : z?.shape;
	return Array.isArray(shape) && shape.length === 2 ? [shape[0], shape[1]] : null;
}

const axisOf = (trace: Trace, letter: 'x' | 'y') => `${letter}axis${String(trace[`${letter}axis`] ?? letter).slice(1)}`;

/** The keys of the layout that hold a trace's axes. */
export const axesOf = (trace: Trace): [string, string] => [axisOf(trace, 'x'), axisOf(trace, 'y')];

function fieldOf(trace: Trace, index: number, layout: Record<string, any>): FilmField | null {
	const scale = layout[trace.coloraxis] ?? trace;
	const [low, high] = trace.coloraxis ? [scale.cmin, scale.cmax] : [trace.zmin, trace.zmax];
	// only the scales written out as stops: plotly.js knows the names of the others
	if (!Array.isArray(scale.colorscale)) return null;
	if (typeof low !== 'number' || typeof high !== 'number' || trace.zsmooth || trace.transpose || trace.texttemplate || trace.xgap || trace.ygap) return null;
	const shape = shapeOf(trace.z);
	if (!shape) return null;
	const x = edges(trace.x, shape[1]);
	const y = edges(trace.y, shape[0]);
	return x && y && { kind: 'field', trace: index, rows: shape[0], columns: shape[1], extent: [...x, ...y] };
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The film of an animated figure, or null for one that plotly.js has to draw itself: the player
 * knows heatmaps of evenly spaced cells on fixed colour scales, plain lines, titles and linear axes.
 */
export function filmOf(figure: Figure): Film | null {
	const { data = [], layout = {}, frames = [] } = figure;
	const steps = layout.sliders?.[0]?.steps ?? [];
	if (frames.length < 2 || steps.length !== frames.length || layout.sliders.length !== 1) return null;
	const changing = new Set<number>();
	const moving = new Set<string>();
	for (const [i, frame] of frames.entries()) {
		const target = steps[i]?.args?.[0]?.[0];
		if (steps[i]?.method !== 'animate' || String(target) !== String(frame.name)) return null;
		for (const [j, change] of (frame.data ?? []).entries()) {
			const trace = frame.traces?.[j] ?? j;
			// cells that move, or change their number, are plotly.js's
			if (data[trace]?.type === 'heatmap' && (change.x || change.y || (change.z && !sameJson(shapeOf(change.z), shapeOf(data[trace].z))))) return null;
			changing.add(trace);
		}
		for (const [key, value] of Object.entries<any>(frame.layout ?? {})) {
			if (/^[xy]axis\d*$/.test(key) && Object.keys(value).every((name) => name === 'range') && value.range?.length === 2) moving.add(key);
			else if (key !== 'title' && !sameJson(value, layout[key] ?? [])) return null;
		}
	}
	const layers: Film['layers'] = [];
	for (const [index, trace] of data.entries()) {
		const isField = trace.type === 'heatmap';
		if (!isField && !changing.has(index) && !moving.size) continue; // plotly.js draws it once
		if (axesOf(trace).some((key) => !['-', 'linear', undefined].includes(layout[key]?.type))) return null;
		if (isField) {
			const field = fieldOf(trace, index, layout);
			if (!field) return null;
			layers.push(field);
		} else if ((trace.type ?? 'scatter') === 'scatter' && trace.mode === 'lines' && (trace.fill ?? 'none') === 'none' && (trace.line?.shape ?? 'linear') === 'linear' && (trace.line?.dash ?? 'solid') === 'solid') {
			layers.push({ kind: 'lines', trace: index });
		} else return null;
	}
	if (!layers.some((layer) => layer.kind === 'field')) return null;
	const buttons = (layout.updatemenus ?? []).flatMap((menu: any) => menu.buttons ?? []);
	const interval = buttons.map((button: any) => button.args?.[1]?.frame?.duration).find((duration: any) => duration > 0);
	return {
		figure,
		count: frames.length,
		labels: steps.map((step: any, i: number) => String(step.label ?? i)),
		prefix: String(layout.sliders[0].currentvalue?.prefix ?? ''),
		interval: interval ?? 100,
		layers,
		moving: [...moving],
	};
}

/** A trace as it is in a frame. */
export function traceAt(film: Film, index: number, frame: number): Trace {
	const { data = [], traces } = film.figure.frames![frame];
	const at = traces ? traces.indexOf(index) : index;
	return { ...film.figure.data![index], ...(data[at] ?? {}) };
}

/** The figure of one frame, without its controls: what plotly.js draws while the film stands still. */
export function stillOf(film: Film, frame: number): Figure {
	const { data = [], layout = {} } = film.figure;
	const { sliders, updatemenus, ...rest } = layout;
	const out: Record<string, any> = { ...rest };
	for (const [key, value] of Object.entries<any>(film.figure.frames![frame].layout ?? {})) {
		out[key] = Array.isArray(value) || typeof value !== 'object' ? value : { ...out[key], ...value };
	}
	// a zoom's frames set the view: a view kept from an earlier frame does not hold in the next
	for (const key of film.moving) out[key] = { ...out[key], uirevision: `frame-${frame}` };
	// plasma-plots makes 70 to 90 px of room below the plot for the controls, which the page has
	if (typeof layout.margin?.b === 'number') out.margin = { ...layout.margin, b: Math.max(layout.margin.b - 90, 45) };
	return { data: data.map((_, index) => traceAt(film, index, frame)), layout: out };
}

/** A range between those of two frames; a zoom shrinks by the same factor in the same time. */
export function between(a: number[], b: number[], part: number): [number, number] {
	const [sizeA, sizeB] = [a[1] - a[0], b[1] - b[0]];
	if (!(sizeA * sizeB > 0) || Math.abs(sizeB / sizeA - 1) < 1e-6) return [a[0] + part * (b[0] - a[0]), a[1] + part * (b[1] - a[1])];
	const size = sizeA * (sizeB / sizeA) ** part;
	// the point that keeps its place while the view shrinks around it
	const share = (sizeA - size) / (sizeA - sizeB);
	const start = a[0] + share * (b[0] - a[0]);
	return [start, start + size];
}

/**
 * Where the edges of a view (left, right, bottom, top) lie in a field, 0 and 1 being the field's own
 * edges. The GPU has seven digits, too few for the coordinates deep in a zoom: they stay here.
 */
export function spanOf(view: number[], extent: number[]): [number, number, number, number] {
	const share = (value: number, axis: number) => (value - extent[axis]) / (extent[axis + 1] - extent[axis]);
	return [share(view[0], 0), share(view[1], 0), share(view[2], 2), share(view[3], 2)];
}
