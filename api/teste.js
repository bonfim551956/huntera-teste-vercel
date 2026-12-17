// Na Vercel o @sparticuz/chromium só extrai as bibliotecas do sistema (libnss3 etc.) se achar que está no Node 20/22 da AWS
process.env.AWS_LAMBDA_JS_RUNTIME = process.env.AWS_LAMBDA_JS_RUNTIME || 'nodejs22.x';
// Etapa 1 do teste: abre a página de login do Huntera a partir da Vercel (sem login, sem senha)
// e diz se a Cloudflare barrou. Não entra em conta nenhuma e não clica em nada.
const chromium = require('@sparticuz/chromium');
const puppeteer = require('puppeteer-core');

module.exports = async (req, res) => {
  const inicio = Date.now();
  let browser;
  const r = { url: 'https://huntera.com.br/login', regiao: process.env.VERCEL_REGION || '?' };
  try {
    browser = await puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: true });
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    const resp = await page.goto(r.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    r.status = resp ? resp.status() : null;
    await new Promise((ok) => setTimeout(ok, 6000)); // dá tempo de um desafio aparecer
    const info = await page.evaluate(() => ({
      titulo: document.title,
      temFormLogin: !!document.querySelector('input[type="password"]'),
      texto: (document.body ? document.body.innerText : '').slice(0, 300),
      desafioCloudflare: /Just a moment|Verifique se você é humano|Verify you are human|Checking your browser|Attention Required/i.test(document.body ? document.body.innerText : '') || !!document.querySelector('#challenge-form, #cf-challenge-running, .cf-error-details'),
    }));
    Object.assign(r, info);
    r.resultado = r.desafioCloudflare || r.status === 403 ? 'BARRADO pela Cloudflare' : r.temFormLogin ? 'PASSOU: a tela de login abriu normal' : 'INCERTO: abriu, mas não achei a tela de login';
    r.print = 'data:image/jpeg;base64,' + (await page.screenshot({ type: 'jpeg', quality: 60, encoding: 'base64' }));
  } catch (e) {
    r.resultado = 'ERRO'; r.erro = e.message;
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
  r.segundos = Math.round((Date.now() - inicio) / 1000);
  if ((req.query || {}).formato === 'json') { const { print, ...semPrint } = r; return res.status(200).json(semPrint); }
  const cor = /PASSOU/.test(r.resultado) ? '#73DACA' : /BARRADO|ERRO/.test(r.resultado) ? '#F7768E' : '#E0AF68';
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.status(200).send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Teste Huntera × Vercel</title>
<body style="margin:0;background:#0F0F0F;color:#F5F5F5;font:16px/1.5 system-ui,sans-serif"><main style="max-width:720px;margin:0 auto;padding:24px 16px;display:flex;flex-direction:column;gap:16px">
<span style="font-size:12px;color:#A3A3A3;text-transform:uppercase">Teste Huntera × Vercel · região ${r.regiao} · ${r.segundos}s</span>
<h1 style="margin:0;font-size:24px;line-height:1.2;color:${cor}">${r.resultado}</h1>
<p style="margin:0;color:#D4D4D4">Status HTTP: ${r.status ?? '—'} · Tela de login: ${r.temFormLogin ? 'sim' : 'não'} · Desafio Cloudflare: ${r.desafioCloudflare ? 'sim' : 'não'}${r.erro ? ' · Erro: ' + r.erro : ''}</p>
${r.print ? `<img src="${r.print}" alt="Print do que a Vercel viu" style="width:100%;border-radius:12px;border:1px solid #2A2A2A">` : ''}
<p style="margin:0;color:#A3A3A3;font-size:14px">Recarregue a página para testar de novo. O ideal é passar várias vezes seguidas.</p></main></body>`);
};
