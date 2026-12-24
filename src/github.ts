import type { Line } from './lines.ts';

const API = 'https://api.github.com';
/** Unauthenticated clients get 60 requests an hour per IP. One refresh uses at most 1 + MAX_REPOS. */
const MAX_REPOS = 6;
const COMMITS_PER_REPO = 25;
const MAX_LINES = 90;

export const REFRESH_MS = 60 * 60_000;
const RETRY_MS = 10 * 60_000;

/** The parts of GitHub's responses that are used here. */
export interface GitHubEvent {
  type: string;
  created_at: string;
  repo: { name: string };
  payload: {
    head?: string;
    action?: string;
    ref_type?: string;
    issue?: { title?: string };
    pull_request?: { title?: string };
    release?: { name?: string | null; tag_name?: string };
  };
}

export interface GitHubCommit {
  commit: { message: string; author?: { date?: string } | null };
}

/** A line plus when it happened, so ages stay right when read from the cache. */
export interface Activity {
  text: string;
  repo: string;
  at: string;
}

export interface Feed {
  activity: Activity[];
  /** When to ask GitHub again (epoch ms). */
  nextFetch: number;
}

/** Accepts "name", "@name" or a profile URL. Returns null if it cannot be a username. */
export function parseUsername(input: string): string | null {
  const name = input
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '')
    .replace(/^@/, '')
    .replace(/\/.*$/, '');
  return /^[a-z\d][a-z\d_-]{0,38}$/i.test(name) ? name : null;
}

/** Dependabot-style updates, which would otherwise drown out what people wrote. */
const DEPENDENCY_BUMP = /^(\w+(\([\w-]+\))?!?: )?bump .+ (from .+ to|with \d+ updates?)/i;

/** First line of a commit message. Merge commits give the pull request title. Null if there is nothing worth reading. */
export function commitSubject(message: string): string | null {
  const [first = '', ...body] = message.split('\n').map((line) => line.replace(/\s+/g, ' ').trim());
  const subject = /^Merge pull request #\d+/.test(first) ? (body.find(Boolean) ?? '') : first;
  if (/^Merge (remote-tracking )?branch /.test(subject)) return null;
  if (DEPENDENCY_BUMP.test(subject)) return null;
  return subject || null;
}

/** Text for events that already say something without another request. */
export function describeEvent({ type, repo, payload }: GitHubEvent): string | null {
  switch (type) {
    case 'IssuesEvent':
      return payload.issue?.title ? `${payload.action} issue: ${payload.issue.title}` : null;
    case 'PullRequestEvent':
      return payload.pull_request?.title ? `${payload.action} pull request: ${payload.pull_request.title}` : null;
    case 'ReleaseEvent': {
      const name = payload.release?.name || payload.release?.tag_name;
      return name ? `released ${name}` : null;
    }
    case 'CreateEvent':
      return payload.ref_type === 'repository' ? `created ${repo.name}` : null;
    case 'ForkEvent':
      return `forked ${repo.name}`;
    case 'WatchEvent':
      return `starred ${repo.name}`;
    default:
      return null;
  }
}

/** The most recently pushed repositories, each with the SHA of its latest push. */
export function pushedRepos(events: GitHubEvent[]): { repo: string; head: string }[] {
  const heads = new Map<string, string>();
  for (const { type, repo, payload } of events) {
    if (type === 'PushEvent' && payload.head && !heads.has(repo.name)) heads.set(repo.name, payload.head);
  }
  return [...heads].slice(0, MAX_REPOS).map(([repo, head]) => ({ repo, head }));
}

/** Newest first, each text once. */
export function tidy(activity: Activity[]): Activity[] {
  const seen = new Set<string>();
  return activity
    .sort((a, b) => b.at.localeCompare(a.at))
    .filter(({ text }) => !seen.has(text) && seen.add(text))
    .slice(0, MAX_LINES);
}

export function age(at: string, now: number): string {
  const minutes = Math.max(0, (now - Date.parse(at)) / 60_000);
  if (!Number.isFinite(minutes)) return '';
  if (minutes < 60) return 'just now';
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h ago`;
  const days = Math.floor(minutes / 60 / 24);
  return days < 60 ? `${days}d ago` : `${Math.floor(days / 30)}mo ago`;
}

export function toLines(activity: Activity[], now = Date.now()): Line[] {
  return activity.map(({ text, repo, at }) => ({
    text,
    note: [repo.split('/').pop(), age(at, now)].filter(Boolean).join(', '),
  }));
}

class GitHubError extends Error {
  readonly retryAt: number;
  constructor(response: Response) {
    super(`GitHub answered ${response.status}`);
    const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
    const limited = response.headers.get('x-ratelimit-remaining') === '0' && reset > Date.now();
    this.retryAt = limited ? reset + 5_000 : Date.now() + RETRY_MS;
  }
}

async function get<T>(path: string): Promise<T> {
  const response = await fetch(API + path, {
    headers: { Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new GitHubError(response);
  return response.json() as Promise<T>;
}

async function download(user: string): Promise<Activity[]> {
  const events = await get<GitHubEvent[]>(`/users/${user}/events/public?per_page=100`);

  // Push events carry only SHAs, not commit messages, so those are read from each repository.
  const histories = await Promise.allSettled(
    pushedRepos(events).map(async ({ repo, head }) => {
      const commits = await get<GitHubCommit[]>(
        `/repos/${repo}/commits?sha=${head}&author=${user}&per_page=${COMMITS_PER_REPO}`,
      );
      return commits.flatMap(({ commit }): Activity[] => {
        const text = commitSubject(commit.message);
        return text ? [{ text, repo, at: commit.author?.date ?? '' }] : [];
      });
    }),
  );
  // A deleted repository is fine to skip, but if every one failed this is an outage or the rate limit.
  const failed = histories.filter((result) => result.status === 'rejected');
  if (failed.length && failed.length === histories.length) throw failed[0]!.reason;

  const other = events.flatMap((event): Activity[] => {
    const text = describeEvent(event);
    return text ? [{ text, repo: event.repo.name, at: event.created_at }] : [];
  });
  return tidy([...histories.flatMap((result) => (result.status === 'fulfilled' ? result.value : [])), ...other]);
}

const cacheKey = (user: string) => `text-horizon:${user.toLowerCase()}`;

export function readCache(user: string): Feed | null {
  try {
    const feed = JSON.parse(localStorage.getItem(cacheKey(user)) ?? 'null') as Feed | null;
    return Array.isArray(feed?.activity) && Number.isFinite(feed.nextFetch) ? feed : null;
  } catch {
    return null;
  }
}

/**
 * Recent activity for a user. Never rejects: when GitHub is unreachable or
 * rate-limited it returns whatever was cached, possibly nothing.
 */
export async function loadFeed(user: string): Promise<Feed> {
  const cached = readCache(user);
  if (cached && cached.nextFetch > Date.now()) return cached;

  let feed: Feed;
  try {
    feed = { activity: await download(user), nextFetch: Date.now() + REFRESH_MS };
  } catch (error) {
    console.info('Text Horizon: GitHub is unavailable, using saved or fallback lines.', error);
    feed = {
      activity: cached?.activity ?? [],
      nextFetch: error instanceof GitHubError ? error.retryAt : Date.now() + RETRY_MS,
    };
  }
  try {
    localStorage.setItem(cacheKey(user), JSON.stringify(feed));
  } catch {
    // Storage can be blocked; the feed still works without it.
  }
  return feed;
}
