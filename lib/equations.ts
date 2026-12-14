// Display equations numbered as in a paper, with labels and references:
//
//     $$ \nabla \cdot \mathbf{E} = \rho / \varepsilon_0 \label{eq:gauss} $$
//     ... as in \eqref{eq:gauss} ...
//
// This is a rehype plugin, before rehype-katex: at that point every math formula is an element
// with the TeX as its text (remark-math and remark-rehype made it), so changing the text is all
// KaTeX needs. KaTeX has no \label or \ref, but it has \tag, which puts the number at the right of
// a display. A reference becomes its number in the text; it is not a link (KaTeX's output has no
// stable anchor for an equation).
import { visit } from 'unist-util-visit';

export interface EquationOptions {
	/** Number every display equation, not only the ones with a \label. Default false. */
	number?: boolean;
}

interface HastNode {
	type: string;
	value?: string;
	tagName?: string;
	properties?: { className?: unknown };
	children?: HastNode[];
}

const classes = (node: HastNode): string[] => {
	const value = node.properties?.className;
	if (Array.isArray(value)) return value.map(String);
	return typeof value === 'string' ? value.split(/\s+/) : [];
};

const textOf = (node: HastNode): string => (node.type === 'text' ? (node.value ?? '') : (node.children ?? []).map(textOf).join(''));

const replaceText = (node: HastNode, value: string): void => {
	node.children = [{ type: 'text', value }];
};

/** The TeX of the page with its display equations tagged and its \eqref/\ref resolved. */
export function rehypeEquations(options: EquationOptions = {}) {
	return (tree: unknown) => {
		const maths: HastNode[] = [];
		visit(tree as any, 'element', (node: HastNode) => {
			const kind = classes(node);
			if (kind.includes('math-display') || kind.includes('math-inline')) maths.push(node);
		});

		const labels = new Map<string, number>();
		let number = 0;
		for (const node of maths) {
			if (!classes(node).includes('math-display')) continue;
			const tex = textOf(node);
			const label = /\\label\{([^}]+)\}/.exec(tex)?.[1]?.trim();
			if (!label && !options.number) continue;
			number += 1;
			if (label) labels.set(label, number);
			replaceText(node, `${tex.replace(/\\label\{[^}]*\}/g, '')}\\tag{${number}}`);
		}

		for (const node of maths) {
			const tex = textOf(node);
			if (!/\\(?:eq)?ref\{/.test(tex)) continue;
			replaceText(
				node,
				tex.replace(/\\(?:eq)?ref\{([^}]+)\}/g, (_, key: string) => {
					const n = labels.get(key.trim());
					return n ? `\\text{(${n})}` : '\\text{(??)}';
				})
			);
		}
	};
}
