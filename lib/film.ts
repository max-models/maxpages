// Plays an animated Plotly figure smoothly. plotly.js redraws a heatmap as a PNG for every
// frame, which takes tens of milliseconds, and hundreds on a phone. While a film plays or its
// slider moves, a canvas behind the axes shows the fields instead, drawn by the GPU at the
// screen's rate with the values blended between two frames; at rest plotly.js draws the frame
// itself, so hover labels, zoom, legend and downloads are its own.
import { createProgramInfo, createTexture, drawBufferInfo, primitives, setBuffersAndAttributes, setTextureFromArray, setUniforms, type ProgramInfo } from 'twgl.js';
import { axesOf, between, numbers, spanOf, stillOf, traceAt, type Film, type FilmField } from './film-data.ts';
import type { Figure } from './plotly-theme.ts';

const VERTEX = `#version 300 es
in vec4 position;
out vec2 place;
void main() {
	place = position.xy * 0.5 + 0.5;
	gl_Position = position;
}`;

// a cell without a value (NaN) is transparent; the values of two frames are blended, not their colours
const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 place;
out vec4 color;
uniform sampler2D first, second, colors;
uniform float part, opacity;
uniform vec2 scale; // the ends of the colour scale
uniform vec4 span; // the edges of the view (left, right, bottom, top) in shares of the field
const float MISSING = -1e30;
vec4 shade(float value) {
	float at = clamp((value - scale.x) / (scale.y - scale.x), 0.0, 1.0);
	vec4 c = texture(colors, vec2((at * 255.0 + 0.5) / 256.0, 0.5));
	return vec4(c.rgb * c.a, c.a);
}
void main() {
	vec2 cell = mix(span.xz, span.yw, place);
	if (any(lessThan(cell, vec2(0.0))) || any(greaterThanEqual(cell, vec2(1.0)))) discard;
	ivec2 index = ivec2(cell * vec2(textureSize(first, 0)));
	float a = texelFetch(first, index, 0).r, b = texelFetch(second, index, 0).r;
	bool hasA = a > MISSING, hasB = b > MISSING;
	if (hasA && hasB) color = shade(mix(a, b, part));
	else color = (hasA ? shade(a) * (1.0 - part) : vec4(0.0)) + (hasB ? shade(b) * part : vec4(0.0));
	color *= opacity;
}`;

interface Slot {
	texture: WebGLTexture;
	frame: number;
}

/** What the player needs of the page's figure. */
export interface FilmHost {
	/** The element of the plot (its `_fullLayout` is plotly.js's). */
	plot: HTMLElement;
	/** Draw a still figure with plotly.js, in the page's colours. */
	draw(figure: Figure): Promise<unknown>;
	/** Show a title while the film moves; plotly.js draws it at rest. */
	title(text: string): void;
}

const MOVING = 'is-moving';

export class FilmPlayer {
	private readonly film: Film;
	private host!: FilmHost;
	/** The place in the film, in frames; between two frames while it plays. */
	private at = 0;
	/** The frame that plotly.js shows. */
	private still = 0;
	private playing = false;
	private request = 0;
	private last = 0;
	private canvas?: HTMLCanvasElement;
	private lines?: HTMLCanvasElement;
	private gl?: WebGL2RenderingContext;
	private program?: ProgramInfo;
	private quad?: ReturnType<typeof primitives.createXYQuadBufferInfo>;
	private readonly slots = new Map<number, [Slot, Slot]>();
	private readonly colors = new Map<number, { key: string; texture: WebGLTexture }>();
	private readonly paths = new Map<string, [ArrayLike<number>, ArrayLike<number>]>();
	/** How much wider plotly.js draws the view of a zoom than the frame says (axes of equal scale). */
	private readonly margins = new Map<string, number>();
	private readonly button = document.createElement('button');
	private readonly slider = document.createElement('input');
	private readonly label = document.createElement('output');

	private constructor(film: Film) {
		this.film = film;
	}

	/** A player, or null where the browser cannot draw one: plotly.js then plays the animation. */
	static create(film: Film): FilmPlayer | null {
		const player = new FilmPlayer(film);
		return player.setUp() ? player : null;
	}

	/** Take over a plot that shows the first frame, with the controls below it. */
	attach(host: FilmHost) {
		this.host = host;
		this.addControls();
	}

	/** The figure at rest, for plotly.js. */
	get figure(): Figure {
		return stillOf(this.film, this.still);
	}

	play() {
		if (this.playing || !this.gl) return;
		if (this.at >= this.film.count - 1) this.at = 0;
		this.playing = true;
		this.last = 0;
		this.update();
		this.schedule();
	}

	/** Stop at the nearest frame. */
	pause() {
		this.playing = false;
		this.update();
		return this.settle();
	}

	private setUp(): boolean {
		const canvas = document.createElement('canvas');
		const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
		if (!gl || !this.compile(gl)) return false;
		this.canvas = canvas;
		this.lines = document.createElement('canvas');
		for (const element of [canvas, this.lines]) {
			element.className = 'plotly-film';
			element.setAttribute('aria-hidden', 'true');
		}
		// a browser may take the GPU away; until it is back, the slider still works, with plotly.js
		canvas.addEventListener('webglcontextlost', (event) => {
			event.preventDefault();
			this.gl = undefined;
			void this.pause();
		});
		canvas.addEventListener('webglcontextrestored', () => this.compile(gl));
		return true;
	}

	private compile(gl: WebGL2RenderingContext): boolean {
		this.slots.clear();
		this.colors.clear();
		this.program = createProgramInfo(gl, [VERTEX, FRAGMENT], (message: string) => console.warn(message));
		if (!this.program?.program) return false;
		this.quad = primitives.createXYQuadBufferInfo(gl);
		this.gl = gl;
		return true;
	}

	private addControls() {
		const bar = document.createElement('div');
		bar.className = 'plotly-film-controls not-content';
		this.button.type = 'button';
		this.button.addEventListener('click', () => (this.playing ? void this.pause() : this.play()));
		Object.assign(this.slider, { type: 'range', min: '0', max: String(this.film.count - 1), step: '1' });
		this.slider.setAttribute('aria-label', 'Frame');
		this.slider.addEventListener('input', () => {
			this.playing = false;
			this.at = Number(this.slider.value);
			this.update();
			this.schedule();
		});
		this.slider.addEventListener('change', () => void this.settle());
		bar.append(this.button, this.slider, this.label);
		this.host.plot.after(bar);
		this.update();
	}

	/** The controls and the title at the present place. */
	private update() {
		const frame = Math.round(this.at);
		const text = `${this.film.prefix}${this.film.labels[frame]}`;
		if (this.label.value !== text) {
			this.label.value = text;
			this.slider.setAttribute('aria-valuetext', text);
			const title = this.film.figure.frames![frame].layout?.title;
			if (title) this.host.title(typeof title === 'string' ? title : String(title.text ?? ''));
		}
		this.slider.value = String(frame);
		if (this.button.dataset.playing !== String(this.playing)) {
			this.button.dataset.playing = String(this.playing);
			this.button.textContent = this.playing ? '❚❚' : '▶';
			this.button.setAttribute('aria-label', this.playing ? 'Pause' : 'Play');
		}
	}

	private schedule() {
		if (!this.request) this.request = requestAnimationFrame((time) => this.tick(time));
	}

	private tick(time: number) {
		this.request = 0;
		if (!this.gl || !this.host.plot.isConnected) return;
		if (this.playing) {
			// after a pause of the page (a hidden tab) the film goes on where it was
			const passed = this.last ? Math.min(time - this.last, 250) : 0;
			this.last = time;
			this.at = Math.min(this.at + passed / this.film.interval, this.film.count - 1);
			this.update();
		}
		this.draw();
		this.setMoving(true);
		if (!this.playing) return;
		if (this.at >= this.film.count - 1) void this.pause();
		else this.schedule();
	}

	/** Hand the picture back to plotly.js: it draws the nearest frame, and then the canvas goes. */
	private async settle() {
		cancelAnimationFrame(this.request);
		this.request = 0;
		this.at = Math.round(this.at);
		this.update();
		if (this.at !== this.still) {
			this.still = this.at;
			// plotly.js takes a range smaller than the first one for a reader's zoom, which gives up
			// the shape of a plot with axes of equal scale (constrain: 'domain')
			for (const key of this.film.moving) delete (this.host.plot as any)._fullLayout[key]._inputRange;
			await this.host.draw(this.figure);
		}
		// not if the film has moved on in the meantime
		if (!this.playing && !this.request && this.at === this.still) this.setMoving(false);
	}

	private setMoving(moving: boolean) {
		const { plot } = this.host;
		if (!moving) return plot.classList.remove(MOVING);
		const box = plot.querySelector('.svg-container');
		// below plotly.js's axes and labels, whose ground is transparent
		if (box && this.canvas!.parentElement !== box) box.prepend(this.canvas!, this.lines!);
		plot.classList.add(MOVING);
		plot.classList.toggle('is-zooming', this.film.moving.length > 0);
		// the lines that the canvas draws; those that never change stay plotly.js's
		for (const layer of this.film.layers) {
			const uid = layer.kind === 'lines' && this.full(layer.trace)?.uid;
			if (uid) for (const line of plot.querySelectorAll(`.scatterlayer .trace${uid}`)) line.classList.add('plotly-film-line');
		}
	}

	private full(trace: number): any {
		return (this.host.plot as any)._fullData?.find((item: any) => item.index === trace);
	}

	/** An axis on the page: its place in the plot [px] and what it shows now. */
	private axis(key: string, frame: number, next: number, part: number) {
		const axis = (this.host.plot as any)._fullLayout[key];
		let range: [number, number] = [Number(axis.range[0]), Number(axis.range[1])];
		if (this.film.moving.includes(key)) {
			const rangeAt = (i: number): number[] => this.film.figure.frames![i].layout[key].range;
			if (!this.host.plot.classList.contains(MOVING)) {
				const said = rangeAt(this.still);
				this.margins.set(key, (range[1] - range[0]) / (said[1] - said[0]));
			}
			range = between(rangeAt(frame), rangeAt(next), part);
			const extra = ((range[1] - range[0]) * ((this.margins.get(key) ?? 1) - 1)) / 2;
			range = [range[0] - extra, range[1] + extra];
		}
		return { offset: axis._offset as number, length: axis._length as number, range };
	}

	private draw() {
		const { plot } = this.host;
		const gl = this.gl!;
		const frame = Math.min(Math.floor(this.at), this.film.count - 1);
		const next = Math.min(frame + 1, this.film.count - 1);
		const part = this.at - frame;
		const { width, height } = (plot as any)._fullLayout;
		const ratio = Math.min(devicePixelRatio || 1, 2);
		for (const canvas of [this.canvas!, this.lines!]) {
			const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
			if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
			Object.assign(canvas.style, { width: `${width}px`, height: `${height}px` });
		}
		const pen = this.lines!.getContext('2d')!;
		pen.setTransform(ratio, 0, 0, ratio, 0, 0);
		pen.clearRect(0, 0, width, height);
		gl.disable(gl.SCISSOR_TEST);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.useProgram(this.program!.program);
		setBuffersAndAttributes(gl, this.program!, this.quad!);
		for (const layer of this.film.layers) {
			const trace = this.full(layer.trace);
			// hidden in the legend, or in both frames of a zoom, which hides what is out of sight
			if (!trace || trace.visible === 'legendonly') continue;
			const shown = [frame, next].map((i) => traceAt(this.film, layer.trace, i).visible !== false);
			if (!shown[0] && !shown[1]) continue;
			const [x, y] = axesOf(this.film.figure.data![layer.trace]).map((key) => this.axis(key, frame, next, part));
			if (layer.kind === 'field') {
				const box = [x.offset, height - y.offset - y.length, x.length, y.length].map((v) => Math.round(v * ratio));
				gl.viewport(box[0], box[1], box[2], box[3]);
				const [first, second] = this.values(layer, frame, next);
				const { scale, texture } = this.scale(layer.trace, trace);
				setUniforms(this.program!, { first, second, part, colors: texture, scale, opacity: trace.opacity ?? 1, span: spanOf([...x.range, ...y.range], layer.extent) });
				drawBufferInfo(gl, this.quad!);
				continue;
			}
			const [xs, ys] = this.path(layer.trace, part < 0.5 ? frame : next);
			pen.save();
			pen.beginPath();
			pen.rect(x.offset, y.offset, x.length, y.length);
			pen.clip();
			pen.beginPath();
			const [sx, sy] = [x.length / (x.range[1] - x.range[0]), y.length / (y.range[1] - y.range[0])];
			let down = false;
			for (let i = 0; i < xs.length; i++) {
				const px = x.offset + (xs[i] - x.range[0]) * sx;
				const py = y.offset + y.length - (ys[i] - y.range[0]) * sy;
				if (Number.isNaN(px + py)) down = false;
				else if (down) pen.lineTo(px, py);
				else {
					pen.moveTo(px, py);
					down = true;
				}
			}
			pen.globalAlpha = trace.opacity ?? 1;
			pen.strokeStyle = trace.line.color;
			pen.lineWidth = trace.line.width;
			pen.stroke();
			pen.restore();
		}
	}

	private path(trace: number, frame: number) {
		const key = `${trace}/${frame}`;
		let path = this.paths.get(key);
		if (!path) {
			const { x, y } = traceAt(this.film, trace, frame);
			path = [numbers(x) ?? [], numbers(y) ?? []];
			this.paths.set(key, path);
		}
		return path;
	}

	/** The textures of a field in two frames. Two are kept: playing on, one of them is new. */
	private values(layer: FilmField, frame: number, next: number): [WebGLTexture, WebGLTexture] {
		const gl = this.gl!;
		let slots = this.slots.get(layer.trace);
		if (!slots) {
			const slot = (): Slot => ({ texture: createTexture(gl, { width: layer.columns, height: layer.rows, internalFormat: gl.R32F, minMag: gl.NEAREST, wrap: gl.CLAMP_TO_EDGE, auto: false }), frame: -1 });
			slots = [slot(), slot()];
			this.slots.set(layer.trace, slots);
		}
		// a field that does not change is stored once, in the figure
		const [a, b] = this.film.figure.frames!.some((_, i) => i && this.changes(layer.trace, i)) ? [frame, next] : [0, 0];
		const load = (wanted: number, other: number) => {
			const slot = slots.find((item) => item.frame === wanted);
			if (slot) return slot.texture;
			const free = slots.find((item) => item.frame !== other)!;
			const source = numbers(traceAt(this.film, layer.trace, wanted).z)!;
			const z = source instanceof Float32Array ? source : Float32Array.from(source);
			for (let i = 0; i < z.length; i++) if (Number.isNaN(z[i])) z[i] = -1e31;
			setTextureFromArray(gl, free.texture, z, { width: layer.columns, height: layer.rows, internalFormat: gl.R32F, minMag: gl.NEAREST, wrap: gl.CLAMP_TO_EDGE, auto: false });
			free.frame = wanted;
			return free.texture;
		};
		return [load(a, b), load(b, a)];
	}

	private changes(trace: number, frame: number): boolean {
		const { data = [], traces } = this.film.figure.frames![frame];
		return !!data[traces ? traces.indexOf(trace) : trace]?.z;
	}

	/** The colour scale of a field as plotly.js has it, as a texture of 256 colours. */
	private scale(index: number, trace: any) {
		const gl = this.gl!;
		// plotly.js completes only the traces it shows, and a zoom hides what is out of sight
		const name = this.film.figure.data![index].coloraxis;
		const axis = name ? (this.host.plot as any)._fullLayout[name] ?? this.film.figure.layout![name] : null;
		const stops: [number, string][] = (axis ?? trace).colorscale;
		const reversed = !!(axis ?? trace).reversescale;
		const scale = axis ? [axis.cmin, axis.cmax] : [trace.zmin, trace.zmax];
		const key = JSON.stringify([stops, reversed]);
		let entry = this.colors.get(index);
		if (entry?.key !== key) {
			const strip = Object.assign(document.createElement('canvas'), { width: 256, height: 1 });
			const pen = strip.getContext('2d')!;
			const gradient = pen.createLinearGradient(0.5, 0, 255.5, 0);
			for (const [at, color] of stops) gradient.addColorStop(reversed ? 1 - at : at, color);
			pen.fillStyle = gradient;
			pen.fillRect(0, 0, 256, 1);
			const src = new Uint8Array(pen.getImageData(0, 0, 256, 1).data.buffer);
			if (entry) gl.deleteTexture(entry.texture);
			entry = { key, texture: createTexture(gl, { src, width: 256, height: 1, minMag: gl.LINEAR, wrap: gl.CLAMP_TO_EDGE, auto: false }) };
			this.colors.set(index, entry);
		}
		return { scale, texture: entry.texture };
	}
}
