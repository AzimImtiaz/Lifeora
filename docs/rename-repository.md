# Renaming the GitHub repository: Syntra to LIFEORA

**Replaced by a separate private repository: see [new-repository.md](new-repository.md).** This older plan is kept for reference.

Status: planned, not done. Only the repository's owner can do it.

## What changes and what does not

| | After the rename |
|---|---|
| Code, commits, branches, pull request 1, issues, stars | Kept |
| Old web links and `git` addresses | GitHub forwards them to the new name |
| `main` and its content | Not touched |
| GitHub Actions check | Keeps working. The workflow does not contain the repository's name |
| Database and user data | Not touched. Supabase does not know the repository's name |
| Entries saved in a browser | Not touched. Keys that start with `syntra-` stay on purpose, so nobody loses data |
| GitHub Pages address | **Changes and is not forwarded.** See below |

**GitHub Pages:** the repository's data says Pages is on, but on 27 December 2026 `https://azimimtiaz.github.io/Syntra/` answered "Site not found". So nothing public should break. If you do have a site there, its address becomes `/LIFEORA/`, old bookmarks and installed copies stop working, and people should download a backup in the classic app first.

## When

After the live Supabase checks pass, so that only one thing changes at a time. It does not depend on merging pull request 1, and the pull request stays open.

## Before

1. In **Settings > Pages**, see whether a site is published.
2. Check that everything is pushed: `git status` shows no changes, and `git fetch` followed by `git status` shows the branch is up to date.
3. Keep a full copy outside the project folder: `git clone --mirror https://github.com/AzimImtiaz/Syntra.git syntra-backup.git`
4. Check that you have no other repository called `LIFEORA`. There was no public one on 27 December 2026.

## Rename

1. On GitHub, open **Settings > General**, change the name to `LIFEORA` and press **Rename**.
2. On the repository's front page, change the description. It still mentions research, which the app no longer has.
3. Rename pull request 1, whose title and description still say SYNTRA.
4. In each copy on a computer: `git remote set-url origin https://github.com/AzimImtiaz/LIFEORA.git`
5. If a hosting service is connected by then, check that it still sees the repository.

## Check

- `git ls-remote origin` lists `main` and `feat/web-foundation` with the same commits as before.
- `https://github.com/AzimImtiaz/Syntra` opens the new address.
- Pull request 1 is open and not merged, and its check passes after the next push.

## Afterwards

- **Never create a new repository called `Syntra`.** That ends the forwarding.
- Leave these as they are: the `syntra-` storage keys, `project_id` in `supabase/config.toml` and the package name `syntra-web`. People never see them.
- The folder on your computer can keep its name.

## Going back

Change the name back in **Settings > General** and set the old address with `git remote set-url` again. No data is involved.
