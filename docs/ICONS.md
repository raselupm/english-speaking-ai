# Icons

All UI icons are **SVG** – no emoji (emoji look different on every device and can't take the neon colours).
Source files live in `public/icons/` (served at `/icons/<name>.svg`); copies are kept here in `docs/icons/` for reference.
Style: 24×24 viewBox, rounded, chunky shapes that read well for young children. Drawn for this project.

| Icon | Name | Used for |
|---|---|---|
| <img src="icons/mic.svg" width="28"> | `mic` | Start button, mic (listen) button, "Talk" badge |
| <img src="icons/star.svg" width="28"> | `star` | "Learn words" badge, "Words to say" heading, ★ on completed day tiles |
| <img src="icons/trophy.svg" width="28"> | `trophy` | "Win days" badge, "Day complete!" box |
| <img src="icons/chat.svg" width="28"> | `chat` | "How to say it" heading |
| <img src="icons/check.svg" width="28"> | `check` | "Done" markers, repeat-card success |
| <img src="icons/repeat.svg" width="28"> | `repeat` | "Your turn! Say it" repeat-after-correction card |
| <img src="icons/arrow-left.svg" width="28"> | `arrow-left` | "My plan" (back) button |
| <img src="icons/arrow-right.svg" width="28"> | `arrow-right` | "Next day" button |
| <img src="icons/trash.svg" width="28"> | `trash` | "Clear my progress" button and its two confirmation steps |
| <img src="icons/lock.svg" width="28"> | `lock` | Badge on locked day tiles |
| <img src="icons/sparkle.svg" width="28"> | `sparkle` | Spare – celebrations |
| <img src="icons/bulb.svg" width="28"> | `bulb` | Spare – tips |

## How icons are drawn
Icons are CSS masks filled with `currentColor`, so an icon automatically takes the text colour and neon glow of
wherever it sits:

```html
<span class="icon i-star"></span>
```

```css
.icon { background-color: currentColor; mask: var(--src) center / contain no-repeat; }
.i-star { --src: url(/icons/star.svg); }
```

## Adding an icon
1. Draw a 24×24 SVG (`fill="currentColor"` or `stroke="currentColor"`, rounded joins), save as `public/icons/<name>.svg`.
2. Add `.i-<name> { --src: url(/icons/<name>.svg); }` in `public/styles.css` (icons section).
3. Copy it to `docs/icons/` and add a row to the table above.
4. Never use emoji in the UI or in Sophia's spoken replies.
