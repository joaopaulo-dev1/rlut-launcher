'use strict';
/* =========================================================================
   RLUT — conteúdo base: atletas, pacotes, modos, textos (PT-BR).
   A estrutura de hubs / abas / seções fica em hubs.js.
   ========================================================================= */

const REGIONS = [
  { name: 'Europa', flag: ['#2148c9', '#f5c400'] },
  { name: 'América do Norte', flag: ['#c8102e', '#1f3a93'] },
  { name: 'América do Sul', flag: ['#009b3a', '#fedf00'] },
  { name: 'Oceania', flag: ['#012169', '#e4002b'] },
  { name: 'Oriente Médio', flag: ['#006c35', '#ffffff'] },
  { name: 'Ásia-Pacífico', flag: ['#bc002d', '#ffffff'] },
];
const LEAGUES = [
  { name: 'Liga Pro', short: 'PRO', teams: ['Nova Esports', 'Apex Motors', 'Ignite GG'] },
  { name: 'Série Challenger', short: 'CHL', teams: ['Polar Wolves', 'Redline', 'Skyward'] },
  { name: 'Circuito Aberto', short: 'ABR', teams: ['Turbo Kings', 'Zenith', 'Orbit'] },
  { name: 'Liga Academia', short: 'ACA', teams: ['Hydra', 'Cobalt', 'Static'] },
];
const CARS = ['Octane', 'Fennec', 'Dominus', 'Breakout', 'Merc', 'Takumi'];
const ROLES = { ST: 'Atacante', PL: 'Armador', GK: 'Goleiro' };
const ROLE_ABBR = { ST: 'ATA', PL: 'ARM', GK: 'GOL' };
const STAT_KEYS = ['spd', 'sho', 'pas', 'def', 'aer', 'bst'];
const STAT_LABEL = { spd: 'VEL', sho: 'CHU', pas: 'PAS', def: 'DEF', aer: 'AER', bst: 'TUR' };
const STAT_NAME = { spd: 'Velocidade', sho: 'Chute', pas: 'Passe', def: 'Defesa', aer: 'Aéreo', bst: 'Turbo' };

/* Pool de atletas (fictícios), gerado de forma determinística. */
const POOL = (() => {
  let seed = 20261130;
  const r = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const tags = ['Vortex', 'Kairo', 'Blitz', 'Nova', 'Ryze', 'Zephyr', 'Talon', 'Echo', 'Pulse', 'Drift', 'Apex', 'Rook',
    'Sable', 'Jinx', 'Orbiter', 'Frost', 'Halo', 'Kestrel', 'Lynx', 'Mako', 'Nyx', 'Onyx', 'Pyro', 'Quill', 'Rift', 'Sonic',
    'Tempo', 'Umbra', 'Vex', 'Wraith', 'Xeno', 'Yuki', 'Zinc', 'Ashen', 'Bolt', 'Cinder', 'Dash', 'Ember', 'Flux', 'Gale',
    'Hex', 'Ion', 'Juno', 'Karma', 'Loki', 'Mirage', 'Neon', 'Opal'];
  const bias = { ST: { sho: 7, spd: 3, def: -9 }, PL: { pas: 7, aer: 3, sho: -2 }, GK: { def: 9, aer: 2, sho: -9 } };
  return tags.map((name, i) => {
    const special = i % 8 === 5;
    const role = ['ST', 'PL', 'GK'][i % 3];
    const lg = LEAGUES[Math.floor(r() * LEAGUES.length)];
    const rating = special ? 85 + Math.floor(r() * 9) : 58 + Math.floor(r() * 30);
    const s = {};
    STAT_KEYS.forEach(k => { s[k] = Math.max(30, Math.min(99, Math.round(rating + (r() * 18 - 9) + (bias[role][k] || 0)))); });
    return {
      id: 'p' + i, name, role, rating, s,
      quality: special ? 'special' : rating >= 75 ? 'gold' : rating >= 65 ? 'silver' : 'bronze',
      rare: special || r() > 0.45,
      region: REGIONS[Math.floor(r() * REGIONS.length)].name,
      league: lg.name, team: lg.teams[Math.floor(r() * 3)],
      car: CARS[Math.floor(r() * CARS.length)], hue: Math.floor(r() * 360),
      price: Math.max(150, Math.round(150 * Math.pow(1.17, rating - 58) / 50) * 50),
    };
  });
})();
const PMAP = Object.fromEntries(POOL.map(p => [p.id, p]));

const START_CLUB = POOL.filter(p => p.quality !== 'special' && p.rating < 82).slice(0, 18)
  .map((p, i) => ({ id: p.id, acquired: Date.now() - i * 60e6, untradeable: i % 7 === 3, loan: i === 10 }));
const START_LINEUP = ['ST', 'PL', 'GK'].map(role =>
  START_CLUB.map(c => PMAP[c.id]).filter(p => p.role === role).sort((a, b) => b.rating - a.rating)[0].id);

/* ---------- Pacotes ---------- */
const PACKS = {
  superstars: { name: 'Pacote Superestrelas Neon', tier: 'special', coins: 150000, points: 3000, items: 5, rares: 5, expires: '6 Dias 2 Horas', remaining: 1,
    desc: 'Inclui 5 itens de atletas raros, com 1 Superestrela Neon garantida.', open: { count: 5, min: 78, special: 1 } },
  ultimate: { name: 'Pacote Supremo', tier: 'ultimate', coins: 125000, points: 2500, items: 30, rares: 30, expires: '6 Dias 2 Horas', remaining: 2,
    desc: 'Inclui 30 itens Ouro Raros, com 2 garantidos com GER 84 ou mais.', open: { count: 30, min: 75, guarantee: 84, gcount: 2 } },
  promo70: { name: 'Pacote Misto Raro Neon', tier: 'promo', coins: 70000, points: 1000, items: 12, rares: 12, expires: '4 Dias 1 Hora', remaining: 3,
    desc: 'Inclui 12 itens de atletas Ouro Raros, com 1 garantido com GER 82 ou mais.', open: { count: 12, min: 75, guarantee: 82 } },
  promo35: { name: 'Pacote Meio Misto Neon', tier: 'promo', coins: 35000, points: 500, items: 6, rares: 6, expires: '4 Dias 1 Hora', remaining: 5,
    desc: 'Inclui 6 itens de atletas Ouro Raros, com 1 garantido com GER 80 ou mais.', open: { count: 6, min: 75, guarantee: 80 } },
  jumbo: { name: 'Pacote Jumbo de Atletas Raros', tier: 'promo', coins: 100000, points: 2000, items: 24, rares: 24, expires: '4 Dias 1 Hora', remaining: 2,
    desc: 'Inclui 24 itens de atletas Ouro Raros, com 1 garantido com GER 84 ou mais.', open: { count: 24, min: 75, guarantee: 84 } },
  primeGold: { name: 'Pacote de Atletas Ouro Prime', tier: 'gold', coins: 45000, points: 600, items: 12, rares: 4, expires: '2 Dias 6 Horas', remaining: 5,
    desc: 'Inclui 12 itens de atletas Ouro, todos com GER 78 ou mais.', open: { count: 12, min: 78 } },
  raresMega: { name: 'Megapacote Raro', tier: 'promo', coins: 55000, points: 800, items: 30, rares: 10, expires: '4 Dias 1 Hora', remaining: 3,
    desc: 'Inclui 30 itens Ouro, 10 deles Raros.', open: { count: 30, min: 75 } },
  bronze: { name: 'Pacote Bronze', tier: 'bronze', coins: 750, points: 0, items: 6, rares: 0,
    desc: 'Inclui 6 itens de atletas Bronze.', open: { count: 6, min: 0, max: 64 } },
  silver: { name: 'Pacote Prata Premium', tier: 'silver', coins: 3750, points: 75, items: 12, rares: 3,
    desc: 'Inclui uma combinação de 12 itens Prata de Atleta e de Clube, com 3 itens raros.', open: { count: 6, min: 65, max: 74 } },
  gold: { name: 'Pacote Ouro', tier: 'gold', coins: 5000, points: 100, items: 6, rares: 1,
    desc: 'Inclui 6 itens de atletas Ouro, com 1 Raro.', open: { count: 6, min: 75, max: 84 } },
  premiumGold: { name: 'Pacote Ouro Premium', tier: 'gold', coins: 7500, points: 150, items: 12, rares: 3,
    desc: 'Inclui uma combinação de 12 itens Ouro de Atleta e de Clube, com 3 itens raros.', open: { count: 12, min: 75, max: 86 } },
  rareGold: { name: 'Pacote Ouro Raro', tier: 'gold', coins: 12500, points: 250, items: 6, rares: 6,
    desc: 'Inclui 6 itens de atletas Ouro Raros.', open: { count: 6, min: 75, max: 88 } },
  arenaItems: { name: 'Itens de Arena da Temporada 1', tier: 'promo', coins: 20000, points: 300, items: 3, rares: 3, players: false, expires: '27 Dias',
    desc: 'Inclui 3 itens aleatórios de arena: bolas, decalques e explosões de gol.' },
  arenaBundle: { name: 'Combo de Arena da Temporada 1', tier: 'ultimate', coins: 60000, points: 900, items: 10, rares: 10, players: false, expires: '27 Dias',
    desc: 'Libera a coleção completa de arena da Temporada 1 para o seu clube.' },
};

