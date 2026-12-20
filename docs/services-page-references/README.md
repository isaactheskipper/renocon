# Renocon — Services Page Reference Pack

This pack records the approved visual direction for the private, local Renocon website redesign concept.

## Project rules

- Project directory: `/home/isaac/renocon-website`
- Keep the concept private and local. Do not deploy, publish, or send it to Renocon.
- Preserve Renocon's existing logo and identity.
- Use the existing site palette and typography: warm cream, Renocon red, charcoal; Fraunces + DM Sans.
- Use authentic Renocon project photographs from the collected local asset library. Do not present Dribbble reference images, stock imagery, or generated imagery as Renocon work.
- Keep the completed homepage and About page unchanged.
- The current task is the Services overview page only. Individual detailed service pages can be planned later.
- Existing shared `Header` and `EnquiryFooter` should be reused where appropriate.

## Approved page structure

1. Services introduction — split editorial layout.
2. Service directory — structured directory with five entries.
3. Kitchens.
4. Wardrobes.
5. CNC Services.
6. Furniture.
7. Interior Fit-outs.
8. Closing statement — minimal typography-led treatment.
9. Existing shared enquiry/footer.

## Approved overall design language

**Kanso — LAIN** is the overall visual-language reference. Borrow its restrained editorial presentation, carefully composed interiors, elegant typography, clean spacing and premium understated atmosphere. Do not copy its branding, exact layouts, text, or imagery.

Reference:
https://dribbble.com/shots/27885631-Kanso-Interior-Design-Studio-Minimalist-Elegant-Clean-Website

## Section-by-section decisions

### 01 — Services introduction
- Selected layout: Split editorial.
- Put the headline and concise introduction on one side, with a prominent authentic Renocon interior photograph on the other.
- Suggested heading: “Crafted interiors. Considered solutions.”
- Maintain the existing site typography, palette and frame language.

### 02 — Service directory
- Selected direction: Structured Service Directory.
- Reference: Point — Kostya Dukhno.
- Present five services in a clean, aligned directory with fine dividing lines, concise descriptions and directional links.
- Avoid five generic cards.

Reference:
https://dribbble.com/shots/25526774-Website-design-for-Architectural-studio

Entries:
1. Kitchens
2. Wardrobes
3. CNC Services
4. Furniture
5. Interior Fit-outs

### Shared composition for service sections
The user selected an alternating image/text rhythm, combining:
- A2: oversized service typography.
- A3: asymmetrical image positioning.
- A5: occasional small detail-image strip showing materials, joinery or finishes.

Keep consistent numbering and spacing, but vary the composition across the five sections so they do not look like repeated templates.

### 03 — Kitchens
- Selected reference: Arvo Interior — Shamim Islam.
- Borrow warm earthy editorial styling, oversized serif type, asymmetrical image composition, generous whitespace and restrained controls.
- Use Renocon's own kitchen photography.

Reference:
https://dribbble.com/shots/27854677-Arvo-Interior-Website-Design

### 04 — Wardrobes
- Selected reference: Aangan Interiors — Kala Bala Sagar.
- Borrow the warm natural atmosphere, editorial photography, elegant typography and staggered image compositions.
- Use Renocon's own wardrobe photography.

Reference:
https://dribbble.com/shots/27984643-Aangan-Interiors-Warm-Home-Interior-Website-Design

### 05 — CNC Services
- Selected reference: Andalusia — ALI HAMZA.
- Borrow the architectural and technical presentation, precision-focused hierarchy, structured layouts and material/fabrication imagery.
- Keep Renocon's cream/red/charcoal identity; do not adopt the reference palette wholesale.
- Use Renocon's CNC panel and joinery photography.

Reference:
https://dribbble.com/shots/27143091-Andalusia-Design-Fabrication-Architecture-Web-Design

### 06 — Furniture
- Selected reference: Casa Carigar — Orbix Studio.
- Borrow the magazine-inspired furniture presentation, rich timber and warm neutral atmosphere, large furniture photography, elegant typography and catalogue-like premium feel.
- This is a presentation reference, not an e-commerce store. Do not add cart or shopping functionality.
- Use Renocon's own furniture photography.

Reference lookup:
https://dribbble.com/search/Casa%20Carigar%20Orbix%20Studio

### 07 — Interior Fit-outs
- Selected reference: Arctonic — Sourav Biswas.
- Borrow architectural presentation, strong typography, structured composition, immersive project imagery and clear service storytelling.
- Use Renocon's own project imagery. Do not invent project names, clients or project details.

Reference:
https://dribbble.com/shots/27758508-Architecture-and-Interior-Design-Agency-Website

### 08 — Closing statement
- Selected direction: Minimal typography-led closing, using UMBRA — Karina Sitnikova as a visual-language reference.
- Large elegant editorial headline, short supporting text and one prominent contact CTA.
- No large photograph competing with the message.
- Warm cream background, charcoal typography and subtle Renocon-red accents.
- Transition into the existing shared enquiry/footer.
- Suggested headline: “Let's create something remarkable.”
- CTA: “START A CONVERSATION ↗”

Reference:
https://dribbble.com/shots/27940172-UMBRA-Interior-Design-Studio-Website

**Reference caveat:** the UMBRA Dribbble shot is a studio website/hero presentation, not a dedicated closing-section screenshot. It is selected here for its oversized typography and restrained editorial language, not as a literal footer layout to reproduce.

## Implementation guardrails

- Do not modify the completed homepage or `/about` page.
- Do not change shared components globally unless a change is strictly required and proven not to regress existing pages.
- Do not add dependencies without a clear need.
- Continue using the existing React + Vite + JSX stack and hand-written CSS.
- Preserve responsive behaviour and accessibility, including keyboard navigation, focus visibility, reduced-motion support and meaningful image alt text.
- All navigation and CTAs must work. Do not create dead links.
- Since this is an overview page, service links can point to relevant sections or a clearly planned future detail-page route; do not create fake pages.
- No fabricated claims, awards, metrics, client names, project names, certifications or founding dates.
- Do not deploy, publish, or contact Renocon.

## Asset guidance

Use the authentic assets already collected for the project, especially the high-resolution collection in `~/renocon-assets-pass2/` and its `ASSET_SOURCES.csv` manifest. Inspect the local project before choosing images. Do not re-download or substitute imagery without a reason.

## How to use this pack

Open the original Dribbble links to inspect the selected work. Treat them as design references only. Recreate the approved principles using Renocon's own identity, content and imagery rather than copying a reference website.
