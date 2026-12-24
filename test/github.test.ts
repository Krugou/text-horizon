import assert from 'node:assert/strict';
import { test } from 'node:test';
import { age, commitSubject, describeEvent, parseUsername, pushedRepos, tidy, type GitHubEvent } from '../src/github.ts';
import { fallbackLines } from '../src/lines.ts';

const event = (type: string, name: string, payload: GitHubEvent['payload'] = {}): GitHubEvent => ({
  type,
  created_at: '2026-01-01T00:00:00Z',
  repo: { name },
  payload,
});

test('usernames are cleaned up, and anything unsafe is refused', () => {
  assert.equal(parseUsername(' @octocat '), 'octocat');
  assert.equal(parseUsername('https://github.com/octocat/hello'), 'octocat');
  assert.equal(parseUsername(''), null);
  assert.equal(parseUsername('a b'), null);
  assert.equal(parseUsername('x?y=1'), null);
});

test('commit subjects skip bodies and merge noise', () => {
  assert.equal(commitSubject('Fix  the clock\n\nLong story'), 'Fix the clock');
  assert.equal(commitSubject('Merge pull request #2 from a/b\n\nAdd rain'), 'Add rain');
  assert.equal(commitSubject('Merge pull request #2 from a/b'), null);
  assert.equal(commitSubject("Merge branch 'main' into dev"), null);
  assert.equal(commitSubject(''), null);
});

test('automated dependency bumps are dropped, hand-written ones stay', () => {
  assert.equal(commitSubject('chore(deps-dev): bump semver from 6.3.1 to 6.3.2'), null);
  assert.equal(commitSubject('Bump the npm_and_yarn group across 1 directory with 4 updates'), null);
  assert.equal(commitSubject('Merge pull request #2 from a/b\n\nchore(deps): bump axios from 1.20.0 to 1.23.0 in /web'), null);
  assert.equal(commitSubject('Bump the contrast of the menu'), 'Bump the contrast of the menu');
});

test('only the latest push of each repository is used', () => {
  const events = [
    event('PushEvent', 'a/x', { head: '3' }),
    event('WatchEvent', 'c/z'),
    event('PushEvent', 'a/x', { head: '2' }),
    event('PushEvent', 'a/y', { head: '1' }),
  ];
  assert.deepEqual(pushedRepos(events), [
    { repo: 'a/x', head: '3' },
    { repo: 'a/y', head: '1' },
  ]);
});

test('events without readable content are dropped', () => {
  assert.equal(describeEvent(event('WatchEvent', 'c/z')), 'starred c/z');
  assert.equal(describeEvent(event('PullRequestEvent', 'c/z', { action: 'opened', pull_request: {} })), null);
  assert.equal(describeEvent(event('CreateEvent', 'c/z', { ref_type: 'branch' })), null);
});

test('activity is newest first without duplicates', () => {
  const at = (text: string, day: string) => ({ text, repo: 'a/x', at: `2026-01-${day}T00:00:00Z` });
  assert.deepEqual(
    tidy([at('old', '01'), at('new', '03'), at('old', '02')]).map((entry) => entry.at.slice(8, 10)),
    ['03', '02'],
  );
});

test('ages are coarse', () => {
  const now = Date.parse('2026-01-10T00:00:00Z');
  assert.equal(age('2026-01-09T23:30:00Z', now), 'just now');
  assert.equal(age('2026-01-09T20:00:00Z', now), '4h ago');
  assert.equal(age('2026-01-05T00:00:00Z', now), '5d ago');
  assert.equal(age('', now), '');
});

test('custom lines replace the curated ones', () => {
  assert.deepEqual(fallbackLines(' one | two||'), [{ text: 'one' }, { text: 'two' }]);
  assert.ok(fallbackLines('').length > 20);
});
