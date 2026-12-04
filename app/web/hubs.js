'use strict';
/* =========================================================================
   RLUT — estrutura de navegação no modelo do FC 26:
     • HUBS (roda no L2 / Z): Início, Jogar, Clube + Atalhos
     • abas de cada hub (L1/R1 · Q/E)
     • SECTIONS: páginas internas abertas pelo botão "Abrir …" (breadcrumb "Pai  Seção")
   Destinos ("go"):  'hub:<hub>[/<aba>]'  ou  'sec:<seção>[/<aba>]'
   Carregado depois de data.js.
   ========================================================================= */

/* ---------- Objetivos: eventos, marcos, fundamentos ---------- */
const EVENTS = [
  { id: 'neon', cat: 'events', name: 'Noites RLCS', sub: 'Evento promocional', hue: 285, ends: '6 Dias 2 Horas', objectives: [
    { t: 'Vença 3 partidas nas Batalhas de Elenco', p: [3, 3], reward: { botPack: 'pack-especial' } },
    { t: 'Marque 10 gols em qualquer modo', p: [10, 10], reward: { coins: 2500 } },
    { t: 'Jogue 5 partidas com um jogador Lendário no elenco', p: [1, 5], reward: { botPack: 'pack-tatico' } },
    { t: 'Complete todos os objetivos Noites RLCS', p: [2, 4], reward: { player: 'plr-furia-yanxnz' } } ] },
  { id: 'torneio', cat: 'events', name: 'Aquecimento do Major', sub: 'Evento ao vivo', hue: 25, ends: '1 Dia 6 Horas', objectives: [
    { t: 'Jogue 2 séries MD3 contra a IA', p: [2, 2], reward: { coins: 1500 } },
    { t: 'Vença uma série MD5 nas Batalhas de Elenco', p: [0, 1], reward: { botPack: 'pack-tatico' } },
    { t: 'Conquiste o título do Major', p: [2, 4], reward: { botPack: 'pack-premium' } } ] },
  { id: 'arena', cat: 'events', name: 'Arena da Temporada 1', sub: 'Evento cosmético', hue: 190, ends: '27 Dias', objectives: [
    { t: 'Jogue 3 partidas no seu Estádio', p: [1, 3], reward: { coins: 1000 } },
    { t: 'Personalize o escudo do clube', p: [0, 1], reward: { botPack: 'pack-basico' } } ] },
  { id: 'ms-partidas', cat: 'milestones', name: 'Marcos de Partidas', sub: 'Marcos', hue: 210, ends: 'Fim da temporada', objectives: [
    { t: 'Jogue 25 partidas em qualquer modo', p: [25, 25], reward: { botPack: 'pack-basico' } },
    { t: 'Jogue 50 partidas em qualquer modo', p: [41, 50], reward: { botPack: 'pack-especial' } },
    { t: 'Jogue 100 partidas em qualquer modo', p: [41, 100], reward: { botPack: 'pack-premium' } } ] },
  { id: 'ms-gols', cat: 'milestones', name: 'Máquina de Gols', sub: 'Marcos', hue: 15, ends: 'Fim da temporada', objectives: [
    { t: 'Marque 50 gols', p: [50, 50], reward: { coins: 3500 } },
    { t: 'Marque 25 gols aéreos', p: [9, 25], reward: { botPack: 'pack-especial' } },
    { t: 'Marque 10 gols do seu campo', p: [3, 10], reward: { botPack: 'pack-tatico' } } ] },
  { id: 'fd-basico', cat: 'foundations', name: 'O Básico', sub: 'Fundamentos', hue: 160, ends: 'Sempre disponível', objectives: [
    { t: 'Compre um jogador no Mercado de transferências', p: [1, 1], reward: { coins: 1000 } },
    { t: 'Conclua um Desafio de Montagem de Elenco', p: [0, 1], reward: { botPack: 'pack-basico' } },
    { t: 'Personalize seu Estádio', p: [0, 1], reward: { coins: 750 } } ] },
  { id: 'fd-elenco', cat: 'foundations', name: 'Fundamentos de Elenco', sub: 'Fundamentos', hue: 240, ends: 'Sempre disponível', objectives: [
    { t: 'Escale 3 jogadores RLCS no elenco ativo', p: [3, 3], reward: { botPack: 'pack-treino' } },
    { t: 'Alcance um elenco ativo com GER 80+', p: [80, 80], reward: { botPack: 'pack-especial' } } ] },
];

/* ---------- Progresso da temporada ---------- */
const SEASON = Array.from({ length: 30 }, (_, i) => {
  const lv = i + 1;
  const reward = lv % 10 === 0
    ? { player: ['plr-furia-yanxnz', 'plr-shopify-rebellion-firstkiller', 'plr-gentle-mates-vatira'][lv / 10 - 1] }
    : lv % 5 === 0 ? { botPack: 'pack-tatico' }
    : lv % 3 === 0 ? { botPack: 'pack-especial' }
    : lv % 2 ? { coins: 750 + lv * 75 }
    : { botPack: 'pack-basico' };
  return { lv, reward };
});

/* ---------- DME (Desafios de Montagem de Elenco) — elenco de 3 jogadores RLCS ---------- */
const SBCS = [
  { id: 'ply-yanxnz', cat: 'players', name: 'Craque SAM · yANXNZ', badge: 'player', player: 'plr-furia-yanxnz', desc: 'Desbloqueie yANXNZ (FURIA · 82 ATA · Antecipação+) para o seu elenco.', repeat: 1, expires: '7 Dias', reward: { player: 'plr-furia-yanxnz' },
    req: [{ type: 'rating', v: 70 }, { type: 'region', n: 2 }] },
  { id: 'ply-firstkiller', cat: 'players', name: 'Estrela NA · Firstkiller', badge: 'player', player: 'plr-shopify-rebellion-firstkiller', desc: 'Desbloqueie Firstkiller (Shopify Rebellion · 87 ATA · Trombador+).', repeat: 1, expires: '5 Dias', reward: { player: 'plr-shopify-rebellion-firstkiller' },
    req: [{ type: 'rating', v: 78 }, { type: 'minRarity', r: 'epica', n: 2 }] },
  { id: 'ply-monkeymoon', cat: 'players', name: 'Campeão Mundial · M0nkey M00n', badge: 'player', player: 'plr-karmine-corp-m0nkey-m00n', desc: 'Desbloqueie M0nkey M00n (Karmine Corp · 84 ATA · Tiki Taka+).', repeat: 1, expires: '9 Dias', reward: { player: 'plr-karmine-corp-m0nkey-m00n' },
    req: [{ type: 'rating', v: 76 }, { type: 'region', n: 2 }] },
  { id: 'ply-vatira', cat: 'players', name: 'Ícone Ultimate · Vatira', badge: 'player', player: 'plr-gentle-mates-vatira', desc: 'Desbloqueie a carta Ultimate de Vatira (Gentle Mates · 94 ATA · Tiki Taka).', repeat: 1, expires: '14 Dias', reward: { player: 'plr-gentle-mates-vatira' },
    req: [{ type: 'rating', v: 83 }, { type: 'minRarity', r: 'lendaria', n: 2 }] },
  { id: 'upg-comum', cat: 'upgrades', name: 'Melhoria Comum', badge: 'bronze', desc: 'Troque cartas Comuns por um Pacote Básico RLCS.', repeat: 99, expires: 'Nunca', reward: { botPack: 'pack-basico' },
    req: [{ type: 'rarity', r: 'comum', n: 1 }] },
  { id: 'upg-rara', cat: 'upgrades', name: 'Melhoria Rara', badge: 'silver', desc: 'Transforme cartas Raras em um Pacote Especial RLCS.', repeat: 99, expires: 'Nunca', reward: { botPack: 'pack-especial' },
    req: [{ type: 'rarity', r: 'rara', n: 2 }] },
  { id: 'upg-epica', cat: 'upgrades', name: 'Melhoria Épica 76+', badge: 'pack', desc: 'Troque um elenco forte por um Pacote Tático Elite.', repeat: 3, expires: '7 Dias', reward: { botPack: 'pack-tatico' },
    req: [{ type: 'minRarity', r: 'epica', n: 2 }, { type: 'rating', v: 76 }] },
  { id: 'upg-prime', cat: 'upgrades', name: 'Melhoria Supersonic 80+', badge: 'pack', desc: 'Um Pacote Premium Supersonic com Lendária+ garantida.', repeat: 3, expires: '3 Dias', reward: { botPack: 'pack-premium' },
    req: [{ type: 'rating', v: 80 }, { type: 'minRarity', r: 'epica', n: 2 }] },
  { id: 'fd-regiao', cat: 'foundations', name: 'Rivais Regionais', badge: 'region', desc: 'Três jogadores RLCS da mesma conferência (SAM, NA ou EU).', repeat: 1, expires: 'Nunca', reward: { botPack: 'pack-especial' },
    req: [{ type: 'region', n: 3 }] },
  { id: 'fd-time', cat: 'foundations', name: 'Companheiros de Time', badge: 'team', desc: 'Dois jogadores do mesmo time da RLCS.', repeat: 1, expires: 'Nunca', reward: { botPack: 'pack-tatico' },
    req: [{ type: 'team', n: 2 }] },
  { id: 'ex-limpeza', cat: 'exchanges', name: 'Limpeza do Clube', badge: 'coins', desc: 'Envie quaisquer três reservas por 2.500 moedas.', repeat: 99, expires: 'Nunca', reward: { coins: 2500 },
    req: [] },
];

