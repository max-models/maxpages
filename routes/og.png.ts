// `<base>/og.png`: the share image of the site (lib/share-image.ts), rendered with the bundled
// Source Serif 4, so the preview uses the theme's type and not whatever serif the build machine
// happens to have. The theme plugin adds the page and its og:image meta tags.
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import type { APIRoute } from 'astro';
import { decompress } from 'wawoff2';
import theme from 'virtual:starlight-theme/config';
import { shareImageSvg } from '../lib/share-image.ts';

const require = createRequire(import.meta.url);

// The static weights are woff2 in @fontsource; resvg wants TTF files on disk, so they are
// decompressed once per build into a temporary directory.
let fonts: Promise<string[] | undefined> | undefined;
function fontFiles(): Promise<string[] | undefined> {
	fonts ??= (async () => {
		try {
			const dir = await mkdtemp(join(tmpdir(), 'starlight-theme-'));
			const files: string[] = [];
			for (const weight of ['400', '700']) {
				const woff2 = require.resolve(`@fontsource/source-serif-4/files/source-serif-4-latin-${weight}-normal.woff2`);
				const ttf = await decompress(await readFile(woff2));
				const file = join(dir, `SourceSerif4-${weight}.ttf`);
				await writeFile(file, ttf);
				files.push(file);
			}
			return files;
		} catch {
			// a site whose package manager did not hoist the font: render with the system's serif
			return undefined;
		}
	})();
	return fonts;
}

export const GET: APIRoute = async () => {
	const url = `${theme.family.href.replace(/^https:\/\//, '')}${theme.repository.split('/')[1] ?? ''}`;
	const svg = shareImageSvg(theme.site.title, theme.site.description, url);
	const files = await fontFiles();
	const image = new Resvg(svg, {
		font: files ? { fontFiles: files, loadSystemFonts: false, defaultFontFamily: 'Source Serif 4' } : { loadSystemFonts: true },
	});
	const png = image.render().asPng();
	return new Response(new Uint8Array(png), { headers: { 'content-type': 'image/png' } });
};
