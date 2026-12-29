# Data engineer prep

Open `index.html` in a browser. It works offline. Only the web fonts need internet.

Your progress is saved in the browser you use, on that computer.

## Change or add notes

1. Edit the Markdown files in `content/`.
2. Run `python build.py`. It checks the format and rewrites `data/content.js`.
3. Refresh the page.

| Path | What it holds |
|---|---|
| `content/` | All lessons, cheat sheets, traps, answers and quizzes |
| `content/problems.md`, `seed.sql` | Playground problems and sample tables |
| `data/content.js` | Built from `content/`. Do not edit |
| `js/app.js`, `css/style.css` | The site itself |
| `vendor/sql-asm.js` | sql.js 1.10.3 (MIT licence), the in-browser SQLite engine |

Platform features change often. A few fast-moving facts were looked up in December 2026; the rest is general knowledge. Check the official docs before you rely on a limit or default.