/* ---------- Evoluções (Atributos reais RLCS até Overall 99) ---------- */
const EVOS = [
  { id: 'promessa', name: 'Promessa da Base', desc: 'Evolução de entrada estilo FC 26: transforme uma carta Prata/Bronze em titular competitivo com teto realista.', ups: { atk: 4, ctl: 4, pos: 3, con: 3 }, max: 82, maxGain: 4, levels: 3, challenges: 3, ex: 'plr-w7m-caard',
    reqs: [['Geral', 'Máx. 78'], ['Teto OVR', 'Máx. 82'], ['Ganho máx.', '+4 GER']] },
  { id: 'kaiser', name: 'Muralha da RLCS', desc: 'Reforce um goleiro do seu clube com leitura defensiva, posicionamento e consistência. Limite realista até GER 85.', ups: { def: 5, pos: 4, con: 3 }, max: 85, maxGain: 4, levels: 3, challenges: 3, ex: 'plr-kru-esports-shad',
    reqs: [['Geral', 'Máx. 81'], ['Posição', 'GOL'], ['Teto OVR', 'Máx. 85']] },
  { id: 'fab1', name: 'Fábrica 5 Estrelas', desc: 'Evolução balanceada para peças-chave do elenco: melhora ataque, controle e reação com limite de GER 86.', ups: { atk: 4, ctl: 4, rct: 3 }, max: 86, maxGain: 4, levels: 3, challenges: 3, ex: 'plr-nip-crr',
    reqs: [['Geral', 'Máx. 82'], ['Teto OVR', 'Máx. 86'], ['Ganho máx.', '+4 GER']] },
  { id: 'legado', name: 'O Legado do Maestro', desc: 'Caminho técnico para armadores criativos: controle cirúrgico, posicionamento e reação até o teto GER 87.', ups: { ctl: 4, pos: 4, rct: 3 }, max: 87, maxGain: 4, levels: 3, challenges: 4, ex: 'plr-complexity-cheese',
    reqs: [['Geral', 'Máx. 83'], ['Posição', 'ARM'], ['Teto OVR', 'Máx. 87']] },
  { id: 'aereo', name: 'Ás Supersonic', desc: 'Evolução de elite para atacantes: polimento ofensivo aéreo com limite estrito de GER 89 (sem extrapolar para 99).', ups: { atk: 5, ctl: 4, rct: 3 }, max: 89, maxGain: 4, levels: 3, challenges: 4, ex: 'plr-furia-yanxnz',
    reqs: [['Geral', 'Máx. 85'], ['Posição', 'ATA'], ['Teto OVR', 'Máx. 89']] },
];

