// A film (lib/film.ts): the canvas shows the same field as plotly.js does at rest, and the play
// button plays to the end, where plotly.js has drawn the last frame.
import { expect, test } from '@playwright/test';
import sharp from 'sharp';

test('a film plays, and rests at the frame of plotly.js', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(String(error)));
	await page.setViewportSize({ width: 1280, height: 1000 });
	await page.goto('/maxpages/examples/wave-packets/');
	const plot = page.locator('.plotly-figure.is-drawn .plotly-plot');
	await page.locator('.plotly-figure').first().scrollIntoViewIfNeeded();
	await expect(plot).toBeVisible();
	const slider = page.getByRole('slider', { name: 'Frame' });
	const send = (type: string, value: number) =>
		slider.evaluate((element: HTMLInputElement, [type, value]) => {
			element.value = String(value);
			element.dispatchEvent(new Event(type as string));
		}, [type, value]);

	// dragged: the canvas; let go: plotly.js
	await send('input', 16);
	await expect(plot).toHaveClass(/is-moving/);
	await expect(page.locator('.gtitle')).toHaveText('Wave packets at t = 8.0 s');
	const box = (await page.locator('.plotly-figure .nsewdrag').boundingBox())!;
	const picture = async () => sharp(await page.screenshot({ clip: box })).removeAlpha().raw().toBuffer();
	const moving = await picture();
	await send('change', 16);
	await expect(plot).not.toHaveClass(/is-moving/);
	const still = await picture();
	const off = moving.reduce((sum, value, i) => sum + Math.abs(value - still[i]), 0) / still.length;
	expect(off).toBeLessThan(4); // of 255: the edges of the cells may differ by a pixel
	const mean = still.reduce((sum, value) => sum + value, 0) / still.length;
	const spread = still.reduce((sum, value) => sum + Math.abs(value - mean), 0) / still.length;
	expect(spread).toBeGreaterThan(8); // and the picture is not empty

	await send('input', 28);
	await page.getByRole('button', { name: 'Play' }).click();
	await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
	await expect(plot).not.toHaveClass(/is-moving/);
	await expect(page.locator('.gtitle')).toHaveText('Wave packets at t = 16.0 s');
	expect(errors).toEqual([]);
});
