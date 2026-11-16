# 0012 Rationale: Quiet warm design system and a compact top bar

## Context

> ⚠️ Premise note: the brief's light palette cannot meet the project's own contrast rule (spec 0004 AC-2). Secondary text `#827A71` is 4.0:1 on the page and 3.7:1 on the elevated surface, and accent `#D98259` is 2.7:1 as text on the page. A dark label on a light accent that passes as text is also impossible: text on the accent needs a light accent, text in the accent needs a dark one. You chose to darken the palette values, so the spec keeps the rule, uses `#AE4F27` and `#6B635A` in light theme, and switches the light button label to white.

Moments already has a working design system (spec 0004): tokens in one CSS file, a hand written component kit, a theme cookie and a shell. The redesign asks for a calmer look, a different palette, flatter surfaces, a cleaner type scale, a compact desktop top bar with a profile menu, and a few new parts. It must not change behavior, data, routes or authentication.

The forces: about 35 places across 17 files use the tokens being retired (`material`, `glow`, large radii), a contrast test guards accessibility for older relatives, the app runs with `cacheComponents: true` so the theme cannot be read on the server, and the team is one person who wants later features (16 to 22) to build without new design choices.

If this is not decided first, each later feature restyles its own screens and the look drifts.

## Options considered

### Option 1: Retune the existing tokens and kit in place

Change token values and the look inside the current files, keep the token names, add `DropdownMenu`, rebuild the top bar.

**Pros**:
- Most screens change look with no code change.
- The contrast test, theme script and component tests keep working.
- Small, reviewable diff; easy to revert.

**Cons**:
- Old names (`card`, `raised`) do not match the brief's words (Surface, Elevated surface).
- Screens with hard coded radius or shadow classes need a manual pass.

### Option 2: Rename the tokens to the brief's words and rewrite the kit

New names (`surface`, `elevated`, `text-primary`), rebuilt components.

**Pros**:
- The code reads like the brief.
- Chance to drop old habits.

**Cons**:
- Touches every component and screen at once, with a high risk of regressions.
- Gains nothing a user can see.
- Re opens spec 0004 decisions that still hold.

### Option 3: Adopt a component library (shadcn with Radix)

Replace the kit with library components styled to the palette.

**Pros**:
- Best accessibility for menus and dialogs out of the box.
- Many ready parts.

**Cons**:
- New dependencies to keep updated, and spec 0004 declined this route.
- Library defaults fight the quiet look and need heavy restyling.
- Too large for one top bar and token feature.

## Rationale

Option 1 fits the forces. The tokens already carry the whole look, so changing their values moves every screen at once, and the contrast test stays the judge of the palette. The new work is small and specific: one menu part, one top bar, a sheet handle. A rename (Option 2) costs more than it returns for a one person project, and a library (Option 3) adds dependencies and was already declined when the kit had fewer parts than it has now.

The dropdown uses the browser Popover API because it gives outside click, Escape and top layer stacking for free, in line with the native `<dialog>` choice in spec 0004. The engineer chose to write the keyboard handling ourselves rather than add Radix. Bars are solid because the brief asks to avoid glass effects and a solid bar is cheaper to render and easier to keep readable in both themes.

The engineer chose to keep Geist: it is a clean sans that already loads, so the brief's "Inter or an equivalent" is met without a second font download. The engineer also chose to darken the palette itself over adding separate text variants, which keeps one accent token and a simple mental model at the cost of a slightly deeper light terracotta. The engineer's stated preference for a dark label on every accent button could not hold in light theme, so the label is white there; this follows from darkening the accent.

Recommended by this spec (not asked): `--elevation-1` and `--elevation-2` replace the glow (soft shadows in light, tone steps in dark); radii 6, 10, 14 and 20; three icon sizes; type tokens including a 13px meta size; top bar labels hidden from 768 to 1023px so the three zone grid fits; and a plain link to Settings as the fallback when the Popover API is missing.
