# Skill: Frontend & UI Conventions

## Stack Default
- **Framework**: React 19 / Next.js (App Router) or TanStack Start
- **Styling**: Tailwind CSS + design tokens (CSS variables in `globals.css`)
- **UI Primitives**: shadcn/ui (Radix / Base UI)
- **State & Data**: Server Components by default; TanStack Query for client mutations/cache
- **Forms & Validation**: React Hook Form + Zod
- **Icons**: `lucide-react`

## Architecture & File Conventions
- Keep routes thin (`app/**/page.tsx`), push logic into feature modules (`features/<domain>/`).
- Colocate UI components, hooks, types, and schemas per feature.
- Name components in `PascalCase`, hooks in `useCamelCase`, utilities in `kebab-case.ts`.
- Avoid giant monolithic components (> 250 lines); extract cohesive subcomponents.

## UI/UX & Accessibility Rules
- Mobile-first responsive layouts (`sm`, `md`, `lg`, `xl`); test at `375px` and `1440px`.
- Always implement **4 UI states**: Loading (skeleton), Empty, Error (with retry), Success.
- Semantic HTML (`<main>`, `<nav>`, `<section>`, `<button>`); never use clickable `<div>`.
- Minimum contrast ratio `4.5:1` for body text, visible `:focus-visible` outlines.
- Use `tabular-nums` for numbers, prices, and table columns.

## Performance & Security
- Never use `dangerouslySetInnerHTML` with unsanitized user input.
- Use `next/image` (or explicit `width`/`height` + `loading="lazy"`) to prevent CLS.
- Do not fetch secrets or call private APIs from Client Components; prefix public vars with `NEXT_PUBLIC_`.
- Always bind dev server with `--host 0.0.0.0` (or `-H 0.0.0.0`) for Tailscale cross-laptop preview.

## Definition of Done (FE)
- TypeScript strict check passes (`tsc --noEmit`).
- Lint passes with zero errors (`npm run lint`).
- Build succeeds (`npm run build`).
- Tested on desktop and mobile viewports with zero console errors.
