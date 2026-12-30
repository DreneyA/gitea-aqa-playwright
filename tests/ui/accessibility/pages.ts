import type { RepositoryRef } from '../../../src/api/types.ts';

/** Pages that anyone can open. */
export const publicPages = [
  { name: 'sign in', path: '/user/login' },
  { name: 'sign up', path: '/user/sign_up' },
] as const;

const repository = ({ owner, repo }: RepositoryRef): string => `/${owner}/${repo}`;

/** Pages that an owner passes on the way from the first sign-in to a merged pull request. */
export const ownerPages = [
  { name: 'dashboard', path: () => '/' },
  { name: 'explore', path: ({ repo }: RepositoryRef) => `/explore/repos?q=${repo}` },
  { name: 'new repository', path: () => '/repo/create' },
  { name: 'repository', path: repository },
  { name: 'repository settings', path: (ref: RepositoryRef) => `${repository(ref)}/settings` },
  { name: 'issue list', path: (ref: RepositoryRef) => `${repository(ref)}/issues` },
  { name: 'new issue', path: (ref: RepositoryRef) => `${repository(ref)}/issues/new` },
  { name: 'issue', path: (ref: RepositoryRef) => `${repository(ref)}/issues/1` },
  { name: 'pull request', path: (ref: RepositoryRef) => `${repository(ref)}/pulls/2` },
  { name: 'pull request files', path: (ref: RepositoryRef) => `${repository(ref)}/pulls/2/files` },
] as const;

export type PageName = (typeof publicPages | typeof ownerPages)[number]['name'];
