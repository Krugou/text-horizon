# Text Horizon

A calm text wallpaper for [Lively Wallpaper](https://www.rocksdanister.com/lively/). Your recent GitHub commits, or a few quiet lines, drift slowly across matte black. Rows get smaller, dimmer and slower towards the horizon. Hover a line to pause and brighten it.

![Text Horizon](lively/thumbnail.png)

## Use it in Lively

**By URL.** Add this address in Lively, with your own username:

```
https://krugou.github.io/text-horizon/?user=YOUR_GITHUB_NAME
```

**As a package.** Download [text-horizon.zip](https://krugou.github.io/text-horizon/text-horizon.zip) and drag it into Lively. Only this version has the **Customise** menu and Lively's pause events, because Lively does not offer them to wallpapers added by URL.

## Settings

| Customise menu | In the URL | Values | Default |
| --- | --- | --- | --- |
| GitHub username | `user` | A public GitHub username | empty |
| Your own lines | `lines` | Text separated by `\|` | 30 built-in lines |
| Scroll speed | `speed` | 0–100, 0 stands still | 30 |
| Line density | `density` | 0–100 | 40 |
| Font size | `size` | 10–40 | 17 |
| Text opacity | `opacity` | 5–100 | 60 |
| Color theme | `theme` | `mono`, `green`, `amber` | `mono` |

Example: `?user=octocat&theme=amber&speed=20`

## Where the text comes from

With a username set, the page asks GitHub's public API for recent activity and reads the commit messages from the six most recently pushed repositories. No token is used, and only public activity is visible. Merge commits show the pull request title, and automated dependency bumps are left out.

Results are saved in the browser and refreshed once an hour. If GitHub is unreachable or rate-limited, the saved lines are shown, or your own or the built-in lines if there are none. They also fill in when there are fewer than 24 commits.

## Development

```
npm install
npm run dev
npm test
npm run build
```

Every push to `main` deploys to GitHub Pages.
