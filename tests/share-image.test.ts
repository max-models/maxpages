import { describe, expect, it } from 'vitest';
import { shareImageSvg, titleLines, wrap } from '../lib/share-image.ts';

describe('share image', () => {
	it('keeps a short title on one line', () => {
		expect(titleLines('starlight-theme')).toEqual({ size: 96, lines: ['starlight-theme'] });
	});

	it('wraps a long repository name into two lines', () => {
		const { size, lines } = titleLines('magnetron-digital-twin');
		expect(lines.length).toBeLessThanOrEqual(2);
		expect(lines.join(' ')).toBe('magnetron-digital-twin');
		expect(size).toBeLessThanOrEqual(96);
	});

	it('cuts a description at three lines', () => {
		expect(wrap('one two three four five six seven', 10, 2)).toEqual(['one two', 'three four…']);
	});

	it('escapes the title', () => {
		const svg = shareImageSvg('a & b', 'c < d', 'example.org/x');
		expect(svg).toContain('a &amp; b');
		expect(svg).toContain('c &lt; d');
	});
});