/* ---------- Opções ---------- */
const SETTINGS = [
  { id: 'game', name: 'Ajustes de jogo', rows: [
    { id: 'cam', label: 'Câmera', values: ['Dinâmica', 'Estática', 'Cinematográfica'] },
    { id: 'diff', label: 'Dificuldade padrão (IA)', values: ['Amador', 'Semiprofissional', 'Profissional', 'Lendário'] },
    { id: 'len', label: 'Duração da partida', values: ['3 min', '5 min', '7 min'] },
    { id: 'replay', label: 'Replays de gol', values: ['Ativado', 'Desativado'] },
    { id: 'hints', label: 'Dicas na tela', values: ['Ativado', 'Desativado'] } ] },
  { id: 'ctrl', name: 'Controles', rows: [
    { id: 'vib', label: 'Vibração', values: ['Ativado', 'Desativado'] },
    { id: 'dz', label: 'Zona morta do analógico', values: ['0,05', '0,10', '0,15', '0,20'] },
    { id: 'glyph', label: 'Ícones de botão', values: ['Automático', 'PlayStation', 'Xbox', 'Teclado'] } ] },
  { id: 'av', name: 'Áudio e vídeo', rows: [
    { id: 'music', label: 'Volume da música', values: ['0', '25', '50', '75', '100'], def: 3 },
    { id: 'sfx', label: 'Efeitos sonoros', values: ['0', '25', '50', '75', '100'], def: 3 },
    { id: 'blur', label: 'Desfoque do fundo', values: ['Ativado', 'Desativado'] } ] },
];

/* ---------- Itens do clube ---------- */
const ITEMS = { title: 'Itens', sub: 'Tudo o que você tem no clube', tiles: [
  { area: '1 / 1 / 3 / 2', art: 'cards', hue: 205, kicker: 'Itens', title: 'Atletas', sub: 'Pesquise e gerencie atletas', go: 'sec:elenco/clube', default: true },
  { area: '1 / 2 / 2 / 3', art: 'pack', tier: 'promo', hue: 190, kicker: 'Itens', title: 'Meus pacotes', sub: 'Abra seus pacotes guardados', go: 'sec:loja/meus' },
  { area: '1 / 3 / 2 / 4', art: 'arena', hue: 30, kicker: 'Itens', title: 'Itens de Estádio', sub: 'Bolas, decalques e explosões', go: 'sec:estadio' },
  { area: '1 / 4 / 2 / 5', art: 'garage', hue: 280, kicker: 'Itens', title: 'Carrocerias', sub: '6 itens', act: 'items-cars' },
  { area: '2 / 2 / 3 / 3', art: 'stat', big: '14', hue: 150, kicker: 'Itens', title: 'Consumíveis', sub: 'Estilos de entrosamento e bônus', act: 'items-consumables' },
  { area: '2 / 3 / 3 / 4', art: 'chart', hue: 215, kicker: 'Transferências', title: 'Lista de transferências', sub: 'Seus atletas anunciados', go: 'sec:transferencias/lista' },
  { area: '2 / 4 / 3 / 5', art: 'stat', big: '★', hue: 330, kicker: 'Transferências', title: 'Alvos de transferências', sub: 'Atletas que você observa', go: 'sec:transferencias/alvos' },
] };

/* ---------- Cartões de prévia (abas de Início e Clube) ----------
   title / sub (teal) / desc / art (arte do cartão) / cta (botão pílula) / go (destino) */
const PV = {
  noticias: { title: 'Notícias', sub: 'Novidades do RLUT', desc: 'Bem-vindo ao RLUT! Crie seu clube, gerencie seu elenco, abra pacotes e entre em campo no Rocket League.', art: 'news', cta: 'Abrir Notícias', go: 'sec:noticias',
    img: 'assets/noticias.png', side: { img: 'assets/destaques.png', title: 'Destaques de Conteúdo', logo: true } },
  objetivos: { title: 'Objetivos', sub: 'Conclua objetivos e ganhe recompensas', desc: 'Eventos, marcos, fundamentos e o progresso da temporada em um só lugar.', art: 'objectives', cta: 'Abrir Objetivos', go: 'sec:objetivos' },
  jogar: { title: 'Jogar', sub: 'Escolha um modo de jogo', desc: 'Batalhas de Elenco, Rivals, Champions, torneios e eventos ao vivo conectados ao Rocket League.', art: 'play', cta: 'Abrir Jogar', go: 'hub:jogar' },
  clube: { title: 'Meu Clube', sub: 'club', desc: 'Identidade visual, escudo, nível, elenco, coleção e personalização completa do seu clube.', art: 'club', cta: 'Abrir Meu Clube', go: 'hub:clube' },
  perfil: { title: 'Perfil', sub: 'club', desc: 'Consulte nível do clube, moedas, quantidade de cartas, elenco atual, estatísticas e histórico de partidas.', art: 'profile', cta: 'Abrir Perfil', go: 'hub:perfil' },
  colecao: { title: 'Coleção', sub: 'Inventário do clube', desc: 'Consulte, filtre e gerencie todas as cartas pertencentes ao seu clube.', art: 'items', cta: 'Abrir Coleção', go: 'sec:colecao' },
  dme: { title: 'DME', sub: 'Desafios de Montagem de Elenco', desc: 'Troque atletas por pacotes e atletas especiais cumprindo os requisitos de cada desafio.', art: 'sbc', cta: 'Abrir DME', go: 'sec:dme' },
  transferencias: { title: 'Mercado', sub: 'Mercado de transferências', desc: 'Pesquise no mercado, acompanhe seus anúncios e seus alvos de transferência.', art: 'transfer', cta: 'Abrir Mercado', go: 'sec:transferencias' },
  loja: { title: 'Loja', sub: 'Pacotes e RL Points', desc: 'Pacotes clássicos, pacotes para você e itens de arena da temporada.', art: 'store', cta: 'Abrir Loja', go: 'sec:loja' },
  opcoes: { title: 'Opções', sub: 'Ajustes e Rocket League', desc: 'Ajustes de jogo, controles, áudio, vídeo e diagnóstico do Rocket League.', art: 'options', cta: 'Abrir Opções', go: 'sec:opcoes' },
  elenco: { title: 'Elenco', sub: 'club', desc: '', art: 'pitch', cta: 'Abrir Elenco', go: 'sec:elenco', squad: true },
  evolucoes: { title: 'Evoluções', sub: 'Suba o nível dos seus atletas', desc: 'Trilhe seu próprio caminho para o progresso. Suba o nível dos atletas do seu clube concluindo objetivos.', art: 'evo', cta: 'Abrir Evoluções', go: 'sec:evolucoes' },
  estadio: { title: 'Estádio', sub: 'Personalize seu estádio', desc: 'Arena, bola, decalques e explosões de gol do seu clube.', art: 'stadium', cta: 'Abrir Estádio', go: 'sec:estadio' },
  estatisticas: { title: 'Estatísticas de atletas', sub: 'Desempenho da temporada', desc: '', art: 'stats', cta: 'Abrir Estatísticas de atletas', go: 'sec:estatisticas' },
  placar: { title: 'Placar de líderes', sub: 'Batalhas de Elenco', desc: '', art: 'leader', cta: 'Abrir Placar de líderes', go: 'sec:placar' },
  itens: { title: 'Itens', sub: 'Seu inventário', desc: 'Atletas, pacotes guardados, itens de estádio e consumíveis.', art: 'items', cta: 'Abrir Itens', go: 'sec:itens' },
};

