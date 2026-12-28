// The catalogue of the examples: what the converters (tools/catalog.py) found in the sources, as the
// sidebar, the showcase page and the home page show it.
//
// `starlight-notebooks convert` and `starlight-gallery convert` write one JSON file per section to
// docs/.cache/catalog/. The subdirectories of the sources are categories: they become groups of the
// section in the sidebar, so a site keeps its `{ autogenerate: { directory: 'examples' } }`. The pages
// under `showcase/` are left out there and get a group of their own at the top of the sidebar, the page
// `/showcase/`, a link in the header and a wall of films on the home page.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { StarlightUserConfig } from '@astrojs/starlight/types';

type Sidebar = NonNullable<StarlightUserConfig['sidebar']>;
type SidebarItem = Sidebar[number];

export type Thumbnail =
	| { kind: 'plotly'; src: string }
	| { kind: 'png'; src: string; dark?: string }
	/** A small looping film (tools/film.py): `poster` is a still, `ground` the colour of its
	 *  edges, `whole` a plot with its axes, which is not cropped. */
	| { kind: 'film'; src: string; poster: string; aspect: number; ground: string; whole?: boolean };

/** A page of the catalogue, as a card (components/GalleryGrid.astro). */
export interface Card {
	title: string;
	summary: string;
	/** Site-root path of the page. */
	href: string;
	/** The heading of its category; empty for none. */
	group: string;
	/** The category itself: the directory of the source, e.g. "meshes" or "showcase/fluids". */
	key: string;
	thumbnail: Thumbnail | null;
	/** Text in place of a missing thumbnail. */
	placeholder?: string;
}

/** A category. */
export interface Group {
	key: string;
	label: string;
	description?: string;
	/** Its cards come first on the wall of the home page. */
	lead?: boolean;
}

export interface Catalog {
	section: string;
	/** The lede of the showcase page. */
	showcase?: string;
	groups: Group[];
	items: Card[];
}

/** The showcase of a site: the cards and categories of every section's `showcase/`. */
export interface Showcase {
	description: string;
	groups: Group[];
	items: Card[];
}

/** A category of the tutorials with its number of pages, for the home page. */
export interface Topic {
	label: string;
	description: string;
	/** Site-root path of its heading on the index page of the section. */
	href: string;
	count: number;
}

/** What the home page shows: a wall of figures and the topics. */
export interface Home {
	title: string;
	/** Site-root path of the page with all of them. */
	href: string;
	/** Of the wall, the number of cards that page has. */
	total: number;
	items: Card[];
	topics: Topic[];
}

const SHOWCASE = 'showcase';
const isShowcase = (key: string) => key.split('/')[0] === SHOWCASE;

/** The cards of the wall of a home page: a large one and five small ones. */
export const WALL_SIZE = 6;

/** The id of a category's heading in a grid of cards. */
export function groupId(label: string): string {
	return label
		.normalize('NFKD')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, '-')
		.replace(/^-|-$/g, '');
}

/** The catalogues of a site, from its `docs/` folder; empty before the converters have run. */
export function readCatalogs(docs = '.'): Catalog[] {
	const directory = join(resolve(docs), '.cache', 'catalog');
	if (!existsSync(directory)) return [];
	return readdirSync(directory)
		.filter((name) => name.endsWith('.json'))
		.sort()
		.map((name) => JSON.parse(readFileSync(join(directory, name), 'utf8')) as Catalog);
}

/** The showcase of all sections together; undefined without one. */
export function showcaseOf(catalogs: Catalog[]): Showcase | undefined {
	const items = catalogs.flatMap((catalog) => catalog.items.filter((item) => isShowcase(item.key)));
	if (items.length === 0) return undefined;
	const groups = catalogs.flatMap((catalog) => catalog.groups.filter((group) => isShowcase(group.key)));
	return {
		description: catalogs.map((catalog) => catalog.showcase).find(Boolean) ?? '',
		groups: groups.filter((group, index) => groups.findIndex((other) => other.key === group.key) === index),
		items,
	};
}

const slugOf = (card: Card) => card.href.replace(/^\/|\/$/g, '');
const labelled = (catalog: Catalog) => catalog.groups.filter((group) => group.label && !isShowcase(group.key));

/** Hand-written pages of a section, which no converter knows, as sidebar entries. */
function otherPages(docs: string, catalog: Catalog): SidebarItem[] {
	const directory = join(resolve(docs), 'src', 'content', 'docs', catalog.section);
	if (!existsSync(directory)) return [];
	const known = new Set(catalog.items.map(slugOf));
	return readdirSync(directory, { withFileTypes: true })
		.sort((a, b) => a.name.localeCompare(b.name))
		.flatMap((entry): SidebarItem[] => {
			if (entry.isDirectory()) {
				return [{ autogenerate: { directory: `${catalog.section}/${entry.name}` } } as SidebarItem];
			}
			const name = entry.name.match(/^([^_].*)\.mdx?$/)?.[1];
			const slug = `${catalog.section}/${name}`;
			return !name || name === 'index' || known.has(slug) ? [] : [slug];
		});
}

