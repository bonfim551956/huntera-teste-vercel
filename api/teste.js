// Etapa 1 do teste: abre a página de login do Huntera a partir da Vercel (sem login, sem senha)
// e diz se a Cloudflare barrou. Não entra em conta nenhuma e não clica em nada.
// Tem limite de tempo próprio: se o site travar, mostra o que estava na tela em vez de estourar o tempo da Vercel.
process.env.AWS_LAMBDA_JS_RUNTIME = process.env.AWS_LAMBDA_JS_RUNTIME || 'nodejs22.x';
const chromium = require('@sparticuz/chromium');
const puppeteer = require('puppeteer-core');

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const comLimite = (p, ms, padrao) => Promise.race([p, espera(ms).then(() => padrao)]);
const DESAFIO = /Just a moment|Um momento|Verifique se você é humano|Verify you are human|Checking your browser|Attention Required|Confirme que você é humano/i;

module.exports = async (req, res) => {
  const inicio = Date.now();
  const r = { url: 'https://huntera.com.br/login', regiao: process.env.VERCEL_REGION || '?', status: null, temFormLogin: false, desafioCloudflare: false };
  let browser, page;
  try {
    browser = await comLimite(puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: true }), 15000, null);
    if (!browser) throw new Error('o navegador da Vercel não abriu em 15 s');
    page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    const resp = await page.goto(r.url, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch((e) => { r.avisoGoto = e.message.split('\n')[0]; return null; });
    r.status = resp ? resp.status() : null;
    // até 20 s esperando a tela de login ou um desafio
    const fim = Date.now() + 20000;
    while (Date.now() < fim) {
      const info = await comLimite(page.evaluate(() => ({ titulo: document.title, form: !!document.querySelector('input[type="password"]'), texto: (document.body ? document.body.innerText : '').slice(0, 300) })).catch(() => null), 3000, null);
      if (info) { r.titulo = info.titulo; r.texto = info.texto; r.temFormLogin = info.form; r.desafioCloudflare = DESAFIO.test(info.titulo + ' ' + info.texto); }
      if (r.temFormLogin || r.desafioCloudflare) break;
      await espera(1000);
    }
    r.resultado = r.desafioCloudflare || r.status === 403 || r.status === 429 ? 'BARRADO pela Cloudflare' : r.temFormLogin ? 'PASSOU: a tela de login abriu normal' : 'TRAVOU: o site não respondeu em 35 s';
    const shot = await comLimite(page.screenshot({ type: 'jpeg', quality: 55, encoding: 'base64' }).catch(() => null), 5000, null);
    if (shot) r.print = 'data:image/jpeg;base64,' + shot;
  } catch (e) {
    r.resultado = 'ERRO'; r.erro = e.message.split('\n')[0];
  } finally {
    if (browser) await comLimite(browser.close().catch(() => {}), 3000, null);
  }
  r.segundos = Math.round((Date.now() - inicio) / 1000);
  if ((req.query || {}).formato === 'json') { const { print, ...semPrint } = r; return res.status(200).json(semPrint); }
  const cor = /PASSOU/.test(r.resultado) ? '#73DACA' : /BARRADO|ERRO/.test(r.resultado) ? '#F7768E' : '#E0AF68';
  const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.status(200).send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Teste Huntera × Vercel</title>
<body style="margin:0;background:#0F0F0F;color:#F5F5F5;font:16px/1.5 system-ui,sans-serif"><main style="max-width:720px;margin:0 auto;padding:24px 16px;display:flex;flex-direction:column;gap:16px">
<span style="font-size:12px;color:#A3A3A3;text-transform:uppercase">Teste Huntera × Vercel · região ${r.regiao} · ${r.segundos}s</span>
<h1 style="margin:0;font-size:24px;line-height:1.2;color:${cor}">${esc(r.resultado)}</h1>
<p style="margin:0;color:#D4D4D4">Status HTTP: ${r.status ?? '—'} · Tela de login: ${r.temFormLogin ? 'sim' : 'não'} · Desafio Cloudflare: ${r.desafioCloudflare ? 'sim' : 'não'}${r.erro ? ' · Erro: ' + esc(r.erro) : ''}${r.titulo ? ' · Título: ' + esc(r.titulo) : ''}</p>
${r.print ? `<img src="${r.print}" alt="Print do que a Vercel viu" style="width:100%;border-radius:12px;border:1px solid #2A2A2A">` : ''}
<p style="margin:0;color:#A3A3A3;font-size:14px">Recarregue a página para testar de novo.</p></main></body>`);
};
