# Estado da auditoria (400 cidades)
## Salários (conceito por país)
- PT 132/132: ganho mediano mensal NUTS II, Quadros de Pessoal 2024 (GEP/INE via DREM; fonte primária por confirmar), anual = x14. Grande Lisboa 1410,28; Centro 1159,50; Pen. Setúbal 1159,48; Norte 1142,10; Alentejo 1129,15; Oeste/V. Tejo 1115,00; Madeira 1112,71; Açores 1106,35; Algarve 1100,00. Atribuição cidade -> NUTS II feita no código (função nutsDe), por confirmar concelho a concelho.
- PRESSUPOSTO: o ganho exclui subsídios de férias e Natal, incluindo em duodécimos (por confirmar na nota metodológica do GEP).
- O CSV PT anterior parecia já vir x14/12 (1159,50 x 14/12 = 1352,75 ~ 1351) e levava segunda conversão: substituído.
- Espanha 55/55: INE EAES 2024, tabela 28191 (via CSV; a API JSON deu 403), MEDIANA anual por comunidade autónoma, TODOS os trabalhadores, /12. Não comparável ao cêntimo com PT/EUA/CA (tempo completo).
- Canadá 14/14: Statistics Canada 14-10-0064, 2025, mediana semanal a tempo completo x52, / taxa média anual 2025 BCE (1,5787 CAD por EUR), /12. Toronto 70179 CAD = 44453 EUR = 3704 EUR/mês.
- EUA: BLS OEWS maio 2025, 00-0000, A_MEDIAN por CBSA, /12, taxa BCE 2025.
- Outros países: CSV/proxy por auditar. N/D: 78.
## Verificado no site real (texto, sem JavaScript)
- Metodologia com NUTS II x14/12. Achado: a secção 6 cita Numbeo 2026 como fonte de rendas e preços: auditar e substituir.
## Por fazer
- 78 N/D (Brasil, Austrália, Alemanha, França, Japão, Nórdicos, etc.): sem fontes integradas.
- Impostos, renda/custo, PPC, 9 fatores de Bem-estar: por auditar. Fotos 371/400 sem revisão visual. Cartão móvel e analisa.pt por repetir.
- Enfermagem PT: tabela SEP 2026 (base, x14), mapeamento de níveis é pressuposto; especialista não distinguido; rever com a tabela 2027 (DL 111/2024).
- Profissões: 12 nomes repetidos retirados no arranque (4303 -> 4291); pesquisa aceita feminino.
- Porto, Lisboa, Oeiras: NUTS II 2024 x racio concelho/area metropolitana 2021 (INE, via DNOTICIAS): aproximacao, rever com QP 2024 por concelho.
- IRS Jovem: decidido 30 546,45 (IAS 2027).
## Ronda 1 (2027-01-01): Brasil 6/6
- IBGE Censo 2022, SIDRA 10299, rendimento nominal MEDIANO mensal, força de trabalho ocupada, por município; x12 (sem 13.º), EUR/BRL média 2022 do BCE 5,4399. Preços de 2022, sem atualização. N/D: 78 -> 72.
## Plano de rondas (até 2027-01-05), por esta ordem
- R2 (02/01): Austrália 6, Alemanha 5, França 4, Reino Unido 3, Nova Zelândia 3.
- R3 (03/01): Nórdicos, Japão 4, Países Baixos, Emirados, Colômbia, Coreia e países com 1.
- R4 (04/01): rendas/custo/PPC/9 fatores; ranking QV.
- R5 (05/01): fotos, Taipé nan%, tiles, Pill Glide desktop, mobile 390px, favicon no Google.
## Ronda 2 (parcial)
- Reino Unido: 12 cidades com ONS ASHE 2026 (Nomis NM_99_1, mediana anual, tempo completo, local de trabalho; Londres = região). Belfast fora (Irlanda do Norte). N/D: 72 -> 69.
- Em falta na ronda 2: Austrália 6, Alemanha 5, França 4, Nova Zelândia 3 (sem fonte integrada).
