import { apiUrl } from './api';

function svgDataUri(bgStart, bgEnd, accent, iconPath, label) {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bgStart}"/>
          <stop offset="100%" stop-color="${bgEnd}"/>
        </linearGradient>
      </defs>
      <rect width="240" height="180" rx="16" fill="url(#g)"/>
      <circle cx="120" cy="78" r="44" fill="${accent}" opacity="0.16"/>
      <g transform="translate(88, 46)" fill="${accent}">
        ${iconPath}
      </g>
      <text x="120" y="148" text-anchor="middle" font-family="Poppins, Inter, sans-serif" font-size="14" font-weight="600" fill="${accent}">${label}</text>
    </svg>
  `.trim();
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

const VISUALS = {
  chicken: svgDataUri(
    '#FFF5F5', '#FDE8E8', '#A3080C',
    '<path d="M46 10c-8 0-15 5-18 12-2 5-1 11 2 15L14 53c-2 2-2 6 0 8s6 2 8 0l16-16c4 3 10 4 15 2 7-3 12-10 12-18 0-11-8-19-19-19zM11 50a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/>',
    'Fresh Chicken'
  ),
  country: svgDataUri(
    '#FEF9EE', '#FDEFD2', '#9A5B13',
    '<path d="M46 10c-8 0-15 5-18 12-2 5-1 11 2 15L14 53c-2 2-2 6 0 8s6 2 8 0l16-16c4 3 10 4 15 2 7-3 12-10 12-18 0-11-8-19-19-19z"/>',
    'Country Chicken'
  ),
  mutton: svgDataUri(
    '#FDF2F4', '#FCE4E8', '#780609',
    '<path d="M18 14c-6 0-10 4-10 10 0 3 1 6 3 8l18 18c2 2 5 3 8 3 6 0 10-4 10-10 0-3-1-6-3-8L26 17c-2-2-5-3-8-3zm28 2c-3 0-6 2-7 5l6 6c3-1 5-4 5-7 0-2-2-4-4-4z"/>',
    'Fresh Mutton'
  ),
  beef: svgDataUri(
    '#FAF0EE', '#F5DFDB', '#6E1414',
    '<path d="M12 20c0-6 8-10 20-10s20 4 20 12-6 18-16 24-24 2-24-12V20zm12 6a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/>',
    'Prime Beef'
  ),
  fish: svgDataUri(
    '#EFF8FF', '#DCEFFD', '#0369A1',
    '<path d="M58 32c-8-10-20-14-30-10-4 2-8 5-11 8L6 22v20l11-8c3 3 7 6 11 8 10 4 22 0 30-10zm-14-3a3 3 0 1 1 0 6 3 3 0 0 1 0-6z"/>',
    'Fresh Fish'
  ),
  seafood: svgDataUri(
    '#FFF4ED', '#FFE6D5', '#C2410C',
    '<path d="M44 12c-10 0-18 6-20 15-2 7 2 14 8 17l-8 8c-2 2-2 5 0 7s5 2 7 0l10-10c4 1 8 0 11-3 6-6 6-18-1-27-2-4-4-7-7-7z"/>',
    'Fresh Seafood'
  ),
  eggs: svgDataUri(
    '#FFFBEB', '#FEF3C7', '#B45309',
    '<path d="M32 6C21 6 14 23 14 37c0 11 8 19 18 19s18-8 18-19C50 23 43 6 32 6z"/>',
    'Farm Eggs'
  ),
  ready: svgDataUri(
    '#F0FDF4', '#DCFCE7', '#16803D',
    '<path d="M12 30h40v6c0 10-9 18-20 18s-20-8-20-18v-6zm6-10h28c2 0 4 2 4 4v2H14v-2c0-2 2-4 4-4z"/>',
    'Ready to Cook'
  )
};

export function fallbackImageFor(categoryName = '', itemName = '') {
  const text = `${categoryName} ${itemName}`.toLowerCase();
  if (text.includes('prawn') || text.includes('shrimp') || text.includes('crab') || text.includes('seafood')) {
    return VISUALS.seafood;
  }
  if (text.includes('fish') || text.includes('rohu') || text.includes('pomfret') || text.includes('salmon')) {
    return VISUALS.fish;
  }
  if (text.includes('egg')) {
    return VISUALS.eggs;
  }
  if (text.includes('mutton') || text.includes('goat') || text.includes('lamb') || text.includes('keema')) {
    return VISUALS.mutton;
  }
  if (text.includes('beef') || text.includes('steak')) {
    return VISUALS.beef;
  }
  if (text.includes('country')) {
    return VISUALS.country;
  }
  if (text.includes('ready') || text.includes('tikka') || text.includes('kebab') || text.includes('marinat')) {
    return VISUALS.ready;
  }
  return VISUALS.chicken;
}

/**
 * Resolves an image URL if present, otherwise returns the category-specific
 * fallback artwork (never a universal chicken image for unrelated categories).
 */
export function resolveEntityImage(imageUrl, categoryName = '', itemName = '') {
  if (!imageUrl || String(imageUrl).trim() === '') {
    return fallbackImageFor(categoryName, itemName);
  }
  return apiUrl(imageUrl);
}
