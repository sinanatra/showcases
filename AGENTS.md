# Showcases

SvelteKit 5 site visualising police reports. d3 and p5 for the visuals. Data is built by `pipeline/` (see README).

## Commands

- `npm run dev`: dev server
- `npm run build`: must pass before you're done
- `npm run pipeline`: scrape and filter the reports
- `npm run translate`: translate new reports

## Code

- No comments, unless explaining a non-obvious why.
- Files under ~200 lines. Split into components. Shared code goes in `src/lib`, never repeated across pages.
- Use d3 and p5 instead of writing helpers (e.g. `d3.shuffle`, not a custom `shuffle()`).
- Simple, readable code. Plain names (`fontSize`, not `fs`), no clever tricks.
- Minimal: nothing that wasn't asked for, no dead code.

## Styles

- Colours and fonts are variables in `src/app.css`. Use them, don't hardcode.
- Component styles go in `<style>` blocks. Inline `style=` only for computed values.

## Archive

- `src/routes/archive/` holds old experiments. Keep them working, but don't refactor them unless asked.
- New code never imports from `archive/`. Code used only by an archived page lives in its folder.

## Data

- Don't hand-edit `static/all_merged.csv`, `static/translations/` or `pipeline/data/`. Change `categories.json` or the pipeline.

## Git

- Never `git commit` nor `git push`.