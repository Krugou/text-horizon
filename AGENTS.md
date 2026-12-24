# Agent instructions

## Shipping changes

- **Always push all completed changes directly to the `main` branch.** Do not leave finished work uncommitted, on another branch or in an open pull request.
- **Changes must build cleanly.** Run `npm test` and `npm run build` before every push, and do not push if either fails.
- **Every push to `main` deploys automatically to GitHub Pages** through `.github/workflows/deploy.yml`. After pushing, confirm the run succeeded (`gh run watch`) and that https://krugou.github.io/text-horizon/ loads. If the deployment fails, fix it before doing anything else.

## Project notes

- `lively/LivelyProperties.json` is the single source of setting names, defaults and ranges. `src/settings.ts` imports it. The dropdown order must match `THEMES`.
- `lively/` is copied into `dist/`, and the build zips `dist/` into `text-horizon.zip`, the importable Lively package.
- Lively gives wallpapers added by URL no Customise menu and no pause events. Those need the zip; URL users set options in the query string. Keep both routes working.
- Lively's pause callback is `livelyWallpaperPlaybackChanged`, enabled by `--pause-event true` in `LivelyInfo.json`. While paused there must be no animation frames and no GitHub requests.
- The build must also run from `file://` (Lively's CefSharp player), so the script is a plain deferred one, not a module.
- GitHub's push events contain no commit messages. `src/github.ts` reads them from each repository. The anonymous limit is 60 requests an hour per IP, so keep the cache and the request cap. Never add a token: this repository and site are public.
- Lines are drawn to bitmaps once and moved as bitmaps. Drawing text directly each frame makes slow motion jitter.
- Keep it calm: matte black, no flashes, no random characters.
