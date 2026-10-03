# Match the Color for PewPlay

This directory contains the original static game adapted for the PewPlay game template. Open `index.html` to play.

`game.json` holds the game page text. `preview.png` and `cover.png` provide the page images. The PewPlay workflow checks pushes to `preview` and `main`. The game remains a draft until you remove `"draft": true` after reviewing it.

Game controls: Memorize the displayed color, then adjust the picker to reproduce it. Press Check Match to see your score.

## Update (October 2026)
Removed the external Google Fonts import. Replaced the native `<input type="color">` with an in-page touch-friendly picker (hue bar + saturation/brightness square, Pointer Events, keyboard fine-tuning). Target and your color are shown side by side; each round shows points, % match and hex codes before the next round; five-round summary card at the end with best score (`match-the-color:best`). Scoring formula unchanged. Full-screen responsive layout, new cover and screenshots.
