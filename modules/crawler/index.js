import config from '../../config.js';

const GROUP_ID = config.ZSXQ_GROUP_ID;
const COOKIE = config.ZSXQ_COOKIE;
const TOPIC_NUM = config.ZSXQ_TOPIC_NUM ?? '4';

function cleanText(raw) {
  return raw.replace(/<[^>]*>/g, '').trim();
}

export function parseZsxq(data) {
  if (!data) return '';

  const topics = data?.resp_data?.topics ?? [];
  let result = '';

  for (const t of topics) {
    result += `\n--- 消息时间: ${t.create_time} ---\n`;

    if (t.answer) {
      result += '[类型：回答]\n';
      if (t.question?.text) result += `【问】：${cleanText(t.question.text)}\n`;
      if (t.answer?.text) result += `【答】：${cleanText(t.answer.text)}\n`;
    }

    if (t.talk) {
      result += '[类型：普通动态]\n';
      if (t.talk.text) result += `【内容】：${cleanText(t.talk.text)}\n`;
      if (t.talk.images?.length) result += `【图片】：${t.talk.images.length} 张\n`;
    }
  }

  return result;
}

export async function fetchData() {
  const apiURL = `https://api.zsxq.com/v2/groups/${GROUP_ID}/topics?scope=all&count=${TOPIC_NUM}`;

  try {
    const resp = await fetch(apiURL, {
      headers: {
        Cookie: COOKIE,
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        'Origin': 'https://wx.zsxq.com',
        'Referer': 'https://wx.zsxq.com/',
        'sec-ch-ua': '"Google Chrome";v="124", "Chromium";v="124", "Not-A.Brand";v="99"',
        'sec-ch-ua-mobile': '?0',
        'sec-ch-ua-platform': '"Windows"',
        'sec-fetch-dest': 'empty',
        'sec-fetch-mode': 'cors',
        'sec-fetch-site': 'same-site',
      },
      signal: AbortSignal.timeout(10000),
    });
    return await resp.json();
  } catch (err) {
    console.error('请求失败:', err);
    return null;
  }
}
