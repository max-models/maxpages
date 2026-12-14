// The share image of a site for link previews (og:image): the streamlines of the home page with the
// site title and description, 1200 x 630 in the dark palette. routes/og.png.ts renders it to PNG
// with the fonts of the theme, so the preview looks like the site.
import { heroPattern } from './hero-pattern.ts';

const WIDTH = 1200;
const HEIGHT = 630;
const MARGIN = 80;
const MAX_WIDTH = WIDTH - 2 * MARGIN;

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Lines of at most `width` characters, at most `count` of them (the last one cut with an ellipsis). */
export function wrap(text: string, width: number, count: number): string[] {
	const lines: string[] = [];
	for (const word of text.split(/\s+/).filter(Boolean)) {
		const last = lines.at(-1);
		if (last !== undefined && last.length + word.length + 1 <= width) lines[lines.length - 1] = `${last} ${word}`;
		else lines.push(word);
	}
	if (lines.length > count) {
		lines.length = count;
		lines[count - 1] = `${lines[count - 1].replace(/[\s,.;:]*$/, '')}…`;
	}
	return lines;
}

/**
 * The title in at most two lines, at a size that fits: a long repository name is not cut off, and
 * the preview keeps the same shape for every project.
 */
export function titleLines(title: string, sizes = [96, 80, 68, 58]): { size: number; lines: string[] } {
	for (const [index, size] of sizes.entries()) {
		// Source Serif 4 averages ~0.58 em per character; a conservative estimate, so the text
		// never reaches the edge of the image
		const width = Math.max(1, Math.floor(MAX_WIDTH / (0.58 * size)));
		const lines = wrap(title, width, 2);
		if (lines.length <= 2 && lines.every((line) => line.length <= width)) return { size, lines };
		if (index === sizes.length - 1) return { size, lines };
	}
	return { size: sizes.at(-1)!, lines: wrap(title, 30, 2) };
}

/** The share image as SVG: `url` is shown at the bottom, e.g. "max-models.github.io/simgeometry". */
export function shareImageSvg(title: string, description: string, url: string): string {
	const pattern = heroPattern(title, WIDTH, HEIGHT);
	// one family for the poster, as on a paper's cover; the site itself uses Source Serif for the
	// headings and Source Sans for the text
	const font = "font-family=\"'Source Serif 4', 'Iowan Old Style', Charter, Georgia, 'DejaVu Serif', serif\"";
	const serif = font;
	const heading = titleLines(title);
	const lineHeight = heading.size * 1.05;
	const firstBaseline = heading.lines.length > 1 ? HEIGHT / 2 - lineHeight / 2 - 10 : HEIGHT / 2 - 10;
	const titleBottom = firstBaseline + (heading.lines.length - 1) * lineHeight;
	const descriptionTop = titleBottom + Math.max(54, heading.size * 0.62);
	const descriptionLines = wrap(description, 44, 3);
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
<defs>
<linearGradient id="fade" x1="0" x2="1"><stop offset="0.1" stop-color="#fff" stop-opacity="0.15"/><stop offset="0.6" stop-color="#fff"/></linearGradient>
<mask id="mask"><rect width="${WIDTH}" height="${HEIGHT}" fill="url(#fade)"/></mask>
</defs>
<rect width="${WIDTH}" height="${HEIGHT}" fill="#07131d"/>
<g mask="url(#mask)" fill="none" stroke="#7cc4b9" stroke-width="1.5">
${pattern.lines.map((line) => `<path d="${line.d}" stroke-opacity="${line.opacity}"/>`).join('\n')}
<circle cx="${pattern.circle.cx}" cy="${pattern.circle.cy}" r="${pattern.circle.r}" fill="#07131d" stroke-width="2"/>
</g>
<g transform="translate(${MARGIN} 92)"><path d="M8.75 30.6c4.8-12.25 9.6-12.25 14.4 0s9.6 12.25 14.4 0 6.4-8.2 9.6-6.1" fill="none" stroke="#7cc4b9" stroke-width="4.5" stroke-linecap="round"/></g>
${heading.lines
	.map((line, index) => {
		// a single word longer than the image: squeeze it rather than run off the edge
		const fit = line.length * 0.58 * heading.size > MAX_WIDTH ? ` textLength="${MAX_WIDTH}" lengthAdjust="spacingAndGlyphs"` : '';
		return `<text x="${MARGIN}" y="${firstBaseline + index * lineHeight}" ${serif} font-size="${heading.size}" font-weight="700" fill="#eeeadd"${fit}>${escape(line)}</text>`;
	})
	.join('\n')}
${descriptionLines.map((line, index) => `<text x="${MARGIN}" y="${descriptionTop + index * 44}" ${font} font-size="34" fill="#a9b7bb">${escape(line)}</text>`).join('\n')}
<text x="${MARGIN}" y="${HEIGHT - 60}" ${font} font-size="26" fill="#7cc4b9">${escape(url)}</text>
</svg>`;
}
