import type { Locator, Page } from '@playwright/test';
import { AccountSettingsPage } from './account-settings-page.ts';
import { BranchProtectionPage } from './branch-protection-page.ts';
import { ExplorePage } from './explore-page.ts';
import { IssueListPage } from './issue-list-page.ts';
import { IssuePage } from './issue-page.ts';
import { NavigationBar } from './navigation-bar.ts';
import { NewIssuePage } from './new-issue-page.ts';
import { NewOrganizationPage } from './new-organization-page.ts';
import { NewPullRequestPage } from './new-pull-request-page.ts';
import { NewRepositoryPage } from './new-repository-page.ts';
import { NewTeamPage } from './new-team-page.ts';
import { PullRequestFilesPage } from './pull-request-files-page.ts';
import { PullRequestPage } from './pull-request-page.ts';
import { RepositoryPage } from './repository-page.ts';
import { RepositorySettingsPage } from './repository-settings-page.ts';
import { SignInPage } from './sign-in-page.ts';
import { SignUpPage } from './sign-up-page.ts';
import { TeamPage } from './team-page.ts';
import { WebhookPage } from './webhook-page.ts';

/** All pages in one browser window. A test with several people opens one App for each. */
export class App {
  readonly page: Page;
  /** Gitea's pop-up messages have no role, so tests look for them in the text of the document. */
  readonly document: Locator;
  readonly navigationBar: NavigationBar;
  readonly signIn: SignInPage;
  readonly signUp: SignUpPage;
  readonly accountSettings: AccountSettingsPage;
  readonly explore: ExplorePage;
  readonly newRepository: NewRepositoryPage;
  readonly repository: RepositoryPage;
  readonly repositorySettings: RepositorySettingsPage;
  readonly branchProtection: BranchProtectionPage;
  readonly issueList: IssueListPage;
  readonly newIssue: NewIssuePage;
  readonly issue: IssuePage;
  readonly newPullRequest: NewPullRequestPage;
  readonly pullRequest: PullRequestPage;
  readonly pullRequestFiles: PullRequestFilesPage;
  readonly newOrganization: NewOrganizationPage;
  readonly newTeam: NewTeamPage;
  readonly team: TeamPage;
  readonly webhook: WebhookPage;

  constructor(page: Page) {
    this.page = page;
    this.document = page.getByRole('document');
    this.navigationBar = new NavigationBar(page);
    this.signIn = new SignInPage(page);
    this.signUp = new SignUpPage(page);
    this.accountSettings = new AccountSettingsPage(page);
    this.explore = new ExplorePage(page);
    this.newRepository = new NewRepositoryPage(page);
    this.repository = new RepositoryPage(page);
    this.repositorySettings = new RepositorySettingsPage(page);
    this.branchProtection = new BranchProtectionPage(page);
    this.issueList = new IssueListPage(page);
    this.newIssue = new NewIssuePage(page);
    this.issue = new IssuePage(page);
    this.newPullRequest = new NewPullRequestPage(page);
    this.pullRequest = new PullRequestPage(page);
    this.pullRequestFiles = new PullRequestFilesPage(page);
    this.newOrganization = new NewOrganizationPage(page);
    this.newTeam = new NewTeamPage(page);
    this.team = new TeamPage(page);
    this.webhook = new WebhookPage(page);
  }
}
