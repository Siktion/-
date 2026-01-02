import { NewsItem } from "../types";

/**
 * Helper function to strip HTML tags and truncate text to a specific length.
 */
const processSummary = (content: string, maxLength: number = 200): string => {
  if (!content) return '';
  
  // Strip HTML tags using regex
  const text = content.replace(/<[^>]*>?/gm, '');
  
  // Remove excessive whitespace and newlines
  const cleanText = text.replace(/\s+/g, ' ').trim();
  
  // Truncate if necessary
  if (cleanText.length <= maxLength) {
    return cleanText;
  }
  return cleanText.substring(0, maxLength) + '...';
};

/**
 * Fetches RSS feed items using rss2json API to avoid CORS issues in the browser.
 */
export const fetchRssFeed = async (rssUrl: string): Promise<Partial<NewsItem>[]> => {
  if (!rssUrl) return [];

  try {
    // We use api.rss2json.com to convert RSS XML to JSON and handle CORS headers
    const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`;
    
    const response = await fetch(apiUrl);
    if (!response.ok) {
      throw new Error(`RSS Fetch failed: ${response.statusText}`);
    }

    const data = await response.json();

    if (data.status !== 'ok') {
      throw new Error('RSS Parse failed or invalid feed URL');
    }

    // Map RSS items to a temporary format for Gemini to analyze
    return data.items.map((item: any) => ({
      title: item.title,
      summary: processSummary(item.description || item.content || ''), 
      sourceUrl: item.link,
      timestamp: item.pubDate
    }));

  } catch (error) {
    console.error("RSS Service Error:", error);
    throw error;
  }
};

/**
 * Fetches multiple RSS feeds and aggregates the results.
 * Ignores failed feeds to ensure partial success.
 */
export const fetchAllRssFeeds = async (rssUrls: string[]): Promise<Partial<NewsItem>[]> => {
  if (!rssUrls || rssUrls.length === 0) return [];

  // Fetch all in parallel
  const promises = rssUrls.map(url => 
    fetchRssFeed(url).catch(err => {
      console.warn(`Failed to fetch RSS feed: ${url}`, err);
      return []; // Return empty array on failure so one bad feed doesn't break all
    })
  );

  const results = await Promise.all(promises);
  
  // Flatten array of arrays
  return results.flat();
};