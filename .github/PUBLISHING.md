# Releasing pet

The package is `@hkgonebad/pet`. Every release is built from a reviewed commit on `main`.

## Choose the version

| Change | Example after 0.3.0 |
| --- | --- |
| Compatible bug fix | 0.3.1 |
| New feature | 0.4.0 |
| Breaking change before 1.0 | Next minor, with migration notes |
| First stable API | 1.0.0 |
| Beta for the next minor | 0.4.0-beta.0 |

After 1.0, breaking changes require a major bump. Compatibility includes documented imports, types, skins, commands, and app events.

## Set up CI publishing once

1. In GitHub, add an environment named `npm-publish`. Restrict it to `main`. Add a required reviewer if you want an approval after the checks. A solo maintainer who approves their own release should leave self-review enabled.
2. In the npm settings for `@hkgonebad/pet`, add a GitHub Actions trusted publisher. Set the owner to `hkgonebad`, repository to `pet`, workflow filename to `publish.yml`, and environment to `npm-publish`. Enable direct `npm publish` and save the trusted publisher entry. Check that npm lists the saved GitHub Actions connection. The separate Publishing access setting controls account 2FA. No npm token is required. Follow the [npm setup guide](https://docs.npmjs.com/trusted-publishers/).

Account 2FA stays enabled. With direct trusted publishing, npm authenticates the CI job using its short-lived workflow identity. If you want to enter npm 2FA for each release, [staged publishing](https://docs.npmjs.com/staged-publishing/) adds an npm approval step.

## Preview the release on main

After pushing the workflow, open **Actions → Publish pet → Run workflow** and choose `main`. Enter the version in `package.json` and set **mode** to **preview**. For the first patched release, enter `0.3.1`. The verify job should pass and attach the `npm-package` archive. The publish and confirmation jobs should be skipped. Preview checks the current source and creates a downloadable archive. It does not use npm Trusted Publishing.

You can run this preview before configuring Trusted Publishing. npm requires the first successful publish within two days of creating a new trusted publisher. Create the connection when the next version is ready to publish.

## Release

1. Update the changelog. Use `npm version patch --no-git-tag-version` to update the manifest and lockfile, substituting `minor` or an exact version when appropriate. Review and merge the release changes.
2. On `main`, run **Actions → Publish pet**. Enter the exact version. Choose **preview** for the test archive. After it passes, start a new run on the same commit with **mode** set to **publish**. A published version cannot be reused. The workflow checks this before building. The workflow tests the packed archive in a clean consumer and checks the checksum again in the publish job.
3. The workflow publishes stable versions to `latest` and prereleases to `next`. After it verifies the registry checksum, create the matching GitHub tag and release notes from that commit. If **publish** is green and **Confirm npm release** fails, choose **Re-run failed jobs**. This retries the registry check without re-uploading the package. If **publish** itself fails, check the version on npm before retrying. Published version numbers cannot be reused.
4. Consumers can upgrade by updating their npm pin and lockfile and rerunning their integration checks.
