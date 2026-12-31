// @ts-check
// The theme's own example site, built in CI and served at https://max-models.github.io/maxpages/
// (deployed from devel).
// A project's docs/astro.config.mjs looks the same, minus the editLink override.
import { defineDocs } from '@max-models/maxpages';

export default defineDocs({
	repo: 'maxpages',
	title: 'maxpages',
	description: 'The shared docs setup of the max-models projects, shown on a small example package.',
	pythonPackage: 'example_pkg',
	// the descriptions show in the <StartHere /> list of the home page
	nav: [
		{ label: 'Getting started', link: '/getting-started/installation/', description: 'Use the theme in a project.' },
		{ label: 'Tutorials', link: '/tutorials/', description: 'A converted notebook.' },
		{ label: 'Gallery', link: '/examples/', description: 'Figures from example scripts.' },
		{ label: 'Development', link: '/development/docs/', description: 'Build the docs and write examples.' },
		{ label: 'API', link: '/api/example_pkg/', section: '/api/', description: 'Generated from the docstrings.' },
	],
	sidebar: [
		{
			label: 'Getting started',
			items: [{ label: 'Installation', slug: 'getting-started/installation' }],
		},
		{
			label: 'Tutorials',
			items: [{ autogenerate: { directory: 'tutorials' } }],
		},
		{
			label: 'Gallery',
			items: [{ autogenerate: { directory: 'examples' } }],
		},
		{
			label: 'Development',
			items: [
				{ label: 'Building the docs', slug: 'development/docs' },
				{ label: 'Writing gallery examples', slug: 'development/gallery' },
				{ label: 'Method cards', slug: 'development/method-cards' },
				{ label: 'Live demos', slug: 'development/live-demos' },
				{ label: 'Apps', slug: 'development/app' },
				{ label: 'Style guide', slug: 'development/styleguide' },
				{ label: 'Troubleshooting', slug: 'development/troubleshooting' },
			],
		},
	],
	// run the tutorials in Colab or Binder from their pages
	launch: ['colab', 'binder'],
	// the visual tests build without the indexes of the other sites, which change when one is deployed
	searchProjects: process.env.DOCS_SEARCH_PROJECTS !== 'false',
	// the method cards of example_pkg: a Numerics section on their API pages and /numerics/
	methodcard: {
		pages: true,
		labels: { 'example_pkg.schemes': 'Time steps' },
		usedBy: { 'example_pkg.schemes.Leapfrog': [{ label: 'Method cards', link: '/development/method-cards/' }] },
	},
	// \vect{E} in every page's math
	math: { macros: { '\\vect': '\\boldsymbol{#1}' }, equations: true },
	astro: {
		redirects: { '/guides/': '/tutorials/' },
	},
	starlight: {
		editLink: { baseUrl: 'https://github.com/max-models/maxpages/edit/devel/example/docs/' },
	},
});
