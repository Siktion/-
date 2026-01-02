
export interface NewsItem {
  title: string;
  summary: string;
  impactScore: number; // 1-10
  reasoning: string;
  sourceUrl?: string;
  timestamp?: string;
}

export interface AppSettings {
  feishuWebhookUrl: string;
  scoreThreshold: number; // Only push if score >= this value
  autoRefresh: boolean;
  autoRefreshInterval: number; // Interval in milliseconds
  timeRangeHours: number; // 6, 12, 24
  maxNewsItems: number;
  minDisplayScore: number; // Default UI filter
  apiBaseUrl?: string; // Optional custom base URL for proxying
  rssUrl?: string; // New: Custom RSS Feed URL
  useRssSource: boolean; // New: Toggle to use RSS instead of Google Search
}

export enum LoadingState {
  IDLE = 'IDLE',
  SEARCHING = 'SEARCHING', // Searching web
  ANALYZING = 'ANALYZING', // Grading impact
  PUSHING = 'PUSHING',     // Sending to Feishu
  COMPLETED = 'COMPLETED',
  ERROR = 'ERROR'
}

export interface AnalysisResponse {
  news: NewsItem[];
}