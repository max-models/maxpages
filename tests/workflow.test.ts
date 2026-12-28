// The CI workflows: Node comes from the newest release, not the runner's tool cache.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const dir = join(__dirname, '..', '.github', 'workflows');

describe('setup-node', () => {
	for (const name of readdirSync(dir).filter((file) => file.endsWith('.yml'))) {
		it(`checks for the latest Node release in ${name}`, () => {
			const workflow = parse(readFileSync(join(dir, name), 'utf8'));
			for (const job of Object.values<any>(workflow.jobs)) {
				for (const step of job.steps ?? []) {
					if (String(step.uses ?? '').startsWith('actions/setup-node')) {
						expect(step.with['check-latest']).toBe(true);
					}
				}
			}
		});
	}
});

// A push to the dev branch also builds the stable site from the last release, which may lack
// the pages that the dev branch's smoke paths list: only the stable branch's own push checks them.
describe('smoke paths of the stable build', () => {
	const workflow = parse(readFileSync(join(dir, 'docs.yml'), 'utf8'));
	const steps: any[] = Object.values<any>(workflow.jobs).flatMap((job) => job.steps ?? []);

	it('are checked in the build only for the dev build or a push to the stable branch', () => {
		const smoke = steps.find((step) => step.name === 'Smoke test the built site');
		expect(smoke.env.SMOKE_PATHS).toContain("matrix.channel != 'stable'");
		expect(smoke.env.SMOKE_PATHS).toContain("format('refs/heads/{0}', inputs.stable-branch)");
	});

	const check = steps.find((step) => step.name === 'Check the assembled site');
	function run(env: Record<string, string>, files: string[]): number {
		const site = mkdtempSync(join(tmpdir(), 'site-'));
		for (const file of files) {
			mkdirSync(dirname(join(site, 'site', file)), { recursive: true });
			writeFileSync(join(site, 'site', file), '');
		}
		const result = spawnSync('bash', ['-e', '-c', check.run], { cwd: site, env: { ...process.env, ...env }, encoding: 'utf8' });
		return result.status ?? 1;
	}
	const env = { SMOKE_PATHS: 'numerics/index.html', STABLE: 'main', DEPLOY: 'true' };
	const release = ['index.html', 'dev/index.html', 'dev/numerics/index.html'];

	it('passes a push to devel whose new page is not released yet', () => {
		expect(run({ ...env, REF: 'refs/heads/devel' }, release)).toBe(0);
	});

	it('fails the release without the page, and the dev build without it', () => {
		expect(run({ ...env, REF: 'refs/heads/main' }, release)).toBe(1);
		expect(run({ ...env, REF: 'refs/heads/devel' }, ['index.html', 'dev/index.html'])).toBe(1);
	});

	it('checks a single build in full', () => {
		expect(run({ SMOKE_PATHS: 'numerics/index.html', STABLE: '', DEPLOY: 'false', REF: 'refs/pull/1/merge' }, ['index.html'])).toBe(1);
		expect(run({ SMOKE_PATHS: 'numerics/index.html', STABLE: '', DEPLOY: 'false', REF: 'refs/pull/1/merge' }, ['index.html', 'numerics/index.html'])).toBe(0);
	});
});

