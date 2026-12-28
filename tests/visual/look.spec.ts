// The look of the example site: the home page, a docs page, the gallery, a notebook and the 404
// page, in both colour schemes, and the home and a docs page on a phone. The release line is
// removed (it comes from GitHub at build time, when GitHub answers), the hero's tracer dots are
// stopped at their start and the films show their stills.
import { expect, test, type Page } from '@playwright/test';

const pages = [
	{ name: 'home', path: '/maxpages/' },
	{ name: 'installation', path: '/maxpages/getting-started/installation/' },
	{ name: 'gallery', path: '/maxpages/examples/' },
	{ name: 'showcase', path: '/maxpages/showcase/' },
	{ name: 'notebook', path: '/maxpages/tutorials/first-steps/' },
	{ name: 'api', path: '/maxpages/api/example_pkg/' },
	{ name: 'numerics', path: '/maxpages/numerics/' },
	{ name: 'not-found', path: '/maxpages/no-such-page/' },
];

async function open(page: Page, path: string, scheme: 'light' | 'dark') {
	await page.addInitScript((value) => localStorage.setItem('starlight-theme', value), scheme);
	await page.goto(path);
	await page.evaluate(async () => {
		await document.fonts.ready;
		document.querySelector('.hero .release')?.remove();
		const svg = document.querySelector<SVGSVGElement>('.hero .picture svg');
		svg?.pauseAnimations();
		svg?.setCurrentTime(0);
		// the films stand still
		for (const film of document.querySelectorAll<HTMLImageElement>('img[data-film]')) film.src = film.dataset.still!;
	});
	// the figures are drawn when they come into view; the screenshot must not race them
	await page.waitForFunction(() =>
		[...document.querySelectorAll('.plotly-figure')]
			.filter((element) => {
				const rect = element.getBoundingClientRect();
				return rect.bottom > 0 && rect.top < innerHeight;
			})
			.every((element) => element.classList.contains('is-drawn'))
	);
	await page.evaluate(() =>
		Promise.all(
			[...document.images]
				.filter((image) => {
					const rect = image.getBoundingClientRect();
					return rect.bottom > 0 && rect.top < innerHeight;
				})
				.map((image) => image.decode?.().catch(() => undefined))
		)
	);
}

for (const scheme of ['light', 'dark'] as const) {
	for (const { name, path } of pages) {
		test(`${name}, ${scheme}`, async ({ page }) => {
			await page.setViewportSize({ width: 1280, height: 900 });
			await open(page, path, scheme);
			await expect(page).toHaveScreenshot(`${name}-${scheme}.png`);
		});
	}
}

for (const { name, path } of pages.slice(0, 2)) {
	test(`${name}, phone`, async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await open(page, path, 'light');
		await expect(page).toHaveScreenshot(`${name}-phone.png`);
	});
}

// Between the phone and the desktop: the header has the sections menu and no room for the nav.
test('installation, tablet', async ({ page }) => {
	await page.setViewportSize({ width: 900, height: 1100 });
	await open(page, '/maxpages/getting-started/installation/', 'light');
	await expect(page).toHaveScreenshot('installation-tablet.png');
});

// A page printed from the dark theme: black on white, no header, the code readable.
test('installation, print from dark', async ({ page }) => {
	await page.setViewportSize({ width: 1024, height: 1400 });
	await page.emulateMedia({ media: 'print' });
	await open(page, '/maxpages/getting-started/installation/', 'dark');
	expect(await page.evaluate(() => getComputedStyle(document.body).color)).toBe('rgb(17, 17, 17)');
	await expect(page).toHaveScreenshot('installation-print.png');
});
