import React, { useState, useEffect, useCallback } from 'react';
import { fetchAndAnalyzeNews } from './services/geminiService';
import { pushToFeishu } from './services/feishuService';
import { NewsItem, AppSettings, LoadingState } from './types';
import SettingsModal from './components/SettingsModal';
import NewsCard from './components/NewsCard';

const STORAGE_KEY = 'marketsentry_settings';
const HISTORY_KEY = 'marketsentry_history';
const ITEMS_PER_PAGE = 9; // Number of items to show initially and per "Load More" click

const DEFAULT_SETTINGS: AppSettings = {
  feishuWebhookUrl: '',
  scoreThreshold: 7,
  autoRefresh: false,
  autoRefreshInterval: 3600000, // Default 1 hour (in ms)
  timeRangeHours: 24,
  maxNewsItems: 10,
  minDisplayScore: 1,
  apiBaseUrl: '',
  rssUrl: '',
  useRssSource: false
};

function App() {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [history, setHistory] = useState<NewsItem[]>([]);
  const [activeTab, setActiveTab] = useState<'live' | 'history'>('live');
  const [loadingState, setLoadingState] = useState<LoadingState>(LoadingState.IDLE);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState<{[key: number]: boolean}>({}); // Track pushing state by index
  const [notification, setNotification] = useState<{
    message: string; 
    type: 'success' | 'error' | 'info';
    action?: { label: string; onClick: () => void };
  } | null>(null);
  const [lastErrorMessage, setLastErrorMessage] = useState<string>('');
  const [chartLoading, setChartLoading] = useState(false);
  
  // Pagination State for Live View
  const [visibleCount, setVisibleCount] = useState<number>(ITEMS_PER_PAGE);

  // Filter & Sort State
  const [minScoreFilter, setMinScoreFilter] = useState<number>(1);
  const [sortBy, setSortBy] = useState<'scoreDesc' | 'scoreAsc' | 'default'>('scoreDesc');

  // Load settings and history on mount
  useEffect(() => {
    const savedSettings = localStorage.getItem(STORAGE_KEY);
    if (savedSettings) {
      try {
        const parsed = JSON.parse(savedSettings);
        const mergedSettings = { ...DEFAULT_SETTINGS, ...parsed };
        setSettings(mergedSettings);
        // Sync filter with saved preference
        if (mergedSettings.minDisplayScore) {
          setMinScoreFilter(mergedSettings.minDisplayScore);
        }
      } catch (e) {
        console.error("Failed to parse settings", e);
      }
    }

    const savedHistory = localStorage.getItem(HISTORY_KEY);
    if (savedHistory) {
      try {
        setHistory(JSON.parse(savedHistory));
      } catch (e) {
        console.error("Failed to parse history", e);
      }
    }
  }, []);

  // Simulate chart loading when switching to history tab
  useEffect(() => {
    if (activeTab === 'history') {
      setChartLoading(true);
      const timer = setTimeout(() => {
        setChartLoading(false);
      }, 500); // 500ms delay for visual smoothness
      return () => clearTimeout(timer);
    } else {
      // Reset visible count when switching back to live
      setVisibleCount(ITEMS_PER_PAGE);
    }
  }, [activeTab]);

  const saveSettings = (newSettings: AppSettings) => {
    setSettings(newSettings);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(newSettings));
    // Also update current view filter if user changed the default in settings
    setMinScoreFilter(newSettings.minDisplayScore);
    setIsSettingsOpen(false);
    showNotification('设置保存成功', 'success');
  };

  const clearHistory = () => {
    if (window.confirm('确定要清除所有历史数据吗？')) {
      setHistory([]);
      localStorage.removeItem(HISTORY_KEY);
      showNotification('历史记录已清除', 'info');
    }
  };

  const showNotification = (
    message: string, 
    type: 'success' | 'error' | 'info', 
    action?: { label: string; onClick: () => void }
  ) => {
    setNotification({ message, type, action });
    setTimeout(() => setNotification(null), action ? 6000 : 4000);
  };

  const runAnalysis = useCallback(async () => {
    // Avoid running if already in progress
    if (loadingState === LoadingState.SEARCHING || loadingState === LoadingState.ANALYZING) {
      return;
    }

    setLoadingState(LoadingState.SEARCHING);
    setLastErrorMessage('');
    setActiveTab('live'); // Switch to live view when starting
    try {
      // Pass settings including base URL
      const newsItems = await fetchAndAnalyzeNews({
        timeRangeHours: settings.timeRangeHours,
        maxItems: settings.maxNewsItems,
        apiBaseUrl: settings.apiBaseUrl,
        rssUrl: settings.rssUrl,
        useRssSource: settings.useRssSource
      });

      setLoadingState(LoadingState.ANALYZING); 
      
      // Update Date to be fuller for history context
      const fullTimestamp = new Date().toLocaleString('zh-CN');
      const itemsWithFullDate = newsItems.map(item => ({ ...item, timestamp: fullTimestamp }));

      setNews(itemsWithFullDate);
      setLastUpdated(new Date().toLocaleTimeString('zh-CN'));
      setVisibleCount(ITEMS_PER_PAGE); // Reset pagination on new data
      setLoadingState(LoadingState.COMPLETED);

      // Save to History
      setHistory(prevHistory => {
        // Prepend new items, limit to 100
        const updated = [...itemsWithFullDate, ...prevHistory].slice(0, 100);
        localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
        return updated;
      });

      // Auto-push logic
      if (settings.feishuWebhookUrl) {
        let pushedCount = 0;
        for (const item of itemsWithFullDate) {
           if (item.impactScore >= settings.scoreThreshold) {
              pushToFeishu(settings.feishuWebhookUrl, item).catch(e => console.warn("Auto-push failed", e));
              pushedCount++;
           }
        }
        if (pushedCount > 0) {
           showNotification(`已自动推送 ${pushedCount} 条高重要性警报`, 'success');
        }
      }

    } catch (error: any) {
      console.error(error);
      setLoadingState(LoadingState.ERROR);
      const isNetworkError = error.message && (error.message.includes('Rpc failed') || error.message.includes('Failed to fetch'));
      const errorMsg = isNetworkError 
        ? '网络连接失败。请在设置中配置代理 URL (API Base URL)。' 
        : (error.message || '未知错误');
        
      setLastErrorMessage(errorMsg);
      showNotification(errorMsg, 'error', { label: '重试', onClick: () => runAnalysis() });
    }
  }, [settings, loadingState]);

  // Auto-Refresh Logic
  useEffect(() => {
    // Use ReturnType<typeof setInterval> to be compatible with both Node and Browser environments
    let intervalId: ReturnType<typeof setInterval> | null = null;

    if (settings.autoRefresh && settings.autoRefreshInterval > 0) {
      console.log(`Auto-refresh enabled. Next scan in ${settings.autoRefreshInterval / 60000} minutes.`);
      intervalId = setInterval(() => {
        console.log("Auto-refresh triggered");
        runAnalysis();
      }, settings.autoRefreshInterval);
    }

    // Cleanup on unmount or when settings change
    return () => {
      if (intervalId) {
        clearInterval(intervalId);
      }
    };
  }, [settings.autoRefresh, settings.autoRefreshInterval, runAnalysis]);

  const handlePush = async (item: NewsItem, index: number) => {
    if (!settings.feishuWebhookUrl) {
      setIsSettingsOpen(true);
      showNotification('请先配置飞书 Webhook URL', 'info');
      return;
    }

    // Use a unique key for push status to avoid conflicts between live/history indices
    const statusKey = activeTab === 'live' ? index : index + 10000;

    setPushStatus(prev => ({ ...prev, [statusKey]: true }));
    try {
      await pushToFeishu(settings.feishuWebhookUrl, item);
      showNotification('警报已发送至飞书！', 'success');
    } catch (error) {
      console.error(error);
      showNotification('网络请求失败 (可能是 CORS 问题)。请确保环境允许或使用代理。', 'error');
    } finally {
      setPushStatus(prev => ({ ...prev, [statusKey]: false }));
    }
  };

  // Helper for Chart
  const getRecentHistoryStats = () => {
    if (history.length < 5) return null;
    const recent5 = history.slice(0, 5).reverse(); // Get latest 5, reverse to show chronological order (old -> new)
    const avgScore = (recent5.reduce((acc, item) => acc + item.impactScore, 0) / 5).toFixed(1);
    return { recent5, avgScore };
  };

  const historyStats = activeTab === 'history' ? getRecentHistoryStats() : null;
  
  // Filtering and Sorting Logic
  const rawList = activeTab === 'live' ? news : history;
  
  const displayList = React.useMemo(() => {
    let processed = [...rawList];

    // Filter
    if (minScoreFilter > 1) {
      processed = processed.filter(item => item.impactScore >= minScoreFilter);
    }

    // Sort
    if (sortBy === 'scoreDesc') {
      processed.sort((a, b) => b.impactScore - a.impactScore);
    } else if (sortBy === 'scoreAsc') {
      processed.sort((a, b) => a.impactScore - b.impactScore);
    }
    // 'default' implies preservation of order (which is usually time/relevance based for Live/History)
    
    return processed;
  }, [rawList, minScoreFilter, sortBy]);

  // Apply pagination only for Live tab
  const paginatedList = activeTab === 'live' 
    ? displayList.slice(0, visibleCount)
    : displayList;

  const showMoreButtonVisible = activeTab === 'live' && displayList.length > visibleCount;

  const handleExportCSV = () => {
    if (displayList.length === 0) {
        showNotification('没有可导出的数据', 'info');
        return;
    }

    // CSV Header
    const headers = ['时间', '标题', '影响分', '摘要', 'AI分析', '原文链接'];
    
    // CSV Rows
    const rows = displayList.map(item => {
        // Escape quotes by doubling them
        const escape = (text: string | undefined) => `"${(text || '').replace(/"/g, '""')}"`;
        
        return [
            escape(item.timestamp),
            escape(item.title),
            item.impactScore,
            escape(item.summary),
            escape(item.reasoning),
            escape(item.sourceUrl)
        ].join(',');
    });

    // Add BOM for Excel compatibility with UTF-8
    const csvContent = "\uFEFF" + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `MarketSentry_Export_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    showNotification('CSV 导出成功', 'success');
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-200 font-sans selection:bg-blue-500 selection:text-white">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-slate-900/80 backdrop-blur-md border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center shadow-lg shadow-blue-500/20">
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"></path></svg>
            </div>
            <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-emerald-400">
              MarketSentry AI
            </h1>
          </div>
          
          <div className="flex items-center gap-4">
             {lastUpdated && activeTab === 'live' && (
               <div className="flex flex-col items-end">
                 <span className="text-xs text-slate-500 hidden sm:block">更新于: {lastUpdated}</span>
                 <span className="text-[10px] text-blue-500 hidden sm:block font-medium">
                    范围: {settings.timeRangeHours}h | 数量: {settings.maxNewsItems}
                 </span>
               </div>
             )}
            <button
              onClick={() => setIsSettingsOpen(true)}
              className="p-2 text-slate-400 hover:text-white transition-colors"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* Controls */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
          <div>
            <h2 className="text-2xl font-bold text-white">全球市场影响分析</h2>
            <p className="text-slate-400 mt-1">
              {settings.useRssSource 
                ? <span className="text-orange-400 flex items-center gap-1"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 5c7.18 0 13 5.82 13 13M6 11a7 7 0 017 7m-6 0a1 1 0 11-2 0 1 1 0 012 0z"></path></svg> 来源: RSS 订阅源</span> 
                : <span className="flex items-center gap-1"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9"></path></svg> 来源: Google 全网搜索</span>
              }
            </p>
          </div>
          
          <div className="flex items-center gap-3">
             {settings.autoRefresh && (
               <div className="flex items-center gap-2 px-3 py-1 bg-blue-900/30 border border-blue-500/30 rounded-full text-blue-300 text-xs animate-pulse">
                 <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                 <span>自动刷新: {settings.autoRefreshInterval / 60000}分钟</span>
               </div>
             )}
            <button
              onClick={runAnalysis}
              disabled={loadingState !== LoadingState.IDLE && loadingState !== LoadingState.COMPLETED && loadingState !== LoadingState.ERROR}
              className={`
                flex items-center gap-2 px-6 py-3 rounded-lg font-bold text-white shadow-lg transition-all
                ${loadingState === LoadingState.SEARCHING || loadingState === LoadingState.ANALYZING
                  ? 'bg-slate-700 cursor-wait' 
                  : settings.useRssSource 
                      ? 'bg-orange-600 hover:bg-orange-500 shadow-orange-500/20 hover:shadow-orange-500/40'
                      : 'bg-blue-600 hover:bg-blue-500 shadow-blue-500/20 hover:shadow-blue-500/40'}
              `}
            >
              {loadingState === LoadingState.SEARCHING || loadingState === LoadingState.ANALYZING ? (
                 <>
                   <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                     <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                     <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                   </svg>
                   {settings.useRssSource ? '正在解析 RSS...' : '正在分析全网...'}
                 </>
              ) : (
                 <>
                   {settings.useRssSource 
                      ? <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 5c7.18 0 13 5.82 13 13M6 11a7 7 0 017 7m-6 0a1 1 0 11-2 0 1 1 0 012 0z"></path></svg> 
                      : <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path></svg>
                   }
                   {settings.useRssSource ? '分析 RSS 源' : '立即扫描市场'}
                 </>
              )}
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="inline-flex bg-slate-800 p-1 rounded-lg self-start">
            <button
              onClick={() => setActiveTab('live')}
              className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${
                activeTab === 'live' 
                  ? 'bg-slate-700 text-white shadow-sm' 
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              实时分析
            </button>
            <button
              onClick={() => setActiveTab('history')}
              className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${
                activeTab === 'history' 
                  ? 'bg-slate-700 text-white shadow-sm' 
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              历史记录 ({history.length})
            </button>
          </div>
          
          {/* Filter & Sort Controls */}
          {activeTab === 'live' && news.length > 0 && (
            <div className="flex flex-wrap items-center gap-4 bg-slate-800/50 px-4 py-2 rounded-lg border border-slate-700/50">
               <div className="flex items-center gap-2">
                 <span className="text-xs font-medium text-slate-400">最低影响分:</span>
                 <input 
                   type="range" 
                   min="1" 
                   max="10" 
                   value={minScoreFilter} 
                   onChange={(e) => setMinScoreFilter(parseInt(e.target.value))}
                   className="w-24 h-1.5 bg-slate-600 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                 />
                 <span className={`text-xs font-bold w-4 ${minScoreFilter >= 7 ? 'text-red-400' : 'text-slate-300'}`}>{minScoreFilter}</span>
               </div>
               
               <div className="w-px h-4 bg-slate-700 mx-1 hidden sm:block"></div>

               <div className="flex items-center gap-2">
                 <span className="text-xs font-medium text-slate-400">排序:</span>
                 <select 
                   value={sortBy} 
                   onChange={(e) => setSortBy(e.target.value as any)}
                   className="bg-slate-900 border border-slate-600 text-slate-200 text-xs rounded px-2 py-1 focus:outline-none focus:border-blue-500"
                 >
                   <option value="scoreDesc">影响分 (高→低)</option>
                   <option value="scoreAsc">影响分 (低→高)</option>
                   <option value="default">默认 (时间/相关性)</option>
                 </select>
               </div>
            </div>
          )}

          {activeTab === 'history' && history.length > 0 && (
            <div className="flex items-center gap-3 self-end sm:self-auto">
                <button 
                  onClick={handleExportCSV}
                  className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1"
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path></svg>
                  导出CSV
                </button>
                <div className="w-px h-3 bg-slate-700"></div>
                <button 
                  onClick={clearHistory}
                  className="text-xs text-red-400 hover:text-red-300 flex items-center gap-1"
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                  清除历史
                </button>
            </div>
          )}
        </div>

        {/* Stats Chart for History */}
        {activeTab === 'history' && historyStats && (
          <div className="mb-8 p-6 bg-slate-800/50 border border-slate-700 rounded-xl animate-fade-in">
             <div className="flex flex-col md:flex-row gap-8 items-center">
                <div className="flex-1 w-full">
                   <h3 className="text-sm font-bold text-slate-300 mb-4 flex items-center gap-2">
                     <svg className="w-4 h-4 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"></path></svg>
                     近期趋势 (最新5条)
                   </h3>
                   <div className="flex items-end justify-between h-32 w-full gap-2 min-h-[8rem] relative">
                     {chartLoading ? (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <svg className="animate-spin h-8 w-8 text-blue-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                          </svg>
                        </div>
                     ) : (
                       historyStats.recent5.map((item, i) => {
                         const height = `${Math.max(item.impactScore * 10, 10)}%`;
                         let barColor = 'bg-emerald-500';
                         if (item.impactScore >= 8) barColor = 'bg-red-500';
                         else if (item.impactScore >= 5) barColor = 'bg-orange-500';
                         
                         return (
                           <div key={i} className="flex flex-col items-center justify-end h-full w-full group relative">
                             {/* Tooltip */}
                             <div className="absolute bottom-full mb-2 w-40 p-2 bg-slate-800 border border-slate-600 rounded shadow-xl opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none z-10 flex flex-col items-center text-center">
                               <div className="text-xs text-white font-medium mb-1 line-clamp-3 leading-tight">{item.title}</div>
                               <div className={`text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 ${item.impactScore >= 8 ? 'text-red-400' : item.impactScore >= 5 ? 'text-orange-400' : 'text-emerald-400'}`}>
                                 影响分: {item.impactScore}
                               </div>
                               {/* Arrow */}
                               <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-slate-800 border-b border-r border-slate-600 rotate-45"></div>
                             </div>

                             <div className="text-xs font-bold text-slate-300 mb-1">{item.impactScore}</div>
                             <div className={`w-full max-w-[40px] rounded-t-sm ${barColor} transition-all duration-500 hover:opacity-80`} style={{ height }}></div>
                             <div className="mt-2 text-[10px] text-slate-500 truncate w-full text-center px-1">
                               {item.title.substring(0, 6)}...
                             </div>
                           </div>
                         );
                       })
                     )}
                   </div>
                </div>
                
                <div className="w-full md:w-auto flex flex-col items-center justify-center p-6 bg-slate-900/50 rounded-lg border border-slate-700/50">
                   <div className="text-sm text-slate-400 mb-1">平均影响评分</div>
                   <div className={`text-4xl font-black ${
                     parseFloat(historyStats.avgScore) >= 7 ? 'text-red-500' : 
                     parseFloat(historyStats.avgScore) >= 5 ? 'text-orange-400' : 'text-emerald-400'
                   }`}>
                     {historyStats.avgScore}
                   </div>
                   <div className="text-xs text-slate-500 mt-2">基于最近5条记录</div>
                </div>
             </div>
          </div>
        )}

        {/* Status/Error Messages */}
        {loadingState === LoadingState.ERROR && activeTab === 'live' && (
           <div className="bg-red-500/10 border border-red-500/50 text-red-200 p-4 rounded-lg mb-8 flex items-center justify-between gap-3">
             <div className="flex items-center gap-3">
                <svg className="w-6 h-6 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                <div>
                  <p className="font-bold">分析失败</p>
                  <p className="text-sm opacity-80">{lastErrorMessage || "无法获取或分析新闻。请检查 .env 中的 Gemini API Key。"}</p>
                </div>
             </div>
             <button 
               onClick={runAnalysis}
               className="px-4 py-2 bg-red-600/20 hover:bg-red-600/40 border border-red-500/50 rounded text-sm font-medium transition-colors text-red-200 whitespace-nowrap"
             >
               重试
             </button>
           </div>
        )}

        {/* Empty State - Live */}
        {activeTab === 'live' && displayList.length === 0 && loadingState !== LoadingState.SEARCHING && loadingState !== LoadingState.ANALYZING && loadingState !== LoadingState.ERROR && (
          <div className="text-center py-20 bg-slate-800/30 rounded-2xl border border-slate-800 border-dashed animate-fade-in">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-slate-800 mb-4">
              <svg className="w-8 h-8 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z"></path></svg>
            </div>
            <h3 className="text-lg font-medium text-slate-300">暂无市场数据</h3>
            <p className="text-slate-500 max-w-sm mx-auto mt-2">点击“立即扫描市场”以获取最新全球财经新闻及 AI 影响分析。</p>
          </div>
        )}
        
        {/* Empty State - Filtered Live (When data exists but filter hides it) */}
        {activeTab === 'live' && news.length > 0 && displayList.length === 0 && (
          <div className="text-center py-12 bg-slate-800/30 rounded-xl border border-slate-700 border-dashed">
            <p className="text-slate-400">没有符合当前筛选条件的条目。</p>
            <button onClick={() => setMinScoreFilter(1)} className="text-blue-400 text-sm mt-2 hover:underline">重置筛选</button>
          </div>
        )}

        {/* Empty State - History */}
        {activeTab === 'history' && displayList.length === 0 && (
          <div className="text-center py-20 bg-slate-800/30 rounded-2xl border border-slate-800 border-dashed animate-fade-in">
             <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-slate-800 mb-4">
                <svg className="w-8 h-8 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
             </div>
             <h3 className="text-lg font-medium text-slate-300">暂无历史记录</h3>
             <p className="text-slate-500 max-w-sm mx-auto mt-2">过往的分析结果将自动保存至此处。</p>
          </div>
        )}

        {/* News Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {paginatedList.map((item, index) => {
             // Create unique key: index is unstable for prepended list, but okay for this simple display. 
             // Ideally we'd have IDs. We combine index + tab to ensure keys change when switching views if needed.
             const key = activeTab + index + sortBy + minScoreFilter;
             const pushKey = activeTab === 'live' ? index : index + 10000;
             return (
              <NewsCard 
                key={key} 
                item={item} 
                onPush={(i) => handlePush(i, index)} 
                isPushing={!!pushStatus[pushKey]}
              />
            );
          })}
        </div>

        {/* Load More Button */}
        {showMoreButtonVisible && (
           <div className="mt-8 flex justify-center animate-fade-in">
             <button 
               onClick={() => setVisibleCount(prev => prev + ITEMS_PER_PAGE)}
               className="group flex items-center gap-2 px-6 py-2.5 bg-slate-800 border border-slate-700 rounded-full text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-700 hover:border-slate-600 transition-all shadow-lg hover:shadow-blue-500/10"
             >
               <span>显示更多</span>
               <span className="bg-slate-700 group-hover:bg-slate-600 px-2 py-0.5 rounded-full text-xs text-slate-400 group-hover:text-slate-200">
                 {displayList.length - visibleCount}
               </span>
               <svg className="w-4 h-4 text-slate-500 group-hover:text-blue-400 group-hover:translate-y-0.5 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
             </button>
           </div>
        )}
      </main>

      {/* Settings Modal */}
      <SettingsModal 
        isOpen={isSettingsOpen} 
        onClose={() => setIsSettingsOpen(false)} 
        settings={settings} 
        onSave={saveSettings} 
      />

      {/* Notification Toast */}
      {notification && (
        <div className={`fixed bottom-8 right-8 px-6 py-3 rounded-lg shadow-2xl flex items-center gap-3 z-50 animate-bounce-short
          ${notification.type === 'success' ? 'bg-emerald-600 text-white' : 
            notification.type === 'error' ? 'bg-red-600 text-white' : 'bg-blue-600 text-white'}`}>
           {notification.type === 'success' && <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"></path></svg>}
           {notification.type === 'error' && <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>}
           <span className="font-medium">{notification.message}</span>
           {notification.action && (
             <button
               onClick={(e) => {
                 e.stopPropagation();
                 if (notification.action) notification.action.onClick();
                 setNotification(null);
               }}
               className="ml-2 px-3 py-1 bg-white/20 hover:bg-white/30 rounded text-xs font-bold transition-colors border border-white/20"
             >
               {notification.action.label}
             </button>
           )}
        </div>
      )}
    </div>
  );
}

export default App;