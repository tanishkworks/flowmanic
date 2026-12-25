import { isCareersMode } from '@/config/siteMode';
import { cachedJson, jsonError } from '@/lib/http';
import { toInt } from '@/lib/pagination';
import { getIntegrations } from '@/lib/repo';

/** GET /api/integrations?q=slack&category=Communication&page=1&pageSize=12 */
export async function GET(req: Request) {
  // Only the agency site has these
  if (isCareersMode()) return jsonError(404, 'Not found.');
  const sp = new URL(req.url).searchParams;
  const data = await getIntegrations({
    q: sp.get('q') ?? '',
    category: sp.get('category') ?? '',
    page: toInt(sp.get('page'), 1, 1, 500),
    pageSize: toInt(sp.get('pageSize'), 12, 1, 24),
  });
  return cachedJson(req, data, { sMaxAge: 300 });
}
