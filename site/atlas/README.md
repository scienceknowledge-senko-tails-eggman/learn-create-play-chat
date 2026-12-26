# World Atlas (`site/atlas/`)

**Live Site:** [https://life-in-play.vercel.app/atlas.html](https://life-in-play.vercel.app/atlas.html)

A world map that explains, step by step, how money, digital identity, and AI are changing. It also compares country facts side by side. All words come in 7 languages.

## Pages & Scripts

| Live URL | Files | What it does |
| --- | --- | --- |
| `/atlas.html` | `atlas.html`, `atlas.js` | The page: the map, country facts, search, guides, and buttons |
| | `atlas-journey.js` | Moves through the stories on the map, step by step |
| | `atlas-stories.js` | Every story, with its sources |
| | `atlas-prices.js` | “AI and prices”: made-up examples of income and prices |
| | `atlas-card.js`, `atlas-format.js` | The pop-up card, and numbers and dates in your language |
| | `atlas-figures.json` | The country numbers and where each country is on the map |

## Languages

The words live in [`prototype/i18n/atlas/`](../../prototype/i18n/atlas/), one file for each language. They are separate from the rest of the site, so other pages stay fast.

## Other Folders

- [Home](../home/README.md) · [Explore](../explore/README.md) · [Workshop](../workshop/README.md) · [Games](../games/README.md) · [Rooms](../rooms/README.md) · [Shared Core](../shared/README.md)
