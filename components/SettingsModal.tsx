import React, { useState, useEffect } from 'react';
import { AppSettings } from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSave: (settings: AppSettings) => void;
}

const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose, settings, onSave }) => {
  const [localSettings, setLocalSettings] = useState<AppSettings>(settings);
  const [rssList, setRssList] = useState<string[]>([]);
  const [rssError, setRssError] = useState<string>('');
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  useEffect(() => {
    setLocalSettings(settings);
    setRssError('');
    // Initialize RSS list from newline-separated string
    if (settings.rssUrl) {
      const list = settings.rssUrl.split(/[\n\r]+/).map(u => u.trim()).filter(u => u.length > 0);
      setRssList(list.length > 0 ? list : ['']);
    } else {
      setRssList(['']);
    }
  }, [settings, isOpen]);

  if (!isOpen) return null;

  const isValidUrl = (url: string) => {
    if (!url) return true; // Empty is considered "neutral" until save (will be filtered)
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch (e) {
      return false;
    }
  };

  const handleRssChange = (index: number, value: string) => {
    const newList = [...rssList];
    newList[index] = value;
    setRssList(newList);
    setRssError(''); // Clear global error on edit
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>, index: number) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData('text');
    if (!pastedData) return;

    // Split by newlines or spaces if multiple URLs are pasted
    const urls = pastedData.split(/[\n\r\s]+/).map(u => u.trim()).filter(u => u.length > 0);
    
    if (urls.length === 0) return;

    const newList = [...rssList];
    // Replace current input value with the first URL
    newList[index] = urls[0];
    
    // Insert remaining URLs as new items
    if (urls.length > 1) {
       newList.splice(index + 1, 0, ...urls.slice(1));
    }
    
    setRssList(newList);
    setRssError('');
  };

  const addRssItem = () => {
    setRssList([...rssList, '']);
  };

  const removeRssItem = (index: number) => {
    const newList = rssList.filter((_, i) => i !== index);
    setRssList(newList.length > 0 ? newList : ['']); // Keep at least one empty input
  };

  // Drag and Drop Handlers
  const handleDragStart = (e: React.DragEvent<HTMLDivElement>, index: number) => {
    setDraggedIndex(index);
    // Set drag effect
    e.dataTransfer.effectAllowed = "move";
    // Optional: Make the ghost image transparent or custom if needed, default usually works
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>, index: number) => {
    e.preventDefault(); // Necessary to allow dropping
    
    if (draggedIndex === null) return;
    if (draggedIndex === index) return;

    // Perform the swap
    const newList = [...rssList];
    const [draggedItem] = newList.splice(draggedIndex, 1);
    newList.splice(index, 0, draggedItem);
    
    setRssList(newList);
    setDraggedIndex(index); // Update dragged index to match new position
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
  };

  const handleSave = () => {
    // Filter out empty lines
    const activeUrls = rssList.map(u => u.trim()).filter(u => u.length > 0);
    const finalRssString = activeUrls.join('\n');

    // Strict validation ONLY if RSS is enabled
    if (localSettings.useRssSource) {
        if (activeUrls.length === 0) {
            setRssError('启用模式下，请至少输入一个有效的 RSS 订阅源 URL');
            return;
        }

        const invalidUrls = activeUrls.filter(u => !isValidUrl(u));
        if (invalidUrls.length > 0) {
            setRssError(`无法保存: 发现 ${invalidUrls.length} 个无效 URL，请检查标红的输入框`);
            return;
        }
    }

    // Save with the joined string (even if disabled, we save the draft list)
    onSave({ ...localSettings, rssUrl: finalRssString });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-70 backdrop-blur-sm p-4">
      <div className="bg-slate-800 border border-slate-700 rounded-xl w-full max-w-md shadow-2xl transform transition-all flex flex-col max-h-[90vh]">
        <div className="p-6 border-b border-slate-700">
           <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <svg className="w-6 h-6 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
            系统设置
          </h2>
        </div>
        
        <div className="p-6 space-y-6 overflow-y-auto custom-scrollbar">
          
          {/* Data Source Config */}
          <div className="space-y-4">
             <h3 className="text-xs font-bold text-orange-400 uppercase tracking-wider">数据源配置</h3>
             
             <div className="bg-slate-900/50 p-3 rounded-lg border border-slate-700/50">
                <div className="flex items-center justify-between mb-3">
                  <label className="text-sm font-medium text-slate-300">启用 RSS 订阅源</label>
                  <button 
                    onClick={() => {
                        const newState = !localSettings.useRssSource;
                        setLocalSettings({...localSettings, useRssSource: newState});
                        setRssError('');
                    }}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 ${localSettings.useRssSource ? 'bg-blue-600' : 'bg-slate-700'}`}
                  >
                    <span className={`${localSettings.useRssSource ? 'translate-x-6' : 'translate-x-1'} inline-block h-4 w-4 transform rounded-full bg-white transition-transform`}/>
                  </button>
                </div>
                
                <p className="text-[10px] text-slate-500 mb-4 leading-relaxed">
                  {localSettings.useRssSource 
                    ? "已启用 RSS 模式。AI 将分析下方列表中的订阅源数据。拖拽 ≡ 图标可调整优先级。" 
                    : "当前使用 Google Search Grounding。您仍可预先配置下方的 RSS 列表，启用开关后生效。"}
                </p>

                {/* RSS List Management (Always Visible) */}
                <div className={`space-y-2 transition-all duration-300 ${localSettings.useRssSource ? 'opacity-100' : 'opacity-75 grayscale-[0.3]'}`}>
                  {rssList.map((url, index) => {
                    const isInvalid = url.length > 0 && !isValidUrl(url);
                    return (
                      <div 
                        key={index} 
                        className={`flex items-center gap-2 group transition-all duration-200 ${draggedIndex === index ? 'opacity-40 scale-[0.98]' : 'opacity-100'}`}
                        draggable
                        onDragStart={(e) => handleDragStart(e, index)}
                        onDragOver={(e) => handleDragOver(e, index)}
                        onDragEnd={handleDragEnd}
                      >
                        {/* Drag Handle */}
                        <div className="cursor-grab active:cursor-grabbing text-slate-600 hover:text-slate-300 p-1.5 rounded hover:bg-slate-800 transition-colors">
                           <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16"></path></svg>
                        </div>

                        <div className="relative flex-1 group/input">
                          <input
                            type="text"
                            value={url}
                            onChange={(e) => handleRssChange(index, e.target.value)}
                            onPaste={(e) => handlePaste(e, index)}
                            placeholder="https://example.com/rss.xml"
                            className={`w-full bg-slate-800 border rounded-lg pl-3 pr-9 py-2 text-white text-xs font-mono focus:outline-none focus:ring-1 transition-all
                              ${isInvalid 
                                ? 'border-red-500 focus:ring-red-500 text-red-200 animate-shake shadow-[0_0_10px_rgba(239,68,68,0.2)]' 
                                : 'border-slate-600 focus:ring-orange-500 hover:border-slate-500'}`}
                          />
                          {isInvalid && (
                            <div className="absolute right-2 top-1/2 -translate-y-1/2 group/error cursor-help z-10">
                              <svg className="w-5 h-5 text-red-500 hover:text-red-400 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path>
                              </svg>
                              
                              {/* Tooltip */}
                              <div className="absolute bottom-full right-0 mb-2 w-max max-w-[220px] p-2 bg-slate-900 border border-red-500/50 rounded-md shadow-2xl opacity-0 group-hover/error:opacity-100 transition-opacity duration-200 pointer-events-none z-50">
                                <div className="flex items-start gap-2">
                                   <svg className="w-4 h-4 text-red-500 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                                   <div>
                                      <p className="text-[10px] font-bold text-red-400 mb-0.5">无效的 URL 格式</p>
                                      <p className="text-[10px] text-slate-300 leading-tight">请确保链接以 http:// 或 https:// 开头。</p>
                                   </div>
                                </div>
                                {/* Arrow */}
                                <div className="absolute -bottom-1.5 right-2 w-3 h-3 bg-slate-900 border-b border-r border-red-500/50 rotate-45"></div>
                              </div>
                            </div>
                          )}
                        </div>
                        
                        <button
                          onClick={() => removeRssItem(index)}
                          className="p-2 text-slate-500 hover:text-red-400 hover:bg-slate-800 rounded-lg transition-colors"
                          title="移除此源"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                        </button>
                      </div>
                    );
                  })}

                  <button
                    onClick={addRssItem}
                    className="w-full py-2 mt-2 border border-dashed border-slate-600 rounded-lg text-slate-400 text-xs hover:text-white hover:border-slate-500 hover:bg-slate-800/50 transition-all flex items-center justify-center gap-1"
                  >
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4"></path></svg>
                    添加订阅源
                  </button>

                  {rssError && <p className="text-red-400 text-[10px] mt-1 flex items-center gap-1 animate-pulse">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                    {rssError}
                  </p>}
                </div>
             </div>
          </div>

          <div className="h-px bg-slate-700/50"></div>

          {/* Network Config */}
          <div className="space-y-4">
             <h3 className="text-xs font-bold text-purple-400 uppercase tracking-wider">网络设置</h3>
             <div>
               <label className="block text-sm font-medium text-slate-300 mb-2">
                 Gemini API Base URL (选填)
               </label>
               <input
                 type="text"
                 value={localSettings.apiBaseUrl || ''}
                 onChange={(e) => setLocalSettings({ ...localSettings, apiBaseUrl: e.target.value })}
                 placeholder="例如: https://my-proxy.worker.dev"
                 className="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-2 text-white focus:outline-none focus:ring-2 focus:ring-purple-500 text-xs font-mono"
               />
               <p className="text-[10px] text-slate-500 mt-1">
                 如果遇到网络错误 (RPC/XHR error)，请尝试填写可用的 Gemini API 代理地址。
               </p>
             </div>
          </div>

          <div className="h-px bg-slate-700/50"></div>
          
          {/* Data Fetch Config */}
          <div className={`space-y-4 ${localSettings.useRssSource ? 'opacity-50 pointer-events-none' : ''}`}>
             <h3 className="text-xs font-bold text-blue-400 uppercase tracking-wider flex justify-between">
               搜索参数
               {localSettings.useRssSource && <span className="text-[10px] text-orange-400 normal-case">(RSS 模式下已禁用)</span>}
             </h3>
             
             <div>
               <label className="block text-sm font-medium text-slate-300 mb-2">
                 新闻时间范围
               </label>
               <select
                 value={localSettings.timeRangeHours}
                 onChange={(e) => setLocalSettings({ ...localSettings, timeRangeHours: parseInt(e.target.value) })}
                 className="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-2 text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
               >
                 <option value={6}>最近 6 小时</option>
                 <option value={12}>最近 12 小时</option>
                 <option value={24}>最近 24 小时</option>
               </select>
             </div>
          </div>

          <div>
             <label className="block text-sm font-medium text-slate-300 mb-2">
               分析数量上限 (Max Items)
             </label>
             <div className="flex items-center gap-4">
               <input
                 type="range"
                 min="5"
                 max="30"
                 step="5"
                 value={localSettings.maxNewsItems}
                 onChange={(e) => setLocalSettings({ ...localSettings, maxNewsItems: parseInt(e.target.value) })}
                 className="flex-1 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
               />
               <span className="text-sm font-bold text-slate-200 w-8 text-center">{localSettings.maxNewsItems}</span>
             </div>
          </div>

          <div className="h-px bg-slate-700/50"></div>

          {/* Filtering Config */}
          <div className="space-y-4">
            <h3 className="text-xs font-bold text-emerald-400 uppercase tracking-wider">显示与推送</h3>
            
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                默认显示最低评分
              </label>
              <div className="flex items-center gap-4">
                <input
                  type="range"
                  min="1"
                  max="10"
                  value={localSettings.minDisplayScore}
                  onChange={(e) => setLocalSettings({ ...localSettings, minDisplayScore: parseInt(e.target.value) })}
                  className="flex-1 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                />
                <span className="text-sm font-bold text-emerald-400 w-8 text-center">{localSettings.minDisplayScore}</span>
              </div>
              <p className="text-xs text-slate-500 mt-1">低于此分数的条目将在首页列表中隐藏。</p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                飞书推送阈值 (评分 ≥)
              </label>
              <div className="flex items-center gap-4">
                <input
                  type="range"
                  min="1"
                  max="10"
                  value={localSettings.scoreThreshold}
                  onChange={(e) => setLocalSettings({ ...localSettings, scoreThreshold: parseInt(e.target.value) })}
                  className="flex-1 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-red-500"
                />
                <span className="text-sm font-bold text-red-400 w-8 text-center">{localSettings.scoreThreshold}</span>
              </div>
            </div>

            <div>
               <label className="block text-sm font-medium text-slate-300 mb-2">
                 飞书 Webhook 地址
               </label>
               <input
                 type="text"
                 value={localSettings.feishuWebhookUrl}
                 onChange={(e) => setLocalSettings({ ...localSettings, feishuWebhookUrl: e.target.value })}
                 placeholder="https://open.feishu.cn/open-apis/bot/v2/hook/..."
                 className="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-2 text-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs"
               />
            </div>
          </div>

          <div className="h-px bg-slate-700/50"></div>

          {/* Automation */}
          <div className="p-4 rounded-lg bg-slate-900/50 border border-slate-700/50">
            <div className="flex items-center gap-2 mb-3">
               <input 
                  type="checkbox" 
                  id="autoRefresh"
                  checked={localSettings.autoRefresh}
                  onChange={(e) => setLocalSettings({...localSettings, autoRefresh: e.target.checked})}
                  className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500 focus:ring-2 bg-gray-700 border-gray-600"
               />
               <label htmlFor="autoRefresh" className="text-sm font-medium text-slate-300">启用自动后台刷新</label>
            </div>
            
            {localSettings.autoRefresh && (
              <div className="ml-6 animate-fade-in">
                <label className="block text-xs font-medium text-slate-400 mb-1">刷新间隔 (分钟)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="5"
                    value={localSettings.autoRefreshInterval / 60000} // Convert ms to minutes for display
                    onChange={(e) => {
                       const val = parseInt(e.target.value) || 60;
                       setLocalSettings({ ...localSettings, autoRefreshInterval: val * 60000 });
                    }}
                    className="w-24 bg-slate-800 border border-slate-600 rounded px-2 py-1 text-white text-sm"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="p-6 border-t border-slate-700 flex justify-end gap-3 bg-slate-800 rounded-b-xl">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-700 transition-colors text-sm"
          >
            取消
          </button>
          <button
            onClick={handleSave}
            className="px-6 py-2 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-500 transition-colors shadow-lg shadow-blue-500/20 text-sm"
          >
            保存配置
          </button>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;