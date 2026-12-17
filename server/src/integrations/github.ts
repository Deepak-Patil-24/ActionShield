import { env } from '../config/env.ts';
import { badRequest, serviceUnavailable } from '../utils/errors.ts';

const PROTECTED_BRANCHES = new Set(['main', 'master', 'production', 'prod']);

export function isGitHubOAuthConfigured(): boolean {
  return Boolean(env.githubClientId && env.githubClientSecret);
}

export function buildGitHubOAuthUrl(state: string, redirectUri: string): string {
  if (!isGitHubOAuthConfigured()) {
    throw serviceUnavailable(
      'GitHub OAuth is not configured on the server. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET or connect using a Personal Access Token.',
      'GITHUB_OAUTH_NOT_CONFIGURED'
    );
  }
  const url = new URL('https://github.com/login/oauth/authorize');
  url.searchParams.set('client_id', env.githubClientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('scope', 'repo read:user');
  url.searchParams.set('state', state);
  return url.toString();
}

export async function exchangeGitHubOAuthCode(code: string, redirectUri: string): Promise<string> {
  if (!isGitHubOAuthConfigured()) {
    throw serviceUnavailable('GitHub OAuth is not configured on the server.', 'GITHUB_OAUTH_NOT_CONFIGURED');
  }
  const resp = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      client_id: env.githubClientId,
      client_secret: env.githubClientSecret,
      code,
      redirect_uri: redirectUri,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!resp.ok) {
    throw serviceUnavailable(`GitHub OAuth token exchange failed (HTTP ${resp.status})`, 'GITHUB_OAUTH_ERROR');
  }
  const data = (await resp.json()) as { access_token?: string; error?: string; error_description?: string };
  if (!data.access_token) {
    throw serviceUnavailable(
      `GitHub OAuth failed: ${data.error_description || data.error || 'No access token returned'}`,
      'GITHUB_OAUTH_ERROR'
    );
  }
  return data.access_token;
}

export interface GitHubCreatePrInput {
  token: string;
  owner: string;
  repo: string;
  baseBranch: string;
  headBranch: string;
  title: string;
  body: string;
  filePath?: string;
  fileContent?: string;
  commitMessage?: string;
}

async function githubRequest<T>(
  token: string,
  path: string,
  options: { method?: string; body?: unknown } = {}
): Promise<T> {
  const resp = await fetch(`https://api.github.com${path}`, {
    method: options.method || 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'ReliantAI-App/1.0',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    signal: AbortSignal.timeout(15000),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw serviceUnavailable(
      `GitHub API error (${resp.status}): ${errText.slice(0, 400)}`,
      'GITHUB_API_ERROR'
    );
  }

  return (await resp.json()) as T;
}

export async function fetchGitHubViewer(token: string) {
  const user = await githubRequest<{ login: string; name: string | null; html_url: string }>(token, '/user');
  return user;
}

export async function listGitHubRepositories(token: string) {
  const repos = await githubRequest<
    Array<{
      id: number;
      full_name: string;
      name: string;
      owner: { login: string };
      default_branch: string;
      private: boolean;
      html_url: string;
    }>
  >(token, '/user/repos?per_page=50&sort=updated');
  return repos.map((r) => ({
    id: r.id,
    fullName: r.full_name,
    owner: r.owner.login,
    repo: r.name,
    defaultBranch: r.default_branch,
    private: r.private,
    htmlUrl: r.html_url,
  }));
}

export async function getGitHubPullRequestStatus(
  token: string,
  owner: string,
  repo: string,
  pullNumber: number
) {
  const pr = await githubRequest<{
    number: number;
    state: string;
    merged: boolean;
    mergeable_state?: string;
    html_url: string;
    updated_at: string;
  }>(token, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${pullNumber}`);
  return {
    pullRequestNumber: pr.number,
    state: pr.merged ? 'merged' : pr.state,
    merged: pr.merged,
    pullRequestUrl: pr.html_url,
    updatedAt: pr.updated_at,
  };
}

export async function testGitHubConnection(token: string, owner: string, repo: string) {
  const repoInfo = await githubRequest<{ full_name: string; default_branch: string; private: boolean }>(
    token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
  );
  return {
    connected: true,
    fullName: repoInfo.full_name,
    defaultBranch: repoInfo.default_branch,
    private: repoInfo.private,
  };
}

export async function createIsolatedFixPullRequest(input: GitHubCreatePrInput) {
  if (PROTECTED_BRANCHES.has(input.headBranch.toLowerCase())) {
    throw badRequest(
      `Refusing to create or push directly to protected branch '${input.headBranch}'. An isolated feature branch is required.`,
      'PROTECTED_BRANCH_BLOCKED'
    );
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9/_-]{0,120}$/.test(input.headBranch) || input.headBranch.includes('..')) {
    throw badRequest('Invalid isolated branch name format', 'INVALID_BRANCH_NAME');
  }
  if (input.filePath && (input.filePath.includes('..') || input.filePath.startsWith('/'))) {
    throw badRequest('Invalid remediation file path', 'INVALID_FILE_PATH');
  }

  // 1. Resolve base branch SHA
  const refData = await githubRequest<{ object: { sha: string } }>(
    input.token,
    `/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.repo)}/git/ref/heads/${encodeURIComponent(input.baseBranch)}`
  );

  // 2. Create isolated branch
  await githubRequest(
    input.token,
    `/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.repo)}/git/refs`,
    {
      method: 'POST',
      body: {
        ref: `refs/heads/${input.headBranch}`,
        sha: refData.object.sha,
      },
    }
  );

  // 3. Commit remediation note / patch file on the isolated branch
  const targetPath = input.filePath || `reliant-remediations/${input.headBranch.replace(/[^a-zA-Z0-9_-]/g, '_')}.md`;
  const contentBase64 = Buffer.from(
    input.fileContent || `# Incident Remediation Proposal\n\n${input.body}\n`,
    'utf8'
  ).toString('base64');

  await githubRequest(
    input.token,
    `/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.repo)}/contents/${targetPath}`,
    {
      method: 'PUT',
      body: {
        message: input.commitMessage || `chore(reliant): ${input.title}`,
        content: contentBase64,
        branch: input.headBranch,
      },
    }
  );

  // 4. Open Pull Request for human review
  const pr = await githubRequest<{ number: number; html_url: string; state: string }>(
    input.token,
    `/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.repo)}/pulls`,
    {
      method: 'POST',
      body: {
        title: input.title,
        head: input.headBranch,
        base: input.baseBranch,
        body: input.body,
      },
    }
  );

  return {
    pullRequestNumber: pr.number,
    pullRequestUrl: pr.html_url,
    branch: input.headBranch,
    baseBranch: input.baseBranch,
    state: pr.state,
  };
}