/* ---------- Hubs ---------- */
const HUBS = [
  { id: 'inicio', name: 'Início', tabs: [
    { id: 'noticias', name: 'Notícias', layout: 'preview', data: PV.noticias },
    { id: 'clube', name: 'Meu Clube', layout: 'preview', data: PV.clube, dot: true },
    { id: 'elenco', name: 'Elenco', layout: 'preview', data: PV.elenco },
    { id: 'loja', name: 'Loja', layout: 'preview', data: PV.loja },
    { id: 'colecao', name: 'Coleção', layout: 'preview', data: PV.colecao },
    { id: 'transferencias', name: 'Mercado', layout: 'preview', data: PV.transferencias },
    { id: 'jogar', name: 'Jogar', layout: 'preview', data: PV.jogar },
    { id: 'perfil', name: 'Perfil', layout: 'preview', data: PV.perfil },
    { id: 'objetivos', name: 'Objetivos', layout: 'preview', data: PV.objetivos, dot: true },
    { id: 'dme', name: 'DME', layout: 'preview', data: PV.dme },
    { id: 'opcoes', name: 'Opções', layout: 'preview', data: PV.opcoes },
  ] },
  { id: 'jogar', name: 'Jogar', tabs: [
    { id: 'foryou', name: 'Para você', layout: 'feature', data: FEAT([['CONTRA A IA · OFFLINE (RLBOT)', ['batalhas', 'momentos', 'draft']], ['COMPETITIVO & RLCS', ['rivals', 'champions', 'pro']]]) },
    { id: 'ai', name: 'Contra a IA', layout: 'feature', data: FEAT([['CONTRA A IA · OFFLINE (RLBOT)', ['batalhas', 'momentos', 'draft']]]) },
    { id: 'competitive', name: 'Competitivo', layout: 'feature', data: FEAT([['RANQUEADA & RLCS', ['rivals', 'champions']]]) },
    { id: 'tournaments', name: 'Torneios', layout: 'feature', data: FEAT([['TORNEIOS', ['champions', 'torneio', 'comunidade']]]) },
    { id: 'live', name: 'Eventos ao Vivo', layout: 'feature', data: FEAT([['MODOS EXTRAS · ROCKET LEAGUE', ['hoops', 'snow', 'rodizio']]]) },
    { id: 'friends', name: 'Jogue com Amizade', layout: 'feature', data: FEAT([['ONLINE (EM BREVE)', ['amistosos', 'sofa', 'coop']]]) },
    { id: 'pro', name: 'RL Pro', layout: 'feature', data: FEAT([['RL PRO', ['pro', 'avulsa']]]) },
  ] },
  { id: 'clube', name: 'Meu Clube', tabs: [
    { id: 'resumo', name: 'Visão do Clube', layout: 'club', data: {} },
    { id: 'elenco', name: 'Elenco', layout: 'preview', data: PV.elenco },
    { id: 'colecao', name: 'Coleção', layout: 'preview', data: PV.colecao },
    { id: 'estadio', name: 'Estádio', layout: 'preview', data: PV.estadio },
    { id: 'evolucoes', name: 'Evoluções', layout: 'preview', data: PV.evolucoes, dot: true },
    { id: 'estatisticas', name: 'Estatísticas', layout: 'preview', data: PV.estatisticas },
    { id: 'placar', name: 'Placar de líderes', layout: 'preview', data: PV.placar },
    { id: 'itens', name: 'Itens', layout: 'preview', data: PV.itens },
  ] },
  { id: 'perfil', name: 'Perfil', tabs: [
    { id: 'geral', name: 'Perfil do Jogador', layout: 'profile', data: {} },
    { id: 'historico', name: 'Histórico de Partidas', layout: 'history', data: {} },
  ] },
];

