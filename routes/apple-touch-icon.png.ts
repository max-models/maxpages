// `<base>/apple-touch-icon.png`: the wave of the logo on the paper, for a phone's home screen. The
// theme plugin adds it when the site has no icon of its own.
import type { APIRoute } from 'astro';

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
<rect width="180" height="180" fill="#f5f2e8"/>
<path d="M28 98c18-47 36-47 54 0s36 47 54 0 24-32 36-24" transform="translate(0 8) scale(0.9)" fill="none" stroke="#077773" stroke-width="12" stroke-linecap="round"/>
</svg>
`;

export const GET: APIRoute = async () => {
	const { default: sharp } = await import('sharp');
	const png = await sharp(Buffer.from(svg)).png().toBuffer();
	return new Response(new Uint8Array(png), { headers: { 'content-type': 'image/png' } });
};
