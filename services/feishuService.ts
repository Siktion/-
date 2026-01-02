import { NewsItem } from "../types";

/**
 * Sends a message to a Feishu (Lark) Webhook.
 * Note: Feishu webhooks often enforce CORS. If calling from a browser, 
 * this may require a proxy or browser extension to work strictly, 
 * or the webhook must be configured to allow the origin.
 */
export const pushToFeishu = async (webhookUrl: string, newsItem: NewsItem): Promise<boolean> => {
  if (!webhookUrl) return false;

  // Color logic based on score
  let color = "blue";
  if (newsItem.impactScore >= 8) color = "carmine"; // Red/Danger
  else if (newsItem.impactScore >= 5) color = "orange";
  else color = "green";

  const cardContent = {
    msg_type: "interactive",
    card: {
      header: {
        template: color,
        title: {
          content: `📊 MarketSentry 预警: 评分 ${newsItem.impactScore}/10`,
          tag: "plain_text"
        }
      },
      elements: [
        {
          tag: "div",
          text: {
            content: `**标题:** ${newsItem.title}\n**时间:** ${newsItem.timestamp || '刚刚'}`,
            tag: "lark_md"
          }
        },
        {
          tag: "hr"
        },
        {
          tag: "div",
          text: {
            content: `**摘要:**\n${newsItem.summary}\n\n**AI 分析逻辑:**\n${newsItem.reasoning}`,
            tag: "lark_md"
          }
        },
        {
          tag: "note",
          elements: [
            {
              tag: "plain_text",
              content: "由 MarketSentry AI (Gemini 驱动) 生成"
            }
          ]
        }
      ]
    }
  };

  if (newsItem.sourceUrl) {
    cardContent.card.elements.push({
      tag: "action",
      actions: [
        {
          tag: "button",
          text: {
            content: "阅读原文",
            tag: "plain_text"
          },
          url: newsItem.sourceUrl,
          type: "primary"
        }
      ]
    } as any);
  }

  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(cardContent)
    });

    // Feishu returns { code: 0, msg: "success" } on success
    const data = await response.json();
    return data.code === 0;
  } catch (error) {
    console.error("Feishu Push Error:", error);
    // In a browser environment without proxy, this fetch might fail due to CORS.
    // For this demo, we assume the user might have a CORS unlocker or is running in a permitted environment.
    // We throw to let the UI handle the "simulation" fallback display.
    throw error;
  }
};