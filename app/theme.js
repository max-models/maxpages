// The colour scheme of an app, without a framework: light, dark, or auto (the reader's system
// setting). It keeps the docs' storage (`starlight-theme` in localStorage, '' for auto), so a
// reader's choice carries over between a site's docs and its app. Use `initTheme()` in the head,
// before the page paints, and `cycleTheme()` for a button.

const KEY = 'starlight-theme';
const NEXT = { light: 'dark', dark: 'auto', auto: 'light' };
const NAMES = { light: 'Light', dark: 'Dark', auto: 'Same as the system' };

const stored = () => {
	const value = typeof localStorage === 'undefined' ? '' : localStorage.getItem(KEY);
	return value === 'light' || value === 'dark' ? value : 'auto';
};
const system = () => (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');

/** Apply a scheme ('light', 'dark' or 'auto') to the page and remember it. */
export function setTheme(theme) {
	document.documentElement.dataset.theme = theme === 'auto' ? system() : theme;
	if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, theme === 'auto' ? '' : theme);
	const chrome = document.querySelector('meta[name="theme-color"]');
	const bg = getComputedStyle(document.documentElement).getPropertyValue('--mm-bg').trim();
	if (chrome && bg) chrome.setAttribute('content', bg);
	document.dispatchEvent(new CustomEvent('mm-theme', { detail: theme }));
	return theme;
}

/** The scheme the reader chose: 'light', 'dark' or 'auto'. */
export const theme = stored;

/** The name of a scheme, as a label. */
export const themeName = (theme) => NAMES[theme];

/** Apply the stored scheme, and follow the system while it is 'auto'. */
export function initTheme() {
	setTheme(stored());
	matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
		if (stored() === 'auto') setTheme('auto');
	});
}

/** Move on to the next scheme (light, dark, auto) and return it. */
export const cycleTheme = () => setTheme(NEXT[stored()]);
