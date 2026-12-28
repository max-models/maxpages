// Starlight route middleware of every site (added by the theme plugin):
// - the home page is titled with the site name alone, not "<site> | <site>";
// - the home page has the sidebar of the other pages (Starlight's `splash` template has none);
// - the long groups of the sidebar start closed, except the one of the page;
// - a page whose "On this page" would list only "Overview" gets none, so its text and code take
//   the width the column would hold;
// - on the API pages it lists the classes and functions, not every method;
// - in the dev build, the hero and prev/next links of the frontmatter move from /<repo>/ into
//   /<repo>/dev/, see rebase.ts.
import { defineRouteMiddleware } from '@astrojs/starlight/route-data';
import theme from 'virtual:maxpages/config';
import { rebase, rebaseFrontmatter } from './rebase.ts';
import { closeLongGroups, isApiPage, pageTitle, tocWorthShowing, withoutMembers } from './route-tweaks.ts';

export const onRequest = defineRouteMiddleware((context) => {
	const route = context.locals.starlightRoute;

	const title = route.head.find((entry) => entry.tag === 'title');
	if (title) title.content = pageTitle(route.entry.data.title, route.siteTitle, String(title.content ?? ''));

	if (route.id === '' && route.sidebar.length > 0) route.hasSidebar = true;
	route.sidebar = closeLongGroups(route.sidebar);

	if (route.toc && isApiPage(route.id)) route.toc.items = withoutMembers(route.toc.items);
	if (route.toc && !tocWorthShowing(route.toc.items)) route.toc = undefined;
	// the 404 should not be a search result
	if (route.id === '404') route.head.push({ tag: 'meta', attrs: { name: 'robots', content: 'noindex' } });

	const versions = theme.versions;
	if (versions?.current !== 'dev') return;
	rebaseFrontmatter(route.entry.data as Record<string, any>, versions.stable, versions.dev);
	for (const link of [route.pagination.prev, route.pagination.next]) {
		if (link) link.href = rebase(link.href, versions.stable, versions.dev);
	}
});
