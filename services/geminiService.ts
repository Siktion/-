import { GoogleGenAI, Type, Schema } from "@google/genai";
import { NewsItem } from "../types";
import { fetchAllRssFeeds } from "./rssService";

const newsSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    news: {
      type: Type.ARRAY,
      description: "List of analyzed financial news items.",
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: "Headline of the news event" },
          summary: { type: Type.STRING, description: "Brief summary of the event (max 2 sentences)" },
          impactScore: { type: Type.INTEGER, description: "Impact on financial markets/stocks from 1 (low) to 10 (extreme/crash/boom)" },
          reasoning: { type: Type.STRING, description: "Why this score was given, specific to financial sectors affected" },
          sourceUrl: { type: Type.STRING, description: "The URL of the source provided in the input context" }
        },
        required: ["title", "summary", "impactScore", "reasoning"]
      }
    }
  },
  required: ["news"]
};

interface FetchOptions {
  timeRangeHours: number;
  maxItems: number;
  apiBaseUrl?: string;
  rssUrl?: string;
  useRssSource?: boolean;
}

export const fetchAndAnalyzeNews = async (options: FetchOptions): Promise<NewsItem[]> => {
  const { timeRangeHours, maxItems, apiBaseUrl, rssUrl, useRssSource } = options;

  try {
    const clientOptions: any = { apiKey: process.env.API_KEY };
    if (apiBaseUrl && apiBaseUrl.trim().length > 0) {
      clientOptions.baseUrl = apiBaseUrl.replace(/\/$/, '');
    }

    const ai = new GoogleGenAI(clientOptions);
    const modelId = "gemini-3-flash-preview";

    console.log(`Analyzing news. Model: ${modelId}, Source: ${useRssSource ? 'RSS' : 'Google Search'}`);

    let prompt = "";
    let tools = [];
    
    // BRANCH: RSS MODE
    if (useRssSource && rssUrl) {
      // Split URLs by newline/comma, trim whitespace, and remove empty entries
      const urls = rssUrl.split(/[\n,]+/).map(u => u.trim()).filter(u => u.length > 0);
      
      console.log(`Fetching ${urls.length} RSS feeds`);
      
      // 1. Fetch Aggregate RSS Data
      const rawRssItems = await fetchAllRssFeeds(urls);
      
      if (rawRssItems.length === 0) {
         throw new Error("RSS 源未返回任何数据，请检查 URL 是否正确。");
      }

      // Deduplicate items based on sourceUrl to avoid duplicates if feeds overlap
      const uniqueItems = Array.from(new Map(rawRssItems.map(item => [item.sourceUrl, item])).values());

      // Limit items passed to LLM to avoid context overflow and save costs
      const itemsToAnalyze = uniqueItems.slice(0, maxItems + 10); // Fetch a few more to filter relevant ones

      // 2. Construct Prompt with Context
      const newsContext = itemsToAnalyze.map((item, index) => `
        Item ${index + 1}:
        Title: ${item.title}
        Link: ${item.sourceUrl}
        Content Snippet: ${item.summary?.substring(0, 300)}...
        Date: ${item.timestamp}
      `).join("\n---\n");

      prompt = `
        You are a financial analyst. Analyze the following list of news items retrieved from an RSS feed.
        
        INPUT DATA:
        ${newsContext}

        TASKS:
        1. Select the top ${maxItems} most significant financial/market news from the input list.
        2. Summarize the event in Simplified Chinese.
        3. Assign an 'impactScore' (1-10) based on market impact.
        4. Provide reasoning in Simplified Chinese.
        5. **IMPORTANT**: You MUST preserve the exact 'Link' from the input as the 'sourceUrl' in the output JSON.

        Output MUST be valid JSON matching the schema.
      `;

      // In RSS mode, we don't need Google Search tool, the context is provided.
      tools = [];

    } else {
      // BRANCH: GOOGLE SEARCH MODE (Default)
      prompt = `
        Search for the most recent and significant global financial, economic, and stock market news from the last ${timeRangeHours} hours.
        Focus on events that would move markets (e.g., central bank decisions, major earnings, geopolitical shifts affecting trade, large scale M&A, regulatory changes).
        
        Constraints:
        1. Limit the result to the top ${maxItems} most significant events.
        2. Ensure the events strictly occurred within the last ${timeRangeHours} hours.
        3. Output MUST be valid JSON matching the schema.

        For each identified news story:
        1. Summarize it in Simplified Chinese.
        2. Assign an 'impactScore' (1-10).
        3. Provide reasoning in Simplified Chinese.
      `;
      
      tools = [{ googleSearch: {} }];
    }

    const response = await ai.models.generateContent({
      model: modelId,
      contents: prompt,
      config: {
        tools: tools as any,
        responseMimeType: "application/json",
        responseSchema: newsSchema,
        temperature: 0.3, 
      }
    });

    let jsonText = response.text;
    
    if (!jsonText) {
      console.warn("Gemini response was empty or blocked.");
      throw new Error("模型未返回数据");
    }

    jsonText = jsonText.replace(/```json|```/g, '').trim();

    try {
      const data = JSON.parse(jsonText);
      
      if (!data.news || !Array.isArray(data.news)) {
        return [];
      }

      const timestamp = new Date().toLocaleTimeString('zh-CN');
      const limitedNews = (data.news || []).slice(0, maxItems);

      return limitedNews.map((item: any) => ({
        ...item,
        timestamp // Note: For RSS, Gemini might fail to extract exact timestamp, so we default to now, or rely on LLM passing it through if requested.
      }));
    } catch (parseError) {
      console.error("JSON Parse Error:", parseError, "Raw Text:", jsonText);
      throw new Error("解析 AI 返回数据失败，请重试");
    }

  } catch (error: any) {
    console.error("Gemini Service Error:", error);
    throw error;
  }
};