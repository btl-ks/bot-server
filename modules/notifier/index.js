import config from '../../config.js';

const BARK_KEY = config.BARK_KEY;

function buildPayload(title, body) {
  return {
    title,
    body,
    device_key: BARK_KEY,
    icon: 'https://day.app/assets/images/avatar.jpg',
    url: '',
    sound: 'minuet',
  };
}

export async function pushToBark(title, body) {
  try {
    const resp = await fetch('https://api.day.app/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(buildPayload(title, body)),
    });
    const barkResp = await resp.json();
    const timestamp = new Date(barkResp.timestamp * 1000).toLocaleString('zh-CN');
    console.log(JSON.stringify({ code: barkResp.code, message: barkResp.message, timestamp }));
  } catch (err) {
    console.error('推送失败:', err);
  }
}
