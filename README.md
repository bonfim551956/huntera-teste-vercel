# Teste Huntera × Vercel

- `/` (etapa 1): abre a tela de login do Huntera a partir da Vercel e mostra se a Cloudflare barrou. Sem login.
- `/api/login?chave=...` (etapa 2): entra na conta (variáveis HUNTERA_EMAIL, HUNTERA_SENHA, TESTE_CHAVE), clica em Jogar com o personagem (HUNTERA_PERSONAGEM, padrão Rhukan) e sai com "continuar caçando".
