# Nordic for Obsidian

Second adapter for the Nordic local notebook. The vault format is shared with `nordic.el` (Emacs): `manifest.json`, BibTeX, Markdown notes, Git review blocks and a local parsed-article cache. No data leaves the vault unless a paid server command is used.

## Install

1. Copy `main.js`, `manifest.json`, `styles.css` and `core.js` into
   `<your vault>/.obsidian/plugins/nordic-obsidian/`.
2. Enable the plugin in Obsidian → Community plugins.
3. Set the API base URL and your `nk_live_*` token in the plugin settings.

## Commands

| Command | What it does |
|---|---|
| New study project | Creates `nordic/projects/<slug>/` with notes, BibTeX, draft and reviews |
| Search literature (paid) | Calls `/api/parser/search`, saves results and BibTeX locally |
| Prepare publication | Packages the study into `/api/jobs`, polls and writes the `.tex` result |
| Add PI review note | Inserts a review block that is stripped from the published draft |
| Team sync (Git) | `git pull --rebase` + `git push` in the study folder (desktop only) |
| Open billing page | Requests a Stripe Checkout URL and opens it in the browser |
| Show cached sources | Lists locally saved parsed sources for the current study |
| Buy article pack | Opens Stripe Checkout for 20, 50 or 100 articles |
| New note from free template | Creates a note from one of 10 bundled free templates |
| Buy and import premium template | Imports an updated premium template from nordiclab.app (1 credit) |

Hybrid model: 20 free templates are bundled with no updates; 200 premium templates are hosted on nordiclab.app, updated, and charged one credit on first import.; credits are granted by the webhook |

Paid: uncached topic search and full-text retrieval (1 credit each). Free: cache hits and local notebook import.

Paid commands check `/api/me/entitlements` first. A study with `confidential: true` in its manifest cannot be published to the cloud.

## Notes

- Obsidian uses Markdown; Emacs uses Org. Both map to the same manifest and BibTeX layout.
- The confidential flag in `manifest.json` is honoured by the server-side publish payload rules.
- The plugin has no third-party dependencies and uses the built-in `fetch`.

## Tests

```bash
node test/core.test.js
```

Pure-format tests only; no network and no Obsidian runtime required.

## Author and licence

Aurora Ember Cyber Bio Lab. Licensed under the MIT License — see `LICENSE`.
