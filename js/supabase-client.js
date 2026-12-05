/**
 * KIIT SOCIETYDEX — SUPABASE & POSTGRESQL API LAYER
 * Maintained by the Fullstack Engineering Team
 * Provides live PostgreSQL data fetching with automatic fallback to data.js
 */

const SUPABASE_CONFIG = {
  url: window.SUPABASE_URL || 'https://your-project.supabase.co',
  anonKey: window.SUPABASE_ANON_KEY || 'your-anon-key'
};

let supabaseClient = null;

if (typeof supabase !== 'undefined' && SUPABASE_CONFIG.url !== 'https://your-project.supabase.co') {
  try {
    supabaseClient = supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);
    console.log('✓ Supabase Client Initialized with live PostgreSQL connection.');
  } catch (err) {
    console.warn('! Supabase initialization skipped, using local data.js dataset:', err.message);
  }
}

/**
 * Fetch all societies from PostgreSQL (with fallback to data.js)
 */
async function getSocieties() {
  if (supabaseClient) {
    try {
      const { data, error } = await supabaseClient
        .from('societies')
        .select('*, society_stats(*)');
      if (!error && data && data.length > 0) {
        return data;
      }
    } catch (e) {
      console.warn('Fallback to local data.js:', e);
    }
  }
  return typeof SOCIETY_DATA !== 'undefined' ? SOCIETY_DATA : [];
}

/**
 * Fetch single society by Dex ID
 */
async function getSocietyById(id) {
  const all = await getSocieties();
  return all.find(s => s.id === id || s.dexNumber === `#${id}`) || all[0];
}

/**
 * Search societies through the PostgreSQL search_societies RPC.
 * Uses the bundled dataset when Supabase is not configured or the RPC fails.
 */
async function searchSocieties(keyword, domainFilter = null) {
  const query = typeof keyword === 'string' ? keyword.trim() : '';
  if (!query) return [];
  const requestedDomain = typeof domainFilter === 'string' ? domainFilter.trim() : '';

  if (supabaseClient) {
    try {
      const { data, error } = await supabaseClient.rpc('search_societies', {
        keyword: query,
        domain_filter: requestedDomain || null
      });
      if (!error && Array.isArray(data)) return data;
      if (error) console.warn('Society search RPC failed; using local data:', error.message);
    } catch (e) {
      console.warn('Society search RPC failed; using local data:', e);
    }
  }

  const terms = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const societies = typeof SOCIETY_DATA !== 'undefined' ? SOCIETY_DATA : [];
  return societies.filter(society => {
    const domain = society.domain || '';
    if (requestedDomain && domain.toLocaleLowerCase() !== requestedDomain.toLocaleLowerCase()) return false;
    const searchableText = [society.name, society.description, domain, society.dexNumber, society.dex_number]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase();
    return terms.every(term => searchableText.includes(term));
  });
}

window.SocietyDexAPI = {
  getSocieties,
  getSocietyById,
  searchSocieties
};
