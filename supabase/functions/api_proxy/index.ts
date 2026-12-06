/**
 * KIIT SocietyDex — REST API Proxy Edge Function
 * Provides rate-limited, CORS-enabled, RESTful endpoints with structured error handling.
 */

import { createClient } from 'https://esm.sh';
import { ApiError, jsonResponse, withMiddleware } from '../_shared/middleware.ts';

function getSupabaseServerClient() {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseKey =
    Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !supabaseKey) {
    throw ApiError.internal(
      'Supabase environment variables are not configured on the server.',
      'SUPABASE_CONFIG_MISSING'
    );
  }

  return createClient(supabaseUrl, supabaseKey);
}

const handler = withMiddleware(
  async ({ req, url }) => {
    // Normalize route path after /api-proxy
    const cleanPath = url.pathname.replace(/^.*\/api-proxy/, '') || '/';
    const supabase = getSupabaseServerClient();

    // GET /api-proxy/health
    if (cleanPath === '/health') {
      return jsonResponse({
        ok: true,
        service: 'kiit-societydex-api-proxy',
        timestamp: new Date().toISOString(),
      });
    }

    // GET /api-proxy/societies or GET /api-proxy/societies/:id
    if (cleanPath === '/societies' || cleanPath.startsWith('/societies/')) {
      const segments = cleanPath.split('/').filter(Boolean);
      const societyId = segments[1];

      // Single society lookup: GET /api-proxy/societies/:id
      if (societyId) {
        if (!/^[a-zA-Z0-9_-]{1,64}$/.test(societyId)) {
          throw ApiError.badRequest(
            'Invalid society identifier format.',
            'INVALID_SOCIETY_ID'
          );
        }

        const { data, error } = await supabase
          .from('societies')
          .select('id, dex_number, name, domain, description, logo_url, recruitment_status, society_stats(*)')
          .eq('id', societyId)
          .maybeSingle();

        if (error) {
          throw ApiError.internal(
            'Failed to query society details from database.',
            'DB_QUERY_FAILED'
          );
        }

        if (!data) {
          throw ApiError.notFound(
            `Society with id '${societyId}' was not found.`,
            'SOCIETY_NOT_FOUND'
          );
        }

        return jsonResponse({ data });
      }

      // Paginated list lookup: GET /api-proxy/societies?domain=...&limit=...&offset=...
      const domain = url.searchParams.get('domain')?.trim() || null;
      const limitParam = Number(url.searchParams.get('limit') || '50');
      const offsetParam = Number(url.searchParams.get('offset') || '0');

      if (
        Number.isNaN(limitParam) ||
        limitParam < 1 ||
        limitParam > 100 ||
        Number.isNaN(offsetParam) ||
        offsetParam < 0
      ) {
        throw ApiError.badRequest(
          'Query parameters limit (1-100) and offset (>=0) must be valid integers.',
          'INVALID_PAGINATION_PARAMS'
        );
      }

      let query = supabase
        .from('societies')
        .select(
          'id, dex_number, name, domain, description, logo_url, recruitment_status, society_stats(*)',
          { count: 'exact' }
        )
        .order('dex_number', { ascending: true })
        .range(offsetParam, offsetParam + limitParam - 1);

      if (domain) {
        query = query.ilike('domain', domain);
      }

      const { data, error, count } = await query;

      if (error) {
        throw ApiError.internal(
          'Failed to fetch societies from database.',
          'DB_QUERY_FAILED'
        );
      }

      return jsonResponse({
        data: data ?? [],
        meta: {
          total: count ?? 0,
          limit: limitParam,
          offset: offsetParam,
        },
      });
    }

    // GET /api-proxy/search?q=...&domain=...
    if (cleanPath === '/search') {
      const keyword = url.searchParams.get('q')?.trim() || '';
      const domainFilter = url.searchParams.get('domain')?.trim() || null;

      if (!keyword) {
        throw ApiError.badRequest(
          'Search query parameter "q" is required.',
          'MISSING_SEARCH_QUERY'
        );
      }

      if (keyword.length > 100) {
        throw ApiError.badRequest(
          'Search query parameter "q" cannot exceed 100 characters.',
          'SEARCH_QUERY_TOO_LONG'
        );
      }

      const { data, error } = await supabase.rpc('search_societies', {
        keyword,
        domain_filter: domainFilter,
      });

      if (error) {
        throw ApiError.internal(
          'Search RPC execution failed.',
          'SEARCH_RPC_FAILED'
        );
      }

      return jsonResponse({
        data: Array.isArray(data) ? data : [],
        meta: {
          query: keyword,
          domain: domainFilter,
          count: Array.isArray(data) ? data.length : 0,
        },
      });
    }

    throw ApiError.notFound(
      `Endpoint '${req.method} ${cleanPath}' does not exist.`,
      'ROUTE_NOT_FOUND'
    );
  },
  {
    allowedMethods: ['GET', 'OPTIONS'],
    rateLimit: { windowMs: 60_000, maxRequests: 60 },
  }
);

Deno.serve(handler);
