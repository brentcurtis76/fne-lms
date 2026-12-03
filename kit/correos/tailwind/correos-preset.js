/**
 * The Tailwind preset the Correos screens need (Tailwind 3). Use it in your `tailwind.config.js`:
 *
 *   module.exports = {
 *     presets: [require('./kit/correos/tailwind/correos-preset.js')],
 *     content: ['./pages/**\/*.{ts,tsx}', './components/**\/*.{ts,tsx}', './lib/**\/*.{ts,tsx}'],
 *   };
 *
 * and import `correos-tokens.css` once in your global stylesheet (it holds the colour values). The content list
 * must include `components/` (the kit's screens and its UI pieces), `pages/` and `lib/correos-host/` (the shells),
 * or their classes are never generated.
 *
 * What it adds to Tailwind's defaults:
 *   - the `brand_*` colours the screens use, each read from a CSS variable of `correos-tokens.css` as an RGB triplet,
 *     so opacity modifiers (`bg-brand_primary/10`) keep working;
 *   - `font-mont`, the heading face of the screens' second look, read from `--correos-font-heading`;
 *   - the `nuevo:` variant: a class written with it applies only inside an element with `data-look="nuevo"` (put it
 *     on `<html>` to switch every Correos screen to the second look; without it the screens show the first look).
 */
const token = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;

module.exports = {
  theme: {
    extend: {
      colors: {
        brand_blue: token('brand-primary'),
        brand_yellow: token('brand-accent'),
        brand_beige: token('brand-light'),
        brand_primary: token('brand-primary'),
        brand_accent: token('brand-accent'),
        brand_accent_hover: token('brand-accent-hover'),
        brand_accent_light: token('brand-accent-light'),
        brand_accent_text: token('brand-accent-text'),
        brand_light: token('brand-light'),
        brand_gray_dark: token('brand-gray-dark'),
        brand_gray_medium: token('brand-gray-medium'),
        brand_gold_light: 'var(--correos-gold-light)',
        brand_gold_dark: 'var(--correos-gold-dark)',
      },
      fontFamily: {
        mont: ['var(--correos-font-heading)'],
      },
    },
  },
  plugins: [
    function correosLookVariant({ addVariant }) {
      addVariant('nuevo', '[data-look="nuevo"] &');
    },
  ],
};