/* ---------- Seções (páginas internas) ---------- */
const SECTIONS = {
  noticias: { name: 'Notícias', parent: 'Início', tabs: [{ id: 'noticias', name: 'Notícias', layout: 'tiles', data: NEWS }] },
  objetivos: { name: 'Objetivos', parent: 'Início', bg: 'obj', tabs: [
    { id: 'eventos', name: 'Eventos', layout: 'events', data: { cat: 'events' } },
    { id: 'temporada', name: 'Progresso da temporada', layout: 'season', data: {} },
    { id: 'marcos', name: 'Marcos', layout: 'events', data: { cat: 'milestones' } },
    { id: 'fundamentos', name: 'Fundamentos', layout: 'events', data: { cat: 'foundations' } },
  ] },
  dme: { name: 'DME', parent: 'Início', tabs: [
    { id: 'todos', name: 'Todos', layout: 'sbc', data: { cat: null } },
    { id: 'melhorias', name: 'Melhorias', layout: 'sbc', data: { cat: 'upgrades' } },
    { id: 'atletas', name: 'Atletas', layout: 'sbc', data: { cat: 'players' } },
    { id: 'fundamentos', name: 'Fundamentos', layout: 'sbc', data: { cat: 'foundations' } },
    { id: 'trocas', name: 'Trocas', layout: 'sbc', data: { cat: 'exchanges' } },
  ] },
  transferencias: { name: 'Mercado', parent: 'Início', tabs: [
    { id: 'mercado', name: 'Mercado de transferências', layout: 'search', data: { scope: 'market', title: 'Mercado de transferências', sub: 'Pesquise no mercado para encontrar e comprar atletas' } },
    { id: 'lista', name: 'Lista de transferências', layout: 'trades', data: { kind: 'list' } },
    { id: 'alvos', name: 'Alvos de transferências', layout: 'trades', data: { kind: 'targets' } },
  ] },
  loja: { name: 'Loja', parent: 'Início', tabs: [
    { id: 'pesquisar', name: 'Pacotes RLBot', layout: 'botstore', data: {} },
    { id: 'meus', name: 'Meus pacotes', layout: 'botpacks', data: {} },
    { id: 'historico', name: 'Histórico de pacotes', layout: 'packhistory', data: {} },
    { id: 'points', name: 'RL Points', layout: 'tiles', data: POINTS },
  ] },
  colecao: { name: 'Coleção', parent: 'Meu Clube', start: 'cartas', tabs: [
    { id: 'cartas', name: 'Coleção RLBot', layout: 'collection', data: {} },
  ] },
  opcoes: { name: 'Opções', parent: 'Início', tabs: [
    ...SETTINGS.map(g => ({ id: g.id, name: g.name, layout: 'settings', data: g })),
    { id: 'rocketleague', name: 'Rocket League', layout: 'rlconfig', data: {} },
    { id: 'rlbot', name: 'Bots RLBot', layout: 'botmanager', data: {} },
    { id: 'utadmin', name: 'Admin UT', layout: 'utadmin', data: {} },
  ] },
  elenco: { name: 'Elenco', parent: 'Meu Clube', start: 'elenco', tabs: [
    { id: 'mercado', name: 'Mercado', layout: 'search', data: { scope: 'market', title: 'Mercado de transferências', sub: 'Pesquise no mercado para encontrar e comprar atletas' } },
    { id: 'elenco', name: 'Elenco', layout: 'botsquad', data: {} },
    { id: 'clube', name: 'Coleção', layout: 'collection', data: {} },
  ] },
  aimatch: { name: 'Contra a IA', parent: 'Jogar', bg: 'jogar', start: 'config', tabs: [
    { id: 'config', name: 'Selecionar Times', layout: 'aimatch', data: {} },
    { id: 'ajustes', name: 'Ajustes & Console', layout: 'aimatchsettings', data: {} },
  ] },
  momentos: { name: 'Momentos RLCS', parent: 'Jogar', bg: 'jogar', start: 'desafios', tabs: [
    { id: 'desafios', name: 'Cenários RLCS', layout: 'moments', data: {} },
  ] },
  rivals: { name: 'Divisão Rivals', parent: 'Jogar', bg: 'jogar', start: 'ranqueada', tabs: [
    { id: 'ranqueada', name: 'Ranqueada Rocket League', layout: 'rivals', data: {} },
  ] },
  champions: { name: 'RLCS Champions', parent: 'Jogar', bg: 'jogar', start: 'bracket', tabs: [
    { id: 'bracket', name: 'Brackets do Major', layout: 'champions', data: {} },
  ] },
  rlpro: { name: 'RL Pro', parent: 'Jogar', bg: 'jogar', start: 'piloto', tabs: [
    { id: 'piloto', name: 'Meu Piloto Pro', layout: 'rlpro', data: {} },
  ] },
  evolucoes: { name: 'Evoluções', parent: 'Meu Clube', bg: 'evo', start: 'disponiveis', tabs: [
    { id: 'lab', name: 'Laboratório de Estilos', layout: 'tiles', data: { title: 'Laboratório de Estilos', sub: 'Em breve: personalize estilos de jogo dos seus pilotos', tiles: [
      { area: '1 / 1 / 3 / 3', art: 'evo', hue: 170, kicker: 'Laboratório', title: 'Estilos de Jogo+', sub: 'Disponível na Temporada 2', act: 'evo-lab', default: true },
      { area: '1 / 3 / 3 / 5', art: 'chart', hue: 200, kicker: 'Laboratório', title: 'Testes de estilo', sub: 'Compare estilos antes de aplicar', act: 'evo-lab-test' } ] } },
    { id: 'disponiveis', name: 'Disponíveis', layout: 'evos', data: { kind: 'available' } },
    { id: 'ativas', name: 'Em andamento', layout: 'evos', data: { kind: 'active' } },
  ] },
  estadio: { name: 'Estádio', parent: 'Meu Clube', tabs: [{ id: 'estadio', name: 'Meu estádio', layout: 'showcase', data: { title: 'Meu Estádio', sub: 'Personalize seu clube' } }] },
  estatisticas: { name: 'Estatísticas', parent: 'Meu Clube', tabs: [{ id: 'estatisticas', name: 'Temporada', layout: 'tiles', data: STATS }] },
  placar: { name: 'Placar de líderes', parent: 'Meu Clube', tabs: [{ id: 'placar', name: 'Geral', layout: 'tiles', data: LEADERBOARDS }] },
  itens: { name: 'Itens', parent: 'Meu Clube', tabs: [{ id: 'itens', name: 'Itens', layout: 'tiles', data: ITEMS }] },
};

/* ---------- Atalhos (parte de baixo da roda de hubs) ---------- */
const SHORTCUTS = [
  { name: 'Elenco', go: 'sec:elenco' },
  { name: 'Coleção', go: 'sec:colecao' },
  { name: 'Loja', go: 'sec:loja' },
  { name: 'Mercado', go: 'sec:transferencias/mercado' },
  { name: 'Jogar contra a IA', go: 'hub:jogar/ai' },
  { name: 'Objetivos', go: 'sec:objetivos', dot: true },
  { name: 'DME', go: 'sec:dme' },
  { name: 'Estádio', go: 'sec:estadio' },
  { name: 'Opções', go: 'sec:opcoes' },
];