// A pull request into the dev branch runs only the notebooks it changes; the release and every
// push build everything.
describe('the light build of a pull request', () => {
	const workflow = parse(readFileSync(join(dir, 'docs.yml'), 'utf8'));
	const plan = workflow.jobs.plan.steps.find((step: any) => step.id === 'plan');
	function run(env: Record<string, string>): Record<string, string> {
		const output = join(mkdtempSync(join(tmpdir(), 'plan-')), 'output');
		const defaults = {
			DEPLOY: 'true', EVENT: 'pull_request', REF: 'refs/pull/1/merge', DEV: 'devel', STABLE: '',
			BASE_REF: 'devel', FULL: 'false', NIGHTLY: 'false', FULL_SMOKE_PATHS: 'slow/index.html\n',
			SMOKE_PATHS: 'a/index.html\na/1.png\na/a.ipynb\n', GITHUB_OUTPUT: output,
		};
		const result = spawnSync('bash', ['-e', '-c', plan.run], { env: { ...process.env, ...defaults, ...env }, encoding: 'utf8' });
		expect(result.status, result.stderr).toBe(0);
		return Object.fromEntries(readFileSync(output, 'utf8').trim().split('\n').map((line) => {
			const at = line.indexOf('=');
			return [line.slice(0, at), line.slice(at + 1).trim()];
		}));
	}
	const all = 'a/index.html a/1.png a/a.ipynb slow/index.html';

	it('is used for the dev branch and stacked pull requests, and checks only the pages', () => {
		for (const BASE_REF of ['devel', 'some-branch']) {
			expect(run({ BASE_REF })).toMatchObject({ light: 'true', deploy: 'false', 'smoke-paths': 'a/index.html' });
		}
	});

	it('is not used for the release branch, a push or full: true', () => {
		expect(run({ BASE_REF: 'main' })).toMatchObject({ light: 'false', 'smoke-paths': all });
		expect(run({ BASE_REF: 'release', STABLE: 'release' })).toMatchObject({ light: 'false' });
		expect(run({ FULL: 'true' })).toMatchObject({ light: 'false', 'smoke-paths': all });
		expect(run({ EVENT: 'push', BASE_REF: '', REF: 'refs/heads/devel' })).toMatchObject({ light: 'false', deploy: 'true', 'smoke-paths': all });
	});

	it('reuses the runs of a push to the dev branch only where a schedule runs all of them', () => {
		const push = { EVENT: 'push', BASE_REF: '', REF: 'refs/heads/devel', NIGHTLY: 'true' };
		expect(run(push)).toMatchObject({ reuse: 'true', light: 'false', deploy: 'true', 'smoke-paths': all });
		expect(run({ ...push, EVENT: 'workflow_dispatch' })).toMatchObject({ reuse: 'true' });
		expect(run({ ...push, EVENT: 'schedule' })).toMatchObject({ reuse: 'false', deploy: 'true' });
		expect(run({ ...push, NIGHTLY: 'false' })).toMatchObject({ reuse: 'false' });
		expect(run({ ...push, REF: 'refs/heads/main', STABLE: 'main' })).toMatchObject({ reuse: 'false', deploy: 'true' });
		expect(run({ NIGHTLY: 'true' })).toMatchObject({ reuse: 'false', light: 'true' });
	});
});

// A stalled mirror once held a job for 45 minutes.
describe('the install of system packages', () => {
	const script = parse(readFileSync(join(dir, 'docs.yml'), 'utf8')).env.APT_INSTALL;
	function run(sudo: string) {
		const bin = mkdtempSync(join(tmpdir(), 'bin-'));
		writeFileSync(join(bin, 'sudo'), `#!/bin/bash\necho "$@" >> ${bin}/calls\n${sudo}\n`, { mode: 0o755 });
		const result = spawnSync('bash', ['-e', '-c', script], {
			env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, PACKAGES: 'a b', BIN: bin }, encoding: 'utf8',
		});
		return { status: result.status, calls: readFileSync(join(bin, 'calls'), 'utf8') };
	}

	it('installs all packages, tries again after a stall and gives up after three', () => {
		const good = run('exit 0');
		expect(good.status).toBe(0);
		expect(good.calls).toMatch(/install -y a b\n$/);
		const stalled = run('case "$*" in *install*) [ -f $BIN/once ] || { touch $BIN/once; exit 124; };; esac');
		expect(stalled.status).toBe(0);
		expect(stalled.calls.match(/ install /g)).toHaveLength(2);
		const broken = run('exit 100');
		expect(broken.status).toBe(1);
		expect(broken.calls.match(/ update/g)).toHaveLength(3);
	});
});