/* ---------- Customização do Estádio ---------- */
const CUSTOM = {
  banner: { label: 'Escudo do Clube', options: [{ name: 'Rocket United', h: 195 }, { name: 'Crimson Crest', h: 355 }, { name: 'Emerald Crest', h: 150 }, { name: 'Royal Crest', h: 262 }] },
  ball: { label: 'Bola da Partida', options: [{ name: 'Padrão', h: 205 }, { name: 'Cyber', h: 300 }, { name: 'Hoops', h: 25 }, { name: 'Snowday', h: 190 }, { name: 'Neon', h: 120 }] },
  home: { label: 'Decalque Casa', options: [{ name: 'Listras Turbo', h: 150 }, { name: 'Chamas', h: 15 }, { name: 'Relâmpago', h: 52 }, { name: 'Hexágonos', h: 210 }] },
  arena: { label: 'Arena', options: [{ name: 'Mannfield', h: 200 }, { name: 'DFH Stadium', h: 30 }, { name: 'Champions Field', h: 140 }, { name: 'Neo Tokyo', h: 300 }, { name: 'Utopia Coliseum', h: 45 }, { name: 'Urban Central', h: 225 }] },
  away: { label: 'Decalque Fora', options: [{ name: 'Meia-noite', h: 235 }, { name: 'Carbono', h: 0 }, { name: 'Pôr do Sol', h: 20 }, { name: 'Geleira', h: 190 }] },
  goal: { label: 'Explosão de Gol', options: [{ name: 'Onda de Choque', h: 190 }, { name: 'Fogos', h: 20 }, { name: 'Supernova', h: 280 }, { name: 'Pixels', h: 120 }] },
};
const CUSTOM_ORDER = ['banner', 'ball', 'home', 'arena', 'away', 'goal'];

