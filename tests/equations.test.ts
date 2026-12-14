import { describe, expect, it } from 'vitest';
import { rehypeEquations } from '../lib/equations.ts';

const math = (value: string, kind: 'display' | 'inline') => ({
	type: 'element',
	tagName: 'span',
	properties: { className: ['math', `math-${kind}`] },
	children: [{ type: 'text', value }],
});
const tree = () => ({
	type: 'root',
	children: [math('a = b \\label{eq:a}', 'display'), math('\\eqref{eq:a}', 'inline'), math('c = d', 'display'), math('\\ref{eq:a}', 'inline')],
});
const value = (node: any) => node.children.map((child: any) => child.value ?? '').join('');

describe('equation numbers', () => {
	it('numbers the labelled display equations and resolves references', () => {
		const ast = tree();
		rehypeEquations()(ast);
		expect(value(ast.children[0])).toBe('a = b \\tag{1}');
		expect(value(ast.children[1])).toBe('\\text{(1)}');
		expect(value(ast.children[2])).toBe('c = d');
		expect(value(ast.children[3])).toBe('\\text{(1)}');
	});

	it('numbers every display equation when asked', () => {
		const ast = tree();
		rehypeEquations({ number: true })(ast);
		expect(value(ast.children[2])).toBe('c = d\\tag{2}');
	});

	it('marks an unknown reference', () => {
		const ast = { type: 'root', children: [math('\\eqref{nope}', 'inline')] };
		rehypeEquations()(ast);
		expect(value(ast.children[0])).toBe('\\text{(??)}');
	});
});
