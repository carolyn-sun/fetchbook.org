// AUTO GENERATED. DO NOT EDIT.
export const LOGOS: Record<string, string> = {};

const ANDROID_ALIASES = [
  "hyperos", "miui", "coloros", "originos", "oxygenos", "flyme", 
  "magicos", "zui", "realme", "emui", "oneui", "lineageos", "cyngn", 
  "cyanogen", "funouch", "funtouch"
];

export const getLogoForOS = (...osList: (string | undefined)[]) => {
  const names = osList.filter(Boolean) as string[];
  if (names.length === 0) return LOGOS.debian || '';
  
  const sortedKeys = Object.keys(LOGOS).sort((a, b) => b.length - a.length);

  for (const os of names) {
    const lower = os.toLowerCase();
    
    // Exact match
    if (LOGOS[lower]) return LOGOS[lower];

    // Exact word boundary match
    for (const key of sortedKeys) {
      if (new RegExp(`\\b${key.replace(/[-\\/\\^$*+?.()|[\\]{}]/g, '\\$&')}\\b`).test(lower)) {
        return LOGOS[key];
      }
    }
    
    // Android variants fallback
    for (const alias of ANDROID_ALIASES) {
      if (lower.includes(alias)) return LOGOS.android || '';
    }
  }

  // Fuzzy fallback
  for (const os of names) {
    const lower = os.toLowerCase();
    for (const key of sortedKeys) {
      if (lower.includes(key)) return LOGOS[key];
    }
  }

  return LOGOS.debian || '';
};
