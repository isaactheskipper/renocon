# RENOCON — Homepage Redesign Implementation Brief

## Your role and working approach

You are implementing the homepage redesign concept for Renocon Ltd, a Kenyan bespoke interiors, joinery and fit-outs company.

Work in the existing project directory. First inspect the repository, current stack, existing components, assets, scripts and documentation. Do not assume the project structure or replace the stack. If this workspace is not clearly the Renocon project, stop and ask for the correct project directory rather than creating a new project in an arbitrary location.

This is a private redesign concept. Do not deploy it, publish it, contact Renocon, or replace the company's live website. Do not imply that this concept is affiliated with or authorised by Renocon.

The goal of this phase is to implement the complete homepage, not to rebuild every secondary page unless the existing project architecture requires a minimal route placeholder. Keep the implementation maintainable so the rest of the site can follow the same design system later.

## Mandatory visual references

Read all three images in `references/` before designing. They are visual references supplied by the user:

1. `01-about-split-layout.webp` — About section: narrow top navigation, a solid information panel on the left, and a large edge-to-edge interior photograph on the right.
2. `02-selected-projects-gallery.webp` — Selected Projects: immersive dark gallery canvas, one large central featured project, smaller floating project thumbnails around it, discreet project identification, and circular previous/next controls.
3. `03-enquiry-footer-composition.webp` — Enquiry and footer: dark outer surround, inset warm-cream panel with rounded corners, understated invitation at the top, small contact/navigation columns, and oversized custom typography spanning the bottom.

Treat these images as layout and interaction references, not as assets to copy verbatim. Do not copy another studio's logo, wording, exact graphic identity, or proprietary artwork. Adapt the compositions to Renocon's existing identity and real project photography.

The user also previously selected a KRAFT Studio-inspired editorial direction for the hero and overall site language:
- warm cream canvas;
- oversized elegant editorial serif headline;
- Renocon red as a controlled signature accent;
- charcoal supporting text;
- thin dark framing around the site canvas;
- asymmetrical editorial composition;
- large, high-quality interior photography;
- restrained, mature typography and generous but purposeful spacing.

## Brand and content rules

- Preserve the original Renocon logo. Use the actual logo asset if present; do not redraw or approximate it.
- Preserve Renocon's existing brand identity. The sampled red from the supplied branding reference is approximately `#E3322C`; verify against the actual logo/brand files if available before finalising.
- Use warm cream and charcoal as supporting colours. Red is an accent, not a background for every section.
- Use real Renocon images from the existing asset collections. Likely locations:
  - `~/renocon-assets/`
  - `~/renocon-assets-pass2/`
  - manifests: `ASSET_SOURCES.csv`
- Inspect the manifests and contact sheets if available. Select sharp, sufficiently large, relevant images. Prefer original/full-size files over tiny thumbnails. Do not use generic stock imagery when genuine Renocon project photography is available.
- Keep source attribution/provenance available from the CSV manifests; do not discard them.
- Do not invent project names, client names, locations, awards, testimonials, founding dates, project metrics or service claims. The company's founding year has conflicting public references (1988 on its website versus 1984 on LinkedIn); do not state a founding year unless verified from an authoritative source and approved.
- Use only verified contact details already present in the project's research or official public sources. Previously identified details include `info@renocon.biz`, `+254 20 2667770`, `+254 20 2667771`, and 5 Bandari Road, Nairobi South; verify against the project research/assets before publishing them in the concept.
- Services identified from the existing public site include kitchens, wardrobes, CNC services, office furniture, doors, bespoke furniture and interior fit-outs. Verify which are supported by the available source material before displaying them.
- Avoid long generic marketing copy. Keep homepage text concise and specific.

## Homepage structure and approved direction

Implement these sections in this order:

### 1. Header and navigation
- Original Renocon logo on the left.
- Minimal navigation on the right: ABOUT, SERVICES, PROJECTS, CONTACT.
- Thin dark frame/border around the overall site canvas where appropriate.
- Responsive mobile navigation with a polished, accessible open/close interaction.
- Header should be elegant and unobtrusive; do not let it dominate the hero.

### 2. Hero
- Warm cream editorial canvas.
- Large, elegant serif headline: `spaces crafted with purpose.`
- Supporting line: `Bespoke interiors, furniture and architectural fit-outs, thoughtfully made.`
- Primary CTA: `EXPLORE OUR PROJECTS ↗`
- Use a strong, authentic Renocon interior/project photograph as the dominant visual.
- Preserve the editorial, asymmetric composition and carefully balanced negative space.
- Do not add a second competing primary CTA.
- Avoid excessive empty space on mobile; keep the headline, image and CTA composed tightly and intentionally.

### 3. About Renocon
Use `references/01-about-split-layout.webp` as the primary composition reference:
- Split layout with a solid information panel on the left and a large interior photograph on the right.
- Short section label such as `ABOUT`.
- Concise, factual introduction to Renocon's expertise and approach.
- A discreet `DISCOVER RENOCON ↗` link to the About page if that route exists.
- Adapt the reference's panel colour to Renocon: use a warm neutral or restrained red/charcoal treatment that works with the brand. Do not copy the reference green.
- On mobile, deliberately stack/recompose the text and image; do not simply shrink the desktop split.

### 4. Selected Projects
Use `references/02-selected-projects-gallery.webp` as the primary composition reference:
- An immersive dark charcoal gallery section contrasting with the cream editorial sections.
- One large central featured project image.
- Smaller project thumbnails arranged around the central image, floating or offset as in the reference.
- Discreet project title/category, only where supported by the source material.
- Circular previous/next controls.
- Selecting a thumbnail or navigation control updates the central project with a smooth, polished transition.
- Feature actual Renocon projects and use categories supported by the source material, such as Residential, Hotels, Commercial and Healthcare.
- Provide keyboard support, accessible labels, visible focus states, and touch-friendly controls.
- On mobile, create a considered gallery composition with a clear featured image and accessible thumbnail/navigation controls. Do not force the desktop floating layout into a cramped screen.
- Include a clear link to explore all projects if a Projects page exists.