const PROMOS = [
  { title: 'Estreia das Superestrelas RLCS', desc: 'Desbloqueie os maiores craques da RLCS na Loja, DME e Mercado de Transferências com Overall até 99.',
    ids: ['plr-gentle-mates-vatira', 'plr-gentle-mates-atow', 'plr-gentle-mates-zen', 'plr-nip-stizzy', 'plr-geng-chronic'] },
  { title: 'Destaques da América do Sul (SAM)', desc: 'FURIA, Team Secret, MIBR, paiN, KRÜ e w7m prontos para entrar em campo nas Batalhas de Elenco.',
    ids: ['plr-furia-yanxnz', 'plr-furia-swiftt', 'plr-furia-lostt', 'plr-team-secret-kv1', 'plr-team-secret-drufinho'] },
  { title: 'Craques da América do Norte (NA)', desc: 'Firstkiller, Lj, jstn., BeastMode e Atomic disponíveis com Playstyles oficiais no motor RLBot v5.',
    ids: ['plr-shopify-rebellion-firstkiller', 'plr-g2-esports-lj', 'plr-g2-esports-jstn', 'plr-geng-beastmode', 'plr-shopify-rebellion-atomic'] },
];

/* ---------- Modos (layout "feature" do hub Jogar) ----------
   Cada modo: título, linha teal, descrição, estatísticas, botão, objetivo (painel direito). */
