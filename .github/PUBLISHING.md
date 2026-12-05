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
2. In the npm settings for `@hkgonebad/pet`, add a GitHub Actions trusted publisher. Set the owner to `hkgonebad`, repository to `pet`, workflow filename to `publish.yml`, and environment to `npm-publish`. Enable direct `npm publish`. No npm token is required. Follow the [npm setup guide](https://docs.npmjs.com/trusted-publishers/).

Account 2FA stays enabled. With direct trusted publishing, npm authenticates the CI job using its short-lived workflow identity. If you want to enter npm 2FA for each release, [staged publishing](https://docs.npmjs.com/staged-publishing/) adds an npm approval step.

## Preview 0.3.0

After pushing the workflow, open **Actions → Publish pet → Run workflow** and choose `main`. Enter `0.3.0` and leave **Publish to npm after verification** unchecked. The verify job should pass and attach the `npm-package` archive. The publish job should be skipped. The archive contains the current source, so the removal of internal docs changes its checksum from the original npm release.

You can run this preview before configuring Trusted Publishing. npm requires the first successful publish within two days of creating a new trusted publisher. Create the connection when the next version is ready to publish.

## Release

1. Update the changelog. Use `npm version patch --no-git-tag-version` to update the manifest and lockfile, substituting `minor` or an exact version when appropriate. Review and merge the release changes.
2. On `main`, run **Actions → Publish pet**. Enter the exact version. Leave **Publish to npm after verification** clear to download a test archive, or enable it to publish after the checks. The workflow tests the packed archive in a clean consumer and checks the checksum again in the publish job.
3. The workflow publishes stable versions to `latest` and prereleases to `next`. After it verifies the registry checksum, create the matching GitHub tag and release notes from that commit. If publication succeeds and the final check fails, verify npm before retrying. Published version numbers cannot be reused.
4. Consumers can upgrade by updating their npm pin and lockfile and rerunning their integration checks.
