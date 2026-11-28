# @paperless/ui

The shared interface kit: shadcn primitives in the base-lyra style, the palette and global styles, and the Dot Matrix loader. The web app is its only consumer.

## Style

The look is dark and square. Several decisions follow from it:

- **Square corners.** `--radius` is `0rem`, and most primitives set `rounded-none`.
- **Palette.** A cool dark palette in `src/styles/globals.css` (`.dark`). Two tokens are specific to this app: `--well` (the background of inset panels, such as the PDF's surround) and `--highlight` (the evidence highlight and text selection).
- **Type.** Inter, loaded from `@fontsource-variable/inter` by the stylesheet. Headings are balanced with `text-wrap: balance`.
- **Focus.** Visible focus rings only (`:focus-visible`), in the ring token.
- **Scrollbars and selection** follow the palette.

## Exports

Package exports in `package.json`:

| Import | Gives |
|---|---|
| `@paperless/ui/components/<name>` | A primitive from `src/components/`. |
| `@paperless/ui/globals.css` | The palette, base layer and tokens. The web app imports it once, in its stylesheet. |
| `@paperless/ui/lib/*` | `cn` from `src/lib/utils.ts` (merges class names). |
| `@paperless/ui/hooks/*` | Shared hooks. The folder is empty for now. |
| `@paperless/ui/dot-matrix-loader` | The Dot Matrix loader (`DotmSquare3` and friends). |
| `@paperless/ui/dot-matrix-loader.css` | Its styles. |
| `@paperless/ui/postcss.config` | The PostCSS config for Tailwind v4. |

## Components

| File | Component(s) | Used for |
|---|---|---|
| `button.tsx` | `Button`, `buttonVariants` | Every action. Variants: `default`, `outline`, `secondary`, `ghost`, `destructive`, `link`. Sizes include `xs` for inline actions. |
| `input.tsx`, `textarea.tsx`, `label.tsx`, `input-group.tsx` | Form fields | Correction form, sign-in, upload. |
| `checkbox.tsx` | `Checkbox` | Forms. |
| `card.tsx` | `Card` | Panels. |
| `dropdown-menu.tsx` | Menu parts | The user menu. |
| `tooltip.tsx` | `Tooltip` | Icon-only controls. |
| `skeleton.tsx` | `Skeleton` | Loading states. |
| `empty.tsx` | Empty-state parts | Empty lists. |
| `sonner.tsx` | `Toaster` | Notices after a review or an upload. |
| `message.tsx`, `bubble.tsx`, `attachment.tsx`, `marker.tsx`, `message-scroller.tsx` | Chat primitives | Kept from the shadcn set; not used by the review UI yet. |

## Vendored code

`src/vendor/dotmatrix/` is the Dot Matrix loader, copied from its registry. Don't edit it in place. To change it, re-pull it from the registry, so a later re-pull doesn't overwrite your edits.

## Adding a component

1. Run the shadcn CLI from `apps/web`, where `components.json` lives. It writes into this package's `src/components/`.
2. Check the output against the palette: square corners, palette tokens, no raw colours.
3. Export it through the existing `./components/*` pattern. No index file is needed.
4. Run `pnpm check` from the root.

## Conventions

- Colours come from the palette tokens. Don't add raw hex or `oklch` values inside a component.
- Use `cn` to merge classes, not string concatenation.
- Primitives don't know about the app. Put app behaviour in `apps/web`.
- Keep the focus and `aria-*` props from the primitive; don't remove them to fit a design.

## Scripts

Run from the repo root:

| Script | Does |
|---|---|
| `check-types` | `tsc --noEmit`. |
| `lint` | Ultracite check. |
| `fix` | Ultracite fix. |
