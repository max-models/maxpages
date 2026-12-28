// The categories, the showcase and the home page, from the catalogues of the converters.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { groupId, homeOf, readCatalogs, showcaseOf, withCategories, withShowcase, type Card, type Catalog } from '../lib/catalog.ts';

function card(slug: string, key = '', kind: 'film' | 'png' | 'plotly' | null = 'png'): Card {
	const thumbnail =
		kind === null ? null
		: kind === 'film' ? { kind, src: `/${slug}.webp`, poster: `/${slug}-still.webp`, aspect: 1, ground: '#000000' }
		: { kind, src: `/${slug}` };
	return { title: slug, summary: '', href: `/examples/${slug}/`, group: key, key, thumbnail };
}

const catalog: Catalog = {
	section: 'examples',
	showcase: 'Films.',
	groups: [
		{ key: '', label: '' },
		{ key: 'solvers', label: 'Solvers', description: 'Poisson.' },
		{ key: 'meshes', label: 'Meshes' },
		{ key: 'showcase', label: '' },
		{ key: 'showcase/fluids', label: 'Fluids' },
	],
	items: [card('intro'), card('lu', 'solvers'), card('grid', 'meshes'), card('fire', 'showcase', 'plotly'), card('jet', 'showcase/fluids', 'film')],
};

/** A docs/ folder with an index page and a hand-written one in examples/, and the catalogue. */
function docs(): string {
	const root = mkdtempSync(join(tmpdir(), 'catalog-'));
	mkdirSync(join(root, 'src/content/docs/examples'), { recursive: true });
	mkdirSync(join(root, '.cache/catalog'), { recursive: true });
	for (const name of ['index.mdx', 'intro.mdx', 'by-hand.md']) writeFileSync(join(root, 'src/content/docs/examples', name), '');
	writeFileSync(join(root, '.cache/catalog/examples.json'), JSON.stringify(catalog));
	return root;
}

describe('the catalogue', () => {
	it('is empty before the converters have run', () => {
		expect(readCatalogs(mkdtempSync(join(tmpdir(), 'catalog-')))).toEqual([]);
		expect(readCatalogs(docs())).toEqual([catalog]);
	});

	it('makes the categories closed groups of the section, and keeps the hand-written pages', () => {
		const root = docs();
		const sidebar = [{ label: 'Examples', items: [{ autogenerate: { directory: 'examples' } }] }, 'other'];
		expect(withCategories(sidebar, [catalog], root)).toEqual([
			{
				label: 'Examples',
				items: [
					{ label: 'Overview', slug: 'examples' },
					'examples/intro',
					{ label: 'Solvers', collapsed: true, items: ['examples/lu'] },
					{ label: 'Meshes', collapsed: true, items: ['examples/grid'] },
					'examples/by-hand',
				],
			},
			'other',
		]);
	});

	it('leaves a section without folders, and other sections, as they are', () => {
		const flat = { ...catalog, groups: [{ key: '', label: '' }], items: [card('intro')] };
		const sidebar = [{ label: 'Examples', items: [{ autogenerate: { directory: 'examples' } }, { autogenerate: { directory: 'guides' } }] }];
		expect(withCategories(sidebar, [flat], docs())).toEqual(sidebar);
		expect(withCategories(sidebar, [], docs())).toEqual(sidebar);
	});

	it('puts the showcase first, in place of a link of the site', () => {
		const showcase = showcaseOf([catalog])!;
		expect(showcase.items.map((item) => item.title)).toEqual(['fire', 'jet']);
		expect(showcase.description).toBe('Films.');
		expect(withShowcase([{ label: 'Start', items: [] }, { label: 'Showcase', slug: 'showcase' }], showcase)).toEqual([
			{
				label: 'Showcase',
				collapsed: true,
				items: [{ label: 'Overview', link: '/showcase/' }, 'examples/fire', { label: 'Fluids', items: ['examples/jet'] }],
			},
			{ label: 'Start', items: [] },
		]);
		expect(showcaseOf([{ ...catalog, items: [card('intro')] }])).toBeUndefined();
	});
});

describe('the home page', () => {
	it('shows the showcase, films first, and the topics', () => {
		const home = homeOf([catalog], showcaseOf([catalog]), docs())!;
		expect(home).toMatchObject({ title: 'Showcase', href: '/showcase/', total: 2 });
		expect(home.items.map((item) => item.title)).toEqual(['jet', 'fire']);
		expect(home.topics).toEqual([
			{ label: 'Solvers', description: 'Poisson.', href: '/examples/#solvers', count: 1 },
			{ label: 'Meshes', description: '', href: '/examples/#meshes', count: 1 },
		]);
	});

	it('shows the examples that have a figure without a showcase, and takes the categories in turn', () => {
		const items = [card('a', 'x'), card('b', 'x'), card('c', 'y'), card('d', 'y', null)];
		const home = homeOf([{ section: 'examples', groups: [{ key: 'x', label: 'X' }], items }], undefined, docs())!;
		expect(home).toMatchObject({ title: 'Examples', href: '/examples/', total: 4, topics: [] });
		expect(home.items.map((item) => item.title)).toEqual(['a', 'c', 'b']);
	});

	it('starts with all pages of a leading category', () => {
		const items = [card('a', 'x'), card('b', 'y'), card('c', 'y'), card('d', 'y')];
		const groups = [{ key: 'x', label: 'X' }, { key: 'y', label: 'Y', lead: true }];
		const home = homeOf([{ section: 'examples', groups, items }], undefined, docs())!;
		expect(home.items.map((item) => item.title)).toEqual(['b', 'c', 'd']);
	});

	it('shows nothing without pages', () => {
		expect(homeOf([], undefined, docs())).toBeUndefined();
	});
});

it('names the headings', () => {
	expect(groupId('Edge and face fields')).toBe('edge-and-face-fields');
	expect(groupId('E × B (drift)')).toBe('e-b-drift');
});
