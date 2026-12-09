# Design

Part 1 is the owner's design brief, word for word (given 2026-12-08, pasted again 2026-12-09). It applies to every app for this owner. Part 2 is how Card Vault applies it.

# Part 1: Universal UI/UX Design Preferences

## Overall design philosophy

My preferred design aesthetic combines Apple-inspired design, Microsoft Fluent Design, modern Enterprise SaaS design and Neumorphism (Soft UI). The objective is to create interfaces that are sophisticated, contemporary, professional, visually refined and exceptionally intuitive.

I prefer designs that balance functional efficiency with visual elegance. Modern should not simply mean flat, sparse or minimalist. Interfaces should have visual character, purposeful organization, subtle dimensional depth and a premium quality of finish.

## Apple-inspired design

I particularly appreciate Apple's cleanliness, visual precision, polished presentation and intuitive organization. I prefer refined typography, smooth contours, balanced proportions, consistent iconography and carefully considered spacing.

I also appreciate clean, sophisticated graphs, charts and visual representations of information that communicate complex data without appearing cluttered.

## Microsoft Fluent Design

I appreciate the straightforward, practical and approachable nature of Fluent Design. Interfaces should have clear navigation, recognizable controls, logical groupings and a natural visual hierarchy.

I prefer purposeful layering, subtle elevation, restrained transparency and clear visual feedback that makes interacting with an application feel natural and predictable.

## Enterprise SaaS design

I prefer the structured, professional and highly functional appearance of modern enterprise software. Information should be organized intelligently through grids, panels, cards, tables and clearly defined functional areas where appropriate.

Interfaces should accommodate substantial amounts of information without becoming visually overwhelming. Screen space should be used efficiently, with a balance between information density, readability and accessibility.

## Neumorphism and Soft UI

I appreciate the soft, tactile, three-dimensional qualities of Neumorphism. I prefer subtle raised and recessed surfaces, carefully controlled shadows, delicate highlights, smooth edges and dimensional controls.

Buttons, panels and interactive elements should feel thoughtfully crafted rather than completely flat. These effects should remain understated and must not compromise contrast, readability or usability.

## Typography

Use clean, contemporary typography with distinct visual hierarchy, consistent font weights, comfortable readability and balanced proportions. Avoid unnecessarily decorative fonts, excessive text sizes and inconsistent typography.

## Colors and materials

Prefer sophisticated, coordinated color palettes with purposeful accent colors, neutral foundations and subtle tonal variations. Gradients, translucency and material effects may be used when they contribute to visual refinement.

Both light and dark appearances are acceptable. Color choices should adapt to the product, environment and intended audience.

## Layout and spacing

Favor structured, balanced layouts with consistent alignment, logical content grouping and purposeful whitespace. Avoid both excessive empty space and unnecessary visual congestion.

The interface should feel organized and cohesive without being rigid, repetitive or monotonous.

## Interactive elements

Controls should have clearly recognizable functions and distinct hover, selected, pressed, focused and disabled states where applicable. Favor subtle transitions, responsive feedback and polished animations that support usability rather than distract from it.

## Visual characteristics to avoid

Avoid excessively flat or sterile interfaces, harsh shadows, exaggerated three-dimensional effects, overly saturated colors, gratuitous gradients, excessive transparency, oversized components, unnecessary decoration and inconsistent styling.

Avoid sacrificing functionality, accessibility or information density merely to achieve a minimalist appearance.

## Universal adaptability

These preferences constitute a general design philosophy, not a fixed template or platform-specific design system. Apply them intelligently across websites, applications, dashboards, desktop software, mobile experiences, television interfaces and other digital products.

Adapt component sizes, information density, navigation patterns, colors, spacing and interaction methods to the specific project's requirements while maintaining the underlying aesthetic.

The finished design should consistently feel clean, sophisticated, dimensional, organized, professional, intuitive and premium.

# Part 2: how Card Vault applies it

Phone first (360px wide), 44px tap targets, plain words, no em or en dashes.
Everything below lives in `src/app/globals.css` and `src/components/ui.tsx`.
Screens use these and never raw hex colors.

## Colors (tokens)
- Neutral foundation: `bg`, `surface`, `surface-2`, `surface-3` (cool grays,
  near black in dark mode). Lines: `border`, `hairline`.
- Text: `text`, `muted`, `subtle`.
- One accent, deep sapphire: `accent`, `accent-strong`, `accent-soft`,
  `accent-text`. Status: `good`, `warn`, `danger`, `gold` (rookies, key
  cards), each with a `-soft` background.
- Light and dark follow the phone setting.

## Depth (soft UI, kept understated)
- `shadow-card`: content panels. `shadow-raised`: secondary buttons and
  raised controls (with a faint top highlight). `shadow-inset`: inputs,
  image wells, progress tracks (recessed). `shadow-float`: tab bar, action
  bars, dialogs. `shadow-accent`: primary buttons.
- Surfaces: `panel` (a main card), `tile` (a tappable row inside a panel),
  `well` (a recessed area), `eyebrow` (small uppercase label).
- Transparency only where something floats over content (tab bar, action
  bars, scan status), with blur.

## Type
- System font (SF Pro on iPhone, Segoe UI on Windows). Page title 28px bold,
  section title 17px semibold, body 15 to 16px, small text 13px, labels 13px
  semibold. Money uses tabular figures. Headings have slightly tighter letter
  spacing.

## Components
- Buttons: primary (accent, soft glow), secondary (raised white), danger,
  ghost. Every control has hover, pressed (slight shrink, shadow goes in),
  focus (accent ring) and disabled (faded) states. Motion is 150ms and off
  when the phone asks for reduced motion.
- Lists of things to open: `ItemRow` for cards, `NavList` with `NavRow` for
  settings style menus (icon, title, one line, chevron).
- `Section`, `Notice`, `Badge`, `Field`, `EmptyState`, `BrandMark`.
- Charts: thin lines, dashed hairline grid, gradient fill that fades out,
  a highlighted last point, a plain change chip ("+$12.00 since Dec 1").
  Every chart has a hidden table for screen readers.

## Layout
- One column, max 576px, 16px side padding, 16px between panels.
- Group related actions side by side when they fit (two columns at 360px)
  instead of stacking full width buttons.
- Navigation: floating tab bar (Home, Scan, Review, Inventory, More), Scan
  emphasized, the current tab highlighted.

## Avoid
- Raw hex colors, harsh or dark shadows, saturated fills, decorative
  gradients, oversized buttons, a panel inside a panel, mixed button styles
  in one list.
