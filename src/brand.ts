/**
 * Branding — change the name here and it updates everywhere in the app.
 * (Internal storage ids such as the database name are deliberately not derived from this,
 * so renaming never loses data.)
 */
export const BRAND = {
  /** Product name shown in the wordmark, window title and installed-app name. */
  appName: 'TOM Worship',
  /** The parish the software belongs to. */
  orgName: 'RCCG Tabernacle of Mercy',
  /** Short line under the wordmark. */
  orgLine: 'RCCG · Tabernacle of Mercy',
  /** Shorter line for tight spaces (the seal already says RCCG). */
  orgShort: 'Tabernacle of Mercy',
  /** Colours sampled from the RCCG seal. */
  colors: { blue: '#29166f', green: '#0a8c3d', red: '#a72626' },
  assets: {
    seal: 'brand/seal.png', // full-colour seal on a white disc
    sealLarge: 'brand/seal-640.png', // for the projector logo screen
    mark: 'brand/seal-mark.png', // single-colour (white) seal for watermarks
  },
} as const;

export const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`;
