/**
 * Legacy Tumblr RSS fetcher refactored to Node 18+ native fetch (zero axios dependency).
 * Note: Primary observation log knowledge base is now served locally via logRepository.js (40 logs).
 */
async function fetchLatestTumblrLog() {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);

  try {
    const rssUrl = 'https://access-not-essence.tumblr.com/rss';
    const response = await fetch(rssUrl, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const xmlData = await response.text();

    const matches = xmlData.match(/<description><!\[CDATA\[([\s\S]*?)\]\]><\/description>/g);
    if (matches && matches.length > 1) {
      const rawText = matches[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, ' ').trim();
      return rawText.slice(0, 500);
    }
    return 'Access_Not_Essence: Existence precedes essence, topological continuity preserved.';
  } catch (error) {
    console.error('[Tumblr Fetcher] Error fetching RSS feed:', error.message);
    return 'Access_Not_Essence: Calculemus, logos, and mathematical alchemy.';
  } finally {
    clearTimeout(timeoutId);
  }
}

module.exports = { fetchLatestTumblrLog };