const SB_STATS = [{ l: 'Sua classificação', v: 'Elite 3', badge: true }, { l: 'Pontos', v: '9.837', star: true }, { l: 'Recompensas em', v: '6 Dias 3 Horas' }];
const MODES = {
  torneio: { name: 'Torneio Diário', title: 'TORNEIO DIÁRIO', tag: 'Mata-mata diário • 3 rodadas • Recompensas exclusivas', hue: 42, art: 'trophy',
    desc: 'Dispute o torneio diário do Rocket League Ultimate Team contra elencos RLCS em rodadas eliminatórias.',
    stats: [{ l: 'Renova em', v: '20 Horas 42 Min', clock: true }, { l: 'Entradas', v: '3 / 3', flag: true }], cta: 'Em planejamento · Ver ideia' },
  rodizio: { name: 'Rodízio de Elenco', title: 'RODÍZIO DE ELENCO', tag: 'Elenco diferente por série • Offline RLBot', hue: 165, art: 'draft',
    desc: 'Teste combinações novas de bots RLCS e reservas a cada confronto na arena.',
    stats: [{ l: 'Melhor sequência', v: '4 Vitórias' }, { l: 'Formato', v: '3v3 Soccar' }], cta: 'Selecionar Times · Offline' },
  batalhas: { name: 'Batalhas de Elenco', title: 'BATALHAS DE ELENCO', tag: 'Contra a IA (RLBot v5) • 1v1 a 4v4 • MD1 / MD3 / MD5 / MD7', hue: 200, art: 'hero',
    desc: 'Enfrente os 21 times da RLCS (SAM, NA e EU) com seus bots do Ultimate Team no modo offline sem anti-cheat.',
    stats: SB_STATS, cta: 'Selecionar Times · Offline (RLBot)',
    obj: { title: 'Domínio das Batalhas', reward: '1 x Pacote de Atletas Ouro Prime (Inegociável)', goal: '50 vitórias nas Batalhas de Elenco', progress: [28, 50], pack: 'gold' } },
  momentos: { name: 'Momentos', title: 'MOMENTOS RLCS', tag: 'Cenários Rocket League • Regras especiais • Ganhe Estrelas', hue: 275, art: 'moments',
    desc: 'Encare desafios icônicos inspirados na RLCS: duelos 1v1, partidas sem boost, turbo ilimitado e finais épicas contra times pro.',
    stats: [{ l: 'Estrelas', v: '124', star: true }, { l: 'Desafios', v: '6 Cenários' }, { l: 'Modo', v: 'Offline RLBot' }], cta: 'Abrir Momentos RLCS',
    obj: { title: 'Colecionador de Momentos', reward: '1 x Pacote Tático Elite', goal: 'Complete desafios para ganhar Estrelas', progress: [2, 6], pack: 'gold' } },
  draft: { name: 'Draft Solo', title: 'DRAFT SOLO', tag: 'Monte um trio aleatório • 4 séries • Recompensa por vitória', hue: 160, art: 'draft',
    desc: 'Sorteie cartas de jogadores RLCS, monte um trio improvisado e avance em 4 confrontos seguidos contra a IA.',
    stats: [{ l: 'Melhor sequência', v: '3 Vitórias' }, { l: 'Entrada', v: 'Grátis' }, { l: 'Formato', v: '3v3 RLBot' }], cta: 'Jogar Draft (Prévia Offline)' },
  rivals: { name: 'Divisão Rivals', title: 'DIVISÃO RIVALS', tag: 'Ranqueada Rocket League • Bronze → Lenda Supersônica (SSL)', hue: 265, art: 'chart',
    desc: 'Suba do Bronze até Lenda Supersônica (SSL) enfrentando times RLCS escalonados ao seu MMR e desbloqueie recompensas semanais.',
    stats: [{ l: 'Patente', v: 'Diamante I', badge: true }, { l: 'MMR', v: '900' }, { l: 'Recompensas', v: 'Semanais' }], cta: 'Abrir Ranqueada Rivals',
    obj: { title: 'Escalando o MMR', reward: '1 x Pacote Tático Elite', goal: 'Vença partidas na Ranqueada Rivals', progress: [0, 5], pack: 'gold' } },
  champions: { name: 'Champions', title: 'RLCS CHAMPIONS', tag: 'Chaveamento / Brackets • Quartas MD3 · Semis MD5 · Final MD7', hue: 45, art: 'trophy',
    desc: 'Dispute o Major no formato oficial de Brackets da RLCS com 8 times. Avance das Quartas até a Grande Final MD7 pelo troféu.',
    stats: [{ l: 'Formato', v: 'Bracket 8 Times', badge: true }, { l: 'Final', v: 'MD7 RLCS' }], cta: 'Abrir Brackets RLCS',
    obj: { title: 'Campeão do Major RLCS', reward: '1 x Pacote Premium Supersonic + 15.000 Moedas', goal: 'Vença o Bracket completo (3 séries)', progress: [0, 3], pack: 'ultimate' } },
  copa: { name: 'Copa de Fim de Semana', title: 'COPA DE FIM DE SEMANA', tag: 'Mata-mata • 3v3 Soccar • RLBot Offline', hue: 205, art: 'trophy',
    desc: 'Enfrente os principais elencos do circuito em confrontos eliminatórios de fim de semana.',
    stats: [{ l: 'Títulos', v: '1' }, { l: 'Formato', v: 'MD3 / MD5' }], cta: 'Abrir Brackets RLCS' },
  comunidade: { name: 'Copas da Comunidade', title: 'COPAS DA COMUNIDADE', tag: 'Em breve • Criadas pela comunidade', hue: 95, art: 'arena',
    desc: 'Modo reservado para campeonatos e regras criadas pela comunidade. Disponível em breve.',
    stats: [{ l: 'Status', v: 'Em breve' }], cta: 'Em breve' },
  hoops: { name: 'Frenesi Hoops', title: 'FRENESI HOOPS', tag: 'Basquete 2v2 • Modo Extra Rocket League • Offline RLBot', hue: 320, art: 'hero',
    desc: 'Enterre a bola na cesta no modo Hoops 2v2 do Rocket League com bots RLBot v5.',
    stats: [{ l: 'Formato', v: '2v2 Hoops' }, { l: 'Arena', v: 'Dunk House' }], cta: 'Jogar Hoops 2v2 (Offline)',
    obj: { title: 'Finalizador Aéreo', reward: '1 x Pacote Especial RLCS', goal: 'Vença 5 partidas no modo Hoops', progress: [1, 5], pack: 'promo' } },
  snow: { name: 'Duelo na Neve', title: 'DUELO NA NEVE', tag: 'Snowday 3v3 • Física de disco • Offline RLBot', hue: 195, art: 'hero',
    desc: 'Troque a bola pelo disco de hóquei no modo Snowday 3v3 do Rocket League com bots RLBot v5.',
    stats: [{ l: 'Formato', v: '3v3 Snowday' }, { l: 'Física', v: 'Disco' }], cta: 'Jogar Snowday 3v3 (Offline)',
    obj: { title: 'Quebra-gelo', reward: '1 x Pacote Básico RLCS', goal: 'Vença 3 partidas no Snowday', progress: [0, 3], pack: 'gold' } },
  amistosos: { name: 'Amistosos Online', title: 'AMISTOSOS ONLINE', tag: 'Em breve • Requer modo Online', hue: 210, art: 'friends',
    desc: 'Desafie amizades online com seu elenco do Ultimate Team. Será liberado quando o modo online for implementado.',
    stats: [{ l: 'Status', v: 'Em breve · Online' }], cta: 'Em breve (Online)' },
  sofa: { name: 'Jogo Local', title: 'JOGO LOCAL', tag: 'Em breve • Tela dividida', hue: 140, art: 'friends',
    desc: 'Partidas locais em tela dividida. Reservado para uma atualização futura.',
    stats: [{ l: 'Status', v: 'Em breve' }], cta: 'Em breve' },
  coop: { name: 'Rivals Co-op', title: 'RIVALS CO-OP', tag: 'Em breve • Requer modo Online', hue: 260, art: 'hero',
    desc: 'Jogue em dupla online na Ranqueada Rivals. Será liberado quando o modo online for implementado.',
    stats: [{ l: 'Status', v: 'Em breve · Online' }], cta: 'Em breve (Online)' },
  pro: { name: 'RL Pro · Seu Piloto', title: 'RL PRO', tag: 'Crie seu próprio piloto • Escolha carro e arquétipo • Evolua até 99', hue: 35, art: 'garage',
    desc: 'Crie seu piloto profissional de Rocket League, escolha Octane, Fennec ou Dominus, defina seu arquétipo e evolua jogando na RLCS.',
    stats: [{ l: 'Modo', v: 'Carreira Solo', badge: true }, { l: 'Teto', v: 'OVR 99' }], cta: 'Criar / Gerenciar Piloto',
    obj: { title: 'Pro em Ascensão', reward: 'Pontos de Atributo + Moedas', goal: 'Evolua seu piloto em partidas RLCS', progress: [1, 10], pack: 'bronze' } },
  avulsa: { name: 'Partida Avulsa', title: 'PARTIDA AVULSA', tag: 'Em breve • Requer Matchmaking Online', hue: 185, art: 'hero',
    desc: 'Matchmaking rápido online sem clube. Será liberado quando o modo online for implementado.',
    stats: [{ l: 'Status', v: 'Em breve · Online' }], cta: 'Em breve (Online)' },
};
/* Linhas de tiles do layout feature: { rotulo, [ids de modo] } */
const FEAT = (rows) => ({ rows: rows.map(([label, ids]) => ({ label, ids })) });

