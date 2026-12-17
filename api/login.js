// Etapa 2 do teste: entra na conta (e-mail e senha ficam nas variáveis da Vercel, colocadas por você),
// escolhe o personagem, clica em Jogar e diz se a Cloudflare pediu verificação.
// Se entrar no mundo, sai com "Sair do jogo e continuar caçando" para não derrubar a hunt.
// Só roda com ?chave=<TESTE_CHAVE>, para ninguém de fora disparar um login na sua conta.
process.env.AWS_LAMBDA_JS_RUNTIME = process.env.AWS_LAMBDA_JS_RUNTIME || 'nodejs22.x';
const chromium = require('@sparticuz/chromium');
const puppeteer = require('puppeteer-core');

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const comLimite = (p, ms, padrao) => Promise.race([p, espera(ms).then(() => padrao)]);
const DESAFIO = /Confirme que você é humano|confirm you are human|Verify you are human|Just a moment|Verifique se você é humano/i;

module.exports = async (req, res) => {
  const q = req.query || {};
  if (!process.env.TESTE_CHAVE || q.chave !== process.env.TESTE_CHAVE) return res.status(403).send('Chave inválida.');
  if (!process.env.HUNTERA_EMAIL || !process.env.HUNTERA_SENHA) return res.status(500).send('Faltam HUNTERA_EMAIL e HUNTERA_SENHA nas variáveis da Vercel.');
  const personagem = process.env.HUNTERA_PERSONAGEM || 'Rhukan';
  const inicio = Date.now();
  const passos = [];
  const passo = (m) => passos.push(`${Math.round((Date.now() - inicio) / 1000)}s · ${m}`);
  let browser, page, resultado = 'INCERTO';
  try {
    browser = await comLimite(puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(), headless: true }), 15000, null);
    if (!browser) throw new Error('o navegador da Vercel não abriu em 15 s');
    page = await browser.newPage();
    page.setDefaultTimeout(20000);
    await page.setExtraHTTPHeaders({ 'Accept-Language': 'pt-BR,pt;q=0.9' });
    await page.setViewport({ width: 1280, height: 800 });
    const texto = () => comLimite(page.evaluate(() => (document.body ? document.body.innerText : '')).catch(() => ''), 3000, '');

    // 1) login
    await page.goto('https://huntera.com.br/login', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('input[type="password"]', { timeout: 20000 });
    passo('tela de login abriu');
    await page.type('input[type="email"]', process.env.HUNTERA_EMAIL, { delay: 30 });
    await page.type('input[type="password"]', process.env.HUNTERA_SENHA, { delay: 30 });
    await Promise.all([page.waitForNavigation({ timeout: 25000 }).catch(() => {}), page.click('button[type="submit"]')]);
    await espera(3000);
    if (DESAFIO.test(await texto())) { resultado = 'BARRADO no login (verificação humana)'; throw new Error('parar'); }
    if (!(await page.$('.cs-list, button.cs-play'))) { passo('não chegou na tela de personagens: ' + (await texto()).slice(0, 120).replace(/\s+/g, ' ')); resultado = 'FALHOU no login'; throw new Error('parar'); }
    passo('login ok, tela de personagens');

    // 2) escolhe o personagem e clica em Jogar
    const linhas = await page.$$('button.cs-row');
    let achou = false;
    for (const l of linhas) {
      const nome = await l.$eval('strong', (s) => s.textContent.trim()).catch(() => '');
      if (nome.toLowerCase() === personagem.toLowerCase()) { await l.click(); achou = true; break; }
    }
    if (!achou) { resultado = `Personagem ${personagem} não encontrado`; throw new Error('parar'); }
    await espera(800);
    await page.click('button.cs-play:not([disabled])');
    passo('cliquei em Jogar');
    await espera(1500);
    // outro personagem da conta online: confirma "Entrar com <nome>"
    const conf = await page.$$('button');
    for (const b of conf) { const t = (await b.evaluate((x) => x.textContent.trim())); if (new RegExp('^(Entrar com|Enter with) ' + personagem + '$', 'i').test(t)) { await b.click(); passo('confirmei "Entrar com ' + personagem + '"'); break; } }

    // 3) espera entrar no mundo ou aparecer a verificação
    const fim = Date.now() + 40000;
    while (Date.now() < fim) {
      if (await page.$('.hud-stamina-clock')) { resultado = 'PASSOU: entrou no mundo com ' + personagem; break; }
      if ((await page.$('.world-challenge:not([hidden])')) || DESAFIO.test(await texto())) { resultado = 'BARRADO no Jogar (verificação humana)'; break; }
      await espera(1000);
    }
    passo(resultado);

    // 4) se entrou, sai deixando a hunt rodando
    if (/^PASSOU/.test(resultado)) {
      await espera(4000);
      const stamina = await page.$eval('.hud-stamina-clock', (e) => e.textContent).catch(() => '?');
      passo('stamina ' + stamina);
      await page.evaluate(() => { for (const g of document.querySelectorAll('.broadcast-gate')) { const b = [...g.querySelectorAll('button')].find((x) => /Fechar|Close/i.test(x.textContent)); if (b) b.click(); } });
      await page.click('.top-nav button[aria-label="Opções"], .top-nav button[aria-label="Options"]').catch(() => {});
      await espera(800);
      const sair = await page.$$('button');
      for (const b of sair) { const t = await b.evaluate((x) => x.textContent.trim()); if (/^(Sair do jogo|Leave game)/i.test(t) && !/continuar|terminar|keep hunting|end the hunt/i.test(t)) { await b.click(); break; } }
      await espera(1000);
      const cont = await page.$$('button');
      let saiu = false;
      for (const b of cont) { const t = await b.evaluate((x) => x.textContent.trim()); if (/Sair do jogo e continuar caçando|Leave the game and keep hunting/i.test(t)) { await b.click(); saiu = true; break; } }
      await espera(2000);
      passo(saiu ? 'saí com "continuar caçando"' : 'não achei "continuar caçando" (a hunt deve seguir; confira no jogo)');
    }
  } catch (e) {
    if (e.message !== 'parar') { resultado = 'ERRO'; passo('erro: ' + e.message.split('\n')[0]); }
  }
  let print = '';
  try { if (page) { const shot = await comLimite(page.screenshot({ type: 'jpeg', quality: 55, encoding: 'base64' }).catch(() => null), 5000, null); if (shot) print = 'data:image/jpeg;base64,' + shot; } } catch {}
  if (browser) await comLimite(browser.close().catch(() => {}), 3000, null);
  const seg = Math.round((Date.now() - inicio) / 1000);
  const cor = /^PASSOU/.test(resultado) ? '#73DACA' : /BARRADO|ERRO|FALHOU/.test(resultado) ? '#F7768E' : '#E0AF68';
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.status(200).send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Teste Huntera × Vercel · etapa 2</title>
<body style="margin:0;background:#0F0F0F;color:#F5F5F5;font:16px/1.5 system-ui,sans-serif"><main style="max-width:720px;margin:0 auto;padding:24px 16px;display:flex;flex-direction:column;gap:16px">
<span style="font-size:12px;color:#A3A3A3;text-transform:uppercase">Etapa 2 · login e Jogar · região ${process.env.VERCEL_REGION || '?'} · ${seg}s</span>
<h1 style="margin:0;font-size:24px;line-height:1.2;color:${cor}">${esc(resultado)}</h1>
<ol style="margin:0;padding-left:20px;color:#D4D4D4;font-size:14px">${passos.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>
${print ? `<img src="${print}" alt="Última tela que a Vercel viu" style="width:100%;border-radius:12px;border:1px solid #2A2A2A">` : ''}
<p style="margin:0;color:#A3A3A3;font-size:14px">Cada recarga faz um login novo na conta. Rode poucas vezes.</p></main></body>`);
};
