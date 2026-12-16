// Photo hosts that block being shown on other sites, so /api/img loads them. Others are shown directly.
export const IMAGE_HOSTS = [/(^|\.)fbcdn\.net$/i, /(^|\.)facebook\.com$/i, /(^|\.)ebayimg\.com$/i, /(^|\.)media-amazon\.com$/i, /(^|\.)ssl-images-amazon\.com$/i, /^recifmljuygjnq8v\.public\.blob\.vercel-storage\.com$/i];
export const needsProxy = (u) => { try { return IMAGE_HOSTS.some((r) => r.test(new URL(u).hostname)); } catch (e) { return false; } };
