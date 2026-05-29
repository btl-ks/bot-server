import * as cheerio from 'cheerio';
import pLimit from 'p-limit';
import fetch from 'node-fetch';
import https from 'node:https';

const ipv4Agent = new https.Agent({ family: 4 });
const httpLimit = pLimit(5);

async function fetchHtml(url) {
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    timeout: 10000,
    agent: ipv4Agent,
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.text();
}

function parseAmount(text) {
  let m = text.match(/(\d+(?:\.\d+)?)\s*万\s*元/);
  if (m) return parseFloat(m[1]) * 10000;
  m = text.match(/(\d+(?:\.\d+)?)\s*元/);
  if (m) return parseFloat(m[1]);
  return null;
}

export async function fetchFundInfo(code) {
  return httpLimit(async () => {
    const html = await fetchHtml(`https://fund.eastmoney.com/${code}.html`);
    const $ = cheerio.load(html);

    let name = $('div.fundDetail h1').first().text().trim();
    if (!name) {
      const m = html.match(/<title>(.*?)基金净值/);
      name = m ? m[1].trim() : null;
    }

    const texts = [];
    $('div.buyWayWrap span').each((_, el) => {
      const t = $(el).text().trim();
      if (t) texts.push(t);
    });

    let limit = null;
    for (let i = 0; i < texts.length; i++) {
      if (texts[i].includes('交易状态') && i + 1 < texts.length) {
        const status = texts[i + 1];
        if (status.includes('暂停')) limit = 0;
        else if (status.includes('开放申购')) limit = Infinity;
        else limit = parseAmount(status);
        break;
      }
    }

    return { name, limit };
  });
}

export function fmtLimit(v) {
  if (v === 0) return '⛔ 暂停';
  if (v === Infinity) return '🚀 无限';
  if (v == null) return '❓ 未知';
  if (v >= 10000) return `${(v / 10000).toFixed(2)} 万元`;
  return `${v.toFixed(2)} 元`;
}

export function checkEvent(name, oldLimit, newLimit) {
  if (oldLimit === 0 && newLimit > 0) return `🟢恢复申购 ${name}\n${fmtLimit(newLimit)}`;
  if (newLimit === Infinity && oldLimit !== Infinity) return `🚀完全放开 ${name}`;
  if (oldLimit != null && newLimit != null) {
    if (newLimit > oldLimit) return `📈额度提升 ${name}\n${fmtLimit(oldLimit)} → ${fmtLimit(newLimit)}`;
    if (newLimit < oldLimit) return `⚠️额度收紧 ${name}\n${fmtLimit(oldLimit)} → ${fmtLimit(newLimit)}`;
  }
  return null;
}

export function nowStr() {
  return new Date().toLocaleString('sv-SE').replace('T', ' ');
}