### 5. Services
- Heading direction: `What we create.`
- Present services as a refined editorial list, not generic cards.
- Candidate services: Kitchens, Wardrobes, CNC Services, Office Furniture, Interior Fit-outs, Doors and Bespoke Furniture. Verify each against the source material before including.
- Each service should have a short factual description, not filler copy.
- Use thin dividers, strong typography and subtle hover/focus states.
- Where suitable, hovering/focusing a service can reveal or change a supporting project image. Ensure this interaction has a useful touch/mobile equivalent.
- Link each item only to a real existing service route. Do not invent broken routes.

### 6. Craftsmanship and process
- Editorial headline direction: `Made with precision. Built to last.`
- Use authentic close-up images of joinery, materials, workshop details or finished craftsmanship from Renocon's asset collection.
- Explain materials, joinery, design and execution only to the extent supported by source material.
- Use a large primary image with smaller detail imagery where suitable.
- Warm cream background; this section should create a calm visual pause.
- Avoid unsupported claims about manufacturing capabilities, processes or guarantees.

### 7–8. Enquiry and Footer as ONE continuous composition
Use `references/03-enquiry-footer-composition.webp` as the primary and mandatory composition reference. The user explicitly wants this full composition, not a conventional contact card or a separate generic footer.

Recreate the overall structure:
- A dark charcoal outer surround/frame.
- An inset warm-cream panel with generous rounded corners.
- At the top, a large understated invitation with two levels of emphasis. Adapt the wording to Renocon; do not copy the reference studio's exact phrase.
- Arrange concise contact information and navigation into small, carefully aligned columns.
- Include verified email, telephone, address, navigation and social links only where available.
- Across the bottom, create an oversized custom `RENOCON` typographic treatment that spans the width and becomes a memorable visual signature.
- This oversized lettering is a separate graphic treatment; do not distort or replace the official Renocon logo.
- Use CSS typography or a carefully authored SVG treatment where appropriate. Keep it responsive and legible as a visual mark.
- Subtle reveal/motion is acceptable, but the lettering must remain readable and should not create layout overflow.
- Treat Enquiry and Footer as one continuous ending to the homepage, not two unrelated blocks.
- The enquiry CTA should lead to the Contact page or a working enquiry destination that already exists. Do not create a fake form submission.

## Motion and interaction principles

Use purposeful, restrained motion:
- Smooth section and image reveals on scroll.
- Subtle image scale/clip reveals, not aggressive parallax.
- Refined hover/focus states for links and project thumbnails.
- Smooth central-project transitions in the dark gallery.
- Polished mobile menu animation.
- Subtle reveal for oversized RENOCON lettering.
- Respect `prefers-reduced-motion`; provide reduced-motion alternatives.
- Avoid scroll hijacking, forced scroll sequences, excessive cursor effects, continuous decorative motion, and animation that delays access to content.
- Ensure all interactions work with keyboard and touch, not hover alone.

## Design and implementation constraints

- Inspect the existing stack and reuse it. Do not migrate frameworks or rewrite working infrastructure without a compelling reason.
- Prefer clean component structure and separate CSS/styles consistent with the existing project.
- Do not introduce Tailwind, Redux or Astro.
- Avoid unnecessary dependencies. Use existing animation libraries if already installed; otherwise prefer lightweight CSS/JS unless a dependency is clearly justified.
- Use semantic HTML, accessible controls, descriptive image alt text, proper heading hierarchy and visible focus indicators.
- Make the layout responsive at common desktop, tablet and mobile widths.
- Optimise image delivery: appropriate dimensions, modern formats where supported, lazy loading below the fold, and no layout shift.
- Do not use the reference screenshots as website content or display them on the finished site.
- Do not delete or overwrite the source asset collections, manifests, research files or existing screenshots.
- Do not remove existing routes or features as part of the homepage work.

## Required workflow

1. Inspect the repository and existing implementation before editing.
2. Inspect all reference screenshots and the Renocon image collections/manifests.
3. Identify the best authentic images for the hero, About, Projects, Services and Craftsmanship sections. Record the chosen source filenames and manifest provenance.
4. Present a concise implementation plan and any genuine blockers before making substantial changes. Do not ask the user to re-approve design decisions already specified in this brief.
5. Implement the homepage in coherent stages, preserving the agreed section order and visual direction.
6. Run the project's existing lint, type-check, build and test commands where available.
7. Run the site locally and perform visual QA at desktop, tablet and mobile sizes. Capture screenshots.
8. Check navigation, project gallery controls, service links, contact links, mobile menu, reduced-motion behaviour, console errors, overflow and image loading.
9. Fix issues found during QA before declaring completion.
10. Report what changed, the local run command/URL, tests performed, any remaining limitations and the screenshot locations.

## Definition of done

The homepage is complete only when:
- All eight approved sections are implemented in the agreed order.
- The three supplied visual references have been meaningfully adapted.
- Authentic Renocon imagery is used wherever suitable assets exist.
- The desktop and mobile layouts are intentionally designed and visually checked.
- Project gallery navigation works.
- All links point to valid destinations.
- Contact details are verified.
- There are no obvious overflow, broken-image, console or build errors.
- Reduced-motion and keyboard accessibility are handled.
- The result feels like one cohesive premium architectural/interiors website, not a collection of unrelated templates.

Do not deploy or publish. Keep the concept local/private.