/* ---------- Layout "tiles" ---------- */
const STATS = { title: 'Estatísticas de atletas', sub: 'O desempenho do seu clube nesta temporada', tiles: [
  { area: '1 / 1 / 2 / 2', art: 'stat', big: '214', hue: 200, kicker: 'Clube', title: 'Partidas jogadas', default: true, act: 'stats-matches' },
  { area: '1 / 2 / 2 / 3', art: 'stat', big: '131', hue: 140, kicker: 'Clube', title: 'Vitórias', act: 'stats-wins' },
  { area: '1 / 3 / 2 / 4', art: 'stat', big: '612', hue: 30, kicker: 'Clube', title: 'Gols', act: 'stats-goals' },
  { area: '1 / 4 / 2 / 5', art: 'stat', big: '1.874', hue: 280, kicker: 'Clube', title: 'Defesas', act: 'stats-saves' },
  { area: '2 / 1 / 3 / 3', art: 'chart', hue: 190, kicker: 'Artilheiro', title: 'Vortex', sub: '96 gols · 41 assistências', act: 'stats-top' },
  { area: '2 / 3 / 3 / 5', art: 'cards', hue: 220, kicker: 'Mais usado', title: 'Elenco ativo', sub: 'Veja as estatísticas de cada atleta', go: 'sec:elenco' },
] };
const LEADERBOARDS = { title: 'Placar de líderes', sub: 'Veja sua posição na comunidade', tiles: [
  { area: '1 / 1 / 3 / 3', art: 'trophy', hue: 45, kicker: 'Batalhas de Elenco', title: 'Elite 3', sub: 'Top 4% nesta semana', act: 'lb-sb', default: true },
  { area: '1 / 3 / 2 / 5', art: 'chart', hue: 210, kicker: 'Rivals', title: 'Divisão 4', sub: '1.240 de habilidade', act: 'lb-rivals' },
  { area: '2 / 3 / 3 / 4', art: 'friends', hue: 150, kicker: 'Amizades', title: 'Ranking de amizades', sub: '#2 de 14', act: 'lb-friends' },
  { area: '2 / 4 / 3 / 5', art: 'stat', big: '#18', hue: 300, kicker: 'Clube', title: 'Valor do clube', sub: 'Ranking regional', act: 'lb-value' },
] };
const POINTS = { title: 'RL Points', sub: 'A compra de pontos é feita pelo launcher', tiles: [
  { area: '1 / 1 / 3 / 2', art: 'points', big: '500', hue: 150, title: '500 RL Points', act: 'buy-points-500', default: true },
  { area: '1 / 2 / 3 / 3', art: 'points', big: '1.050', hue: 160, title: '1.050 RL Points', sub: '+50 de bônus', act: 'buy-points-1050' },
  { area: '1 / 3 / 3 / 4', art: 'points', big: '2.800', hue: 170, title: '2.800 RL Points', sub: '+300 de bônus', act: 'buy-points-2800' },
  { area: '1 / 4 / 3 / 5', art: 'points', big: '5.900', hue: 180, title: '5.900 RL Points', sub: '+900 de bônus', act: 'buy-points-5900' },
] };
const NEWS = { title: 'Notícias', sub: 'As novidades do Rocket League Ultimate Team', tiles: [
  { area: '1 / 1 / 3 / 3', art: 'hero', hue: 285, kicker: 'Nova promoção', title: 'Superestrelas Neon', sub: 'Itens raros especiais já disponíveis em pacotes e objetivos.', go: 'sec:loja', default: true },
  { area: '1 / 3 / 2 / 4', art: 'pack', tier: 'gold', hue: 40, kicker: 'Objetivos', title: 'Domínio das Batalhas', sub: '28 / 50 vitórias', go: 'sec:objetivos' },
  { area: '1 / 4 / 2 / 5', art: 'cards', hue: 205, kicker: 'Elenco', title: 'Elenco ativo', sub: 'Gerencie sua escalação 3v3', go: 'sec:elenco' },
  { area: '2 / 3 / 3 / 4', art: 'trophy', hue: 25, kicker: 'Eventos ao vivo', title: 'O Torneio Final', sub: 'Inscrições abertas', go: 'hub:jogar/live' },
  { area: '2 / 4 / 3 / 5', art: 'arena', hue: 190, kicker: 'Clube', title: 'Seu Estádio', sub: 'Personalize seu clube', go: 'sec:estadio' },
] };

/* ---------- Loja ---------- */
const STORE_BROWSE = { id: 'browse', start: 0, cats: [
  { name: 'Pacotes Clássicos', packs: ['premiumGold', 'bronze', 'gold', 'silver', 'rareGold'] },
  { name: 'Pacotes para você', packs: ['promo70', 'promo35', 'jumbo', 'primeGold', 'raresMega'], focus: 2 },
  { name: 'Destaques', packs: ['superstars', 'ultimate', 'jumbo'] },
  { name: 'Itens de Arena', packs: ['arenaItems', 'arenaBundle'] },
] };