function hasIndex(docs: string, section: string): boolean {
	const directory = join(resolve(docs), 'src', 'content', 'docs');
	return [`${section}.md`, `${section}.mdx`, `${section}/index.md`, `${section}/index.mdx`].some((name) => existsSync(join(directory, name)));
}

/** The entries of one section: its index, the pages without a category, then a group per category. */
function sectionItems(docs: string, catalog: Catalog): SidebarItem[] {
	const pages = (key: string) => catalog.items.filter((item) => item.key === key).map(slugOf);
	return [
		...(hasIndex(docs, catalog.section) ? [{ label: 'Overview', slug: catalog.section }] : []),
		...pages(''),
		...labelled(catalog).map((group) => ({ label: group.label, collapsed: true, items: pages(group.key) })),
		...otherPages(docs, catalog),
	];
}

/**
 * The sidebar of a site with its categories: each `autogenerate` of a section that has some, or a
 * showcase, becomes the section's index and a closed group per category.
 */
export function withCategories(sidebar: Sidebar, catalogs: Catalog[], docs = '.'): Sidebar {
	const place = (items: Sidebar): Sidebar =>
		items.flatMap((item): SidebarItem[] => {
			if (typeof item !== 'object') return [item];
			if ('autogenerate' in item) {
				const directory = (item.autogenerate as { directory: string }).directory.replace(/^\/|\/$/g, '');
				const catalog = catalogs.find((candidate) => candidate.section === directory);
				const flat = !catalog || (labelled(catalog).length === 0 && !catalog.items.some((card) => isShowcase(card.key)));
				return flat ? [item] : sectionItems(docs, catalog);
			}
			return 'items' in item ? [{ ...item, items: place(item.items as Sidebar) } as SidebarItem] : [item];
		});
	return place(sidebar);
}

/** Whether a sidebar entry is the site's own link to its showcase. */
function linksShowcase(item: SidebarItem): boolean {
	if (typeof item === 'string') return item === SHOWCASE;
	if ('slug' in item) return item.slug === SHOWCASE;
	return 'link' in item && item.link === `/${SHOWCASE}/`;
}

/** The sidebar with the showcase as its first group, closed. */
export function withShowcase(sidebar: Sidebar, showcase: Showcase): Sidebar {
	const pages = (key: string) => showcase.items.filter((item) => item.key === key).map(slugOf);
	return [
		{
			label: 'Showcase',
			collapsed: true,
			items: [
				{ label: 'Overview', link: `/${SHOWCASE}/` },
				...showcase.groups.flatMap((group): SidebarItem[] =>
					group.label ? [{ label: group.label, items: pages(group.key) }] : pages(group.key)
				),
			],
		},
		...sidebar.filter((item) => !linksShowcase(item)),
	];
}

const RANK = { film: 0, png: 1, plotly: 2 };

/** One card of each category in turn, so the wall is not six of the first. */
function mixed(items: Card[]): Card[] {
	const queues = [...new Set(items.map((item) => item.key))].map((key) => items.filter((item) => item.key === key));
	const result: Card[] = [];
	while (result.length < items.length) {
		for (const queue of queues) {
			const next = queue.shift();
			if (next) result.push(next);
		}
	}
	return result;
}

/** The home page's wall, the leading categories and then the films first; of a site without a showcase, of its examples. */
export function homeOf(catalogs: Catalog[], showcase: Showcase | undefined, docs = '.'): Home | undefined {
	const topics = catalogs
		.filter((catalog) => hasIndex(docs, catalog.section))
		.flatMap((catalog) =>
			labelled(catalog).map((group) => ({
				label: group.label,
				description: group.description ?? '',
				href: `/${catalog.section}/#${groupId(group.label)}`,
				count: catalog.items.filter((item) => item.key === group.key).length,
			}))
		);
	const candidates = (showcase ? [showcase] : catalogs.filter((catalog) => hasIndex(docs, catalog.section)))
		.map((source) => ({ source, items: source.items.filter((item) => item.thumbnail) }))
		.find(({ items }) => items.length > 0);
	if (!candidates && topics.length === 0) return undefined;
	const leads = new Set(candidates?.source.groups.filter((group) => group.lead).map((group) => group.key));
	const later = (card: Card) => (leads.has(card.key) ? 0 : 1);
	const items = mixed(candidates?.items ?? []).sort(
		(a, b) => later(a) - later(b) || RANK[a.thumbnail!.kind] - RANK[b.thumbnail!.kind]
	);
	return {
		title: showcase ? 'Showcase' : 'Examples',
		href: showcase ? `/${SHOWCASE}/` : `/${(candidates?.source as Catalog | undefined)?.section ?? catalogs[0].section}/`,
		total: candidates?.source.items.length ?? 0,
		items: items.slice(0, items.length >= WALL_SIZE ? WALL_SIZE : 3),
		// a single category is the whole section, which the sidebar names already
		topics: topics.length > 1 ? topics : [],
	};
}
