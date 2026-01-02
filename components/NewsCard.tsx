import React from 'react';
import { NewsItem } from '../types';

interface NewsCardProps {
  item: NewsItem;
  onPush: (item: NewsItem) => void;
  isPushing: boolean;
}

const NewsCard: React.FC<NewsCardProps> = ({ item, onPush, isPushing }) => {
  const getScoreColor = (score: number) => {
    if (score >= 8) return 'bg-red-500/20 text-red-400 border-red-500/50';
    if (score >= 5) return 'bg-orange-500/20 text-orange-400 border-orange-500/50';
    return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50';
  };

  const formatRelativeTime = (timestamp?: string) => {
    if (!timestamp) return '';
    try {
      const date = new Date(timestamp);
      if (isNaN(date.getTime())) return timestamp;
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffSec = Math.floor(diffMs / 1000);
      const diffMin = Math.floor(diffSec / 60);
      const diffHour = Math.floor(diffMin / 60);
      const diffDay = Math.floor(diffHour / 24);

      if (diffSec < 60) return '刚刚';
      if (diffMin < 60) return `${diffMin}分钟前`;
      if (diffHour < 24) return `${diffHour}小时前`;
      if (diffDay < 7) return `${diffDay}天前`;
      return date.toLocaleDateString('zh-CN');
    } catch (e) {
      return timestamp;
    }
  };

  const scoreClass = getScoreColor(item.impactScore);
  const isHighRisk = item.impactScore >= 8;

  return (
    <div className={`
      flex flex-col h-full
      bg-slate-800 border rounded-xl p-4 sm:p-5 
      transition-all duration-300 ease-out 
      hover:scale-[1.02] 
      group relative overflow-hidden
      ${isHighRisk 
        ? 'border-red-500/60 shadow-[0_0_15px_rgba(220,38,38,0.15)] hover:border-red-400 hover:shadow-[0_0_25px_rgba(220,38,38,0.3)]' 
        : 'border-slate-700 hover:border-blue-500/50 hover:shadow-lg hover:shadow-blue-500/10'}
    `}>
      
      {/* 1. Header Section: Score & Time */}
      <div className="flex flex-row justify-between items-start gap-3 mb-3">
        {/* Score Badge */}
        <div className="flex flex-wrap gap-2 items-center">
          <div className={`px-3 py-1 rounded-full text-xs font-bold border ${scoreClass} flex items-center gap-1`}>
            <span>影响分</span>
            <span className="text-lg">{item.impactScore}</span>
            <span className="text-[10px] text-opacity-70">/10</span>
          </div>
          
          {isHighRisk && (
            <div className="px-2 py-1 rounded bg-red-600 text-white text-xs font-bold flex items-center gap-1 animate-pulse shadow-lg shadow-red-500/40">
              <span className="hidden xs:inline">高风险</span>
              <span className="xs:hidden">!</span>
            </div>
          )}
        </div>
        
        {/* Timestamp */}
        <span className="text-xs text-slate-500 font-mono whitespace-nowrap pt-1 flex-shrink-0" title={item.timestamp}>
          {formatRelativeTime(item.timestamp)}
        </span>
      </div>

      {/* 2. Content Section */}
      <div className="flex flex-col gap-2 mb-4">
        <h3 className="text-lg font-bold text-slate-100 leading-snug group-hover:text-blue-400 transition-colors break-words">
          {item.title}
        </h3>
        <p className="text-sm text-slate-400 line-clamp-3 leading-relaxed">
          {item.summary}
        </p>
      </div>

      {/* Spacer to push footer to bottom */}
      <div className="flex-1"></div>

      {/* 3. Footer Section: Reasoning & Actions */}
      <div className="flex flex-col gap-4 mt-2">
        {/* AI Reasoning Box */}
        <div className="bg-slate-900/50 rounded-lg p-3 border border-slate-700/30">
          <p className="text-xs text-slate-300 italic leading-relaxed">
            <span className="font-semibold text-blue-400 not-italic mr-1">AI 分析:</span>
            {item.reasoning}
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-between pt-3 border-t border-slate-700/50 gap-2">
           {item.sourceUrl ? (
              <a 
                href={item.sourceUrl} 
                target="_blank" 
                rel="noreferrer"
                className="text-xs font-medium text-blue-400 hover:text-blue-300 hover:underline underline-offset-2 transition-all flex items-center gap-1 group/link truncate max-w-[50%]"
                title="点击阅读原文"
              >
                阅读原文 
                <svg className="w-3 h-3 transform group-hover/link:translate-x-0.5 group-hover/link:-translate-y-0.5 transition-transform flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"></path></svg>
              </a>
           ) : (
              <span className="text-xs text-slate-600 select-none">来源不可用</span>
           )}

          <button
            onClick={() => onPush(item)}
            disabled={isPushing}
            className={`
              flex-shrink-0
              text-xs font-medium flex items-center gap-1.5 px-3 py-1.5 rounded transition-all 
              disabled:opacity-50 disabled:cursor-not-allowed
              ${isHighRisk 
                ? 'bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-900/20' 
                : 'bg-slate-700 hover:bg-slate-600 text-white hover:shadow-lg hover:shadow-blue-900/20'}
            `}
          >
            {isPushing ? (
               <svg className="animate-spin h-3 w-3 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                 <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                 <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
               </svg>
            ) : (
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"></path></svg>
            )}
            推送到飞书
          </button>
        </div>
      </div>
    </div>
  );
};

export default NewsCard;