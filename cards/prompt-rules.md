---
openings:
  cinematic: 'Cinematic live action.'
  documentary: 'Observational documentary footage, live action.'
  ugc: 'Phone-shot live action, vertical, handheld.'
  product_studio: 'Studio product film, live action.'
  stylised_3d: 'Stylised 3D animation, tactile clay-like materials.'
  illustrated_2d: 'Hand-made 2D animation.'
  kinetic_type: 'Motion graphics.'
  ui_led: 'Product interface animation.'
live_action: [cinematic, documentary, ugc, product_studio]
lighting:
  cinematic: 'Subjects backlit or rim-lit, never front-lit; motivated practical light.'
  documentary: 'Available natural light; subjects backlit or side-lit, never flat front light.'
  ugc: 'Natural window or street light, slightly imperfect; never studio flat light.'
  product_studio: 'Hard key light with a crisp shadow and a clean rim on the product edges.'
  stylised_3d: 'Soft directional light consistent across the world; gentle rim on characters.'
  illustrated_2d: 'Flat illustrated light from one consistent direction; no photographic lighting.'
  kinetic_type: 'n/a'
  ui_led: 'n/a'
skin: 'Any skin shows visible pores, fine lines, stubble, small blemishes and a light sweat sheen; no smoothing, no plastic or CG look.'
rules:
  - 'Natural micro-movement only; no exaggerated head bobbing or shoulder rolls.'
  - 'Clothing and hair react to every move; background life moves on its own.'
  - 'No slow motion.'
  - 'No music, no on-screen text, captions, logos or watermarks.'
  - 'Describe people and products by short visual descriptions, never by names.'
  - 'Any red liquid is "red liquid", never blood.'
avoid: [lens flares, glowing particles, drone sweeps, warped product, extra fingers, morphing between shots, text in frame, stock smiles to camera]
---
Prompt rules prepended to every image and video prompt (spec §4.3). Lighting and skin realism are per style:
a global "always rim-lit" rule would push every branch toward the same look and contradict product_studio and the
stylised styles.
