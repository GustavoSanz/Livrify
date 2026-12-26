import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import {
  AutorResumo,
  CapituloLivro,
  CategoriaLivro,
  Livro,
  ResultadoApiLivro,
} from '../models/livro.model';
import { ApiServidorService } from './api-servidor.service';
import { AuthService } from './auth.service';
import { StorageService } from './storage.service';
import {
  converterTextoEmCapitulos,
  decodificarBytesTexto,
  ehTextoComErrosOcr,
  extrairCapitulosDeEpubBuffer,
  importarLivroDeFicheiro,
  limparTextoLeitura,
} from '../utils/importador-livro';
import {
  correspondeGithubLivre,
  normalizarTextoPesquisa,
  pontuarResultadoOnline,
} from '../utils/pesquisa-livros.util';

const CHAVE_ONBOARDING = 'livrify-onboarding-visto';

interface RegistoTempoLeituraDia {
  data: string;
  segundos: number;
}

function obterDataLocalIso(): string {
  const agora = new Date();
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

export function formatarDuracaoLeitura(segundosTotais: number): string {
  const s = Math.max(0, Math.floor(segundosTotais));
  if (s < 60) {
    return `${s} seg`;
  }
  const mins = Math.floor(s / 60);
  if (mins < 60) {
    return `${mins} min`;
  }
  const horas = Math.floor(mins / 60);
  const restoMins = mins % 60;
  return restoMins > 0 ? `${horas} h ${String(restoMins).padStart(2, '0')} min` : `${horas} h`;
}
import { resolverCandidatosServidor } from '../utils/proxy-urls.util';
import { fetchComTimeout, gerarIdSeguro } from '../utils/http-compat.util';

const PROXY_FUNNEL = 'https://bina-server.taila8ef3d.ts.net/livros';
const PROXY_LOCAL = 'http://localhost:11435';

interface OpenLibraryDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  subject?: string[];
  first_sentence?: string[] | string;
  number_of_pages_median?: number;
  ia?: string[];
  ebook_access?: string;
}

interface OpenLibraryResposta {
  docs?: OpenLibraryDoc[];
}

interface GutendexLivro {
  id: number;
  title?: string;
  authors?: { name?: string; birth_year?: number | null }[];
  subjects?: string[];
  formats?: Record<string, string>;
}

interface GutendexResposta {
  results?: GutendexLivro[];
}

interface ArchiveFile {
  name?: string;
  private?: boolean | string;
}

interface ArchiveMetadata {
  files?: ArchiveFile[];
}

const CATALOGO_INICIAL: Livro[] = [
  {
    id: 'lets-do-everything',
    titulo: "Let's Do Everything and Nothing",
    autor: 'Julia Kou',
    categoria: 'Romance',
    anoPublicado: '2022',
    formato: 'EPUB',
    tamanho: '286 kb',
    sinopse:
      'A história acompanha uma mãe e a sua filha pequena ao longo de grandes aventuras ao ar livre e de momentos calmos em casa, celebrando o afeto, a imaginação e a importância de estarem juntas.',
    capaUrl: 'assets/images/capa-lets-do.png',
    totalPaginas: 223,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'Hoje',
    paraTi: true,
    tags: ['Contemporâneo', 'Família', 'Leitura Leve'],
    serie: 'Julia Kou Stories',
    capitulos: [
      {
        numero: 1,
        titulo: "Let's Do Everything and Nothing",
        subtitulo: 'A story of a mom and her daughter',
        paragrafos: [
          'A história acompanha uma mãe e a sua filha pequena ao longo de grandes aventuras ao ar livre e de momentos calmos em casa.',
          'Nas manhãs de sol, caminhavam juntas pelos trilhos perto do mar, descobrindo conchas, nuvens com formas estranhas e histórias inventadas no momento.',
          'Mesmo nos dias de chuva, a sala transformava-se num refúgio de livros abertos, chá quente e páginas sublinhadas com calma.',
          'Entre o fazer tudo e o não fazer nada, perceberam que o tempo partilhado era sempre o capítulo mais valioso do dia.',
        ],
      },
      {
        numero: 2,
        titulo: 'Pequenos Grandes Momentos',
        subtitulo: 'A story of a mom and her daughter',
        paragrafos: [
          'Ao entardecer, abriam o caderno de apontamentos para guardar frases soltas, desenhos e memórias da semana.',
          'Cada página lembrava-lhes que crescer não significa ter pressa, mas sim aprender a reparar no que importa.',
        ],
      },
      {
        numero: 3,
        titulo: 'Cartas de Verão',
        subtitulo: 'A story of a mom and her daughter',
        paragrafos: [
          'Guardavam bilhetes dobrados dentro dos livros preferidos como quem esconde pequenos tesouros para o futuro.',
          'Quando o vento soprava pela varanda, liam em voz alta os capítulos que mais as faziam rir.',
        ],
      },
    ],
  },
  {
    id: 'home-home',
    titulo: 'Home Home',
    autor: 'Julia Kou',
    categoria: 'Romance',
    anoPublicado: '2021',
    formato: 'EPUB',
    tamanho: '310 kb',
    sinopse:
      'Um romance intimista sobre raízes, pertença e as pontes emocionais que construímos entre dois lugares que chamamos de casa.',
    capaUrl: 'assets/images/capa-home-home.png',
    totalPaginas: 256,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'Hoje',
    paraTi: true,
    tags: ['Contemporâneo', 'Romance', 'Identidade'],
    serie: 'Julia Kou Stories',
    capitulos: [
      {
        numero: 1,
        titulo: 'Raízes e Regressos',
        subtitulo: 'Capítulo inicial',
        paragrafos: [
          'Há cidades que guardam a nossa voz mesmo quando partimos para longe durante anos.',
          'Ao abrir a janela de madeira antiga, o cheiro da chuva misturou-se com memórias de infância e páginas ainda por escrever.',
        ],
      },
      {
        numero: 2,
        titulo: 'Dois Fuso-Horários',
        subtitulo: 'Capítulo 2',
        paragrafos: [
          'Entre chamadas tardias e fotografias antigas, aprendemos que casa não é apenas um código postal, mas quem nos espera.',
          'Cada rua nova parecia menos estranha quando levava um pedaço da sua história no bolso.',
        ],
      },
    ],
  },
  {
    id: 'beautiful-country',
    titulo: 'In the Beautiful Country',
    autor: 'Julia Kou',
    categoria: 'Romance',
    anoPublicado: '2022',
    formato: 'EPUB',
    tamanho: '240 kb',
    sinopse: 'Uma viagem emocionante sobre coragem, identidade e esperança num novo começo.',
    capaUrl: 'assets/images/capa-beautiful-country.png',
    totalPaginas: 312,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'Ontem',
    tags: ['Contemporâneo', 'Jovem Adulto', 'Esperança'],
    serie: 'Julia Kou Stories',
    capitulos: [
      {
        numero: 1,
        titulo: 'Um Novo Horizonte',
        subtitulo: 'Parte I',
        paragrafos: [
          'Cada palavra aprendida numa nova língua parecia abrir uma porta pequena para um mundo inteiro.',
          'No final do dia, o pôr do sol pintava os telhados de dourado, prometendo que o amanhã seria mais leve.',
        ],
      },
    ],
  },
  {
    id: 'love-more-than-words',
    titulo: 'When Love Is More Than Words',
    autor: 'Julia Kou',
    categoria: 'Romance',
    anoPublicado: '2023',
    formato: 'EPUB',
    tamanho: '198 kb',
    sinopse: 'Pequenos gestos silenciosos que revelam mais do que qualquer discurso longo.',
    capaUrl: 'assets/images/capa-love-words.png',
    totalPaginas: 184,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'Esta semana',
    tags: ['Contemporâneo', 'Romance'],
    serie: 'Julia Kou Stories',
    capitulos: [
      {
        numero: 1,
        titulo: 'Silêncios que Falam',
        subtitulo: 'Prólogo',
        paragrafos: [
          'Às vezes basta pousar um livro aberto sobre a mesa e oferecer um copo de água para dizer que estamos presentes.',
          'As palavras mais verdadeiras vivem muitas vezes nas pausas entre uma frase e a seguinte.',
        ],
      },
    ],
  },
  {
    id: 'hpmor-2015',
    titulo: 'Harry Potter and the Methods of Rationality',
    autor: 'Eliezer Yudkowsky',
    categoria: 'Contemporâneo',
    anoPublicado: '2015',
    formato: 'TXT',
    tamanho: '2.9 mb',
    sinopse:
      'Versão moderna e viciante onde Harry cresce apaixonado por ciência e pensamento crítico ao entrar em Hogwarts — texto integral gratuito.',
    capaUrl: 'assets/images/capa-hpmor.jpg',
    totalPaginas: 660,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'For You',
    textoUrl: 'ia://hpmor',
    livroCompleto: true,
    paraTi: true,
    tags: ['Fantasia', 'Jovem Adulto', 'Contemporâneo'],
    serie: 'Rationality Series',
    capitulos: [
      {
        numero: 1,
        titulo: 'Chapter 1: A Day of Very Low Probability',
        subtitulo: 'Eliezer Yudkowsky',
        paragrafos: [
          'Beneath the moonlight glinting off a student’s spectacles, science and magic collide in an unexpected beginning.',
          'Carrega em Download na página do livro para descarregar todos os capítulos completos gratuitamente.',
        ],
      },
    ],
  },
  {
    id: 'rapture-of-the-nerds-2012',
    titulo: 'The Rapture of the Nerds',
    autor: 'Cory Doctorow & Charles Stross',
    categoria: 'Contemporâneo',
    anoPublicado: '2012',
    formato: 'TXT',
    tamanho: '690 kb',
    sinopse:
      'Comédia sci-fi moderna sobre inteligência artificial, tecnologia extrema e um jovem cético envolvido numa conspiração global (texto completo Creative Commons).',
    capaUrl: 'https://covers.openlibrary.org/b/id/7250370-M.jpg',
    totalPaginas: 352,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'For You',
    textoUrl: 'ia://RaptureOfTheNerds',
    livroCompleto: true,
    paraTi: true,
    tags: ['Sci-Fi', 'Humor', 'Contemporâneo'],
    capitulos: [
      {
        numero: 1,
        titulo: 'Jury Duty at the End of History',
        subtitulo: 'Cory Doctorow & Charles Stross',
        paragrafos: [
          'Huw is a technophobic twenty-something trying to live a quiet life in a world reshaped by exponential technology.',
          'Carrega em Download na página do livro para descarregar e ler o romance completo.',
        ],
      },
    ],
  },
  {
    id: 'with-a-little-help-2011',
    titulo: 'With a Little Help',
    autor: 'Cory Doctorow',
    categoria: 'Contemporâneo',
    anoPublicado: '2011',
    formato: 'TXT',
    tamanho: '520 kb',
    sinopse:
      'Coleção contemporânea de contos de ficção científica sobre juventude, cultura digital, liberdade e futuro (texto completo Creative Commons).',
    capaUrl: 'https://covers.openlibrary.org/b/id/6734116-M.jpg',
    totalPaginas: 280,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'For You',
    textoUrl: 'ia://WithALittleHelp',
    livroCompleto: true,
    paraTi: true,
    tags: ['Sci-Fi', 'Jovem Adulto', 'Contemporâneo'],
    capitulos: [
      {
        numero: 1,
        titulo: '0wnz0red',
        subtitulo: 'Cory Doctorow',
        paragrafos: [
          'In a hyper-connected city, a group of young hackers discovers what happens when code starts rewriting human habits.',
          'Carrega em Download para ler todos os contos desta coleção na íntegra.',
        ],
      },
    ],
  },
  {
    id: 'eastern-standard-tribe-2004',
    titulo: 'Eastern Standard Tribe',
    autor: 'Cory Doctorow',
    categoria: 'Contemporâneo',
    anoPublicado: '2004',
    formato: 'TXT',
    tamanho: '430 kb',
    sinopse:
      'Thriller moderno sobre fusos horários globais, cultura de trabalho remoto, infiltração digital e escolhas pessoais (texto completo Creative Commons).',
    capaUrl: 'https://covers.openlibrary.org/b/id/524280-L.jpg',
    totalPaginas: 240,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'For You',
    textoUrl: 'ia://EasternStandardTribe',
    livroCompleto: true,
    paraTi: true,
    tags: ['Sci-Fi', 'Thriller', 'Contemporâneo'],
    capitulos: [
      {
        numero: 1,
        titulo: 'Chapter 1',
        subtitulo: 'Cory Doctorow',
        paragrafos: [
          'Art lives by GMT while working across continents, caught between rival digital tribes.',
          'Carrega em Download para ler o romance completo na íntegra dentro da app.',
        ],
      },
    ],
  },
  {
    id: 'aprenda-a-programar-pt',
    titulo: 'Aprenda a Programar',
    autor: 'Henrique Dias',
    categoria: 'Contemporâneo',
    anoPublicado: '2015',
    formato: 'PDF',
    tamanho: '920 kb',
    sinopse:
      'Introdução clara e acessível à programação em português europeu (repositório aberto GitHub Free Programming Books), pronta para leitura e áudio dentro da app.',
    capaUrl: 'assets/images/capa-programacao.svg',
    totalPaginas: 120,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'GitHub Books',
    textoUrl: 'pdf://https://henriquedias.com/downloads/aprenda_a_programar.pdf',
    livroCompleto: true,
    paraTi: true,
    tags: ['Programação', 'PT-PT', 'GitHub Books'],
    capitulos: [
      {
        numero: 1,
        titulo: 'Introdução',
        subtitulo: 'Henrique Dias (PT-PT)',
        paragrafos: [
          'Guia introdutório em português sobre lógica, algoritmos e fundamentos da programação.',
          'Carrega em Download para converter o livro completo para capítulos de leitura e ouvir com Piper TTS.',
        ],
      },
    ],
  },
  {
    id: 'python-para-todos-pt',
    titulo: 'Python Para Todos',
    autor: 'Charles R. Severance',
    categoria: 'Contemporâneo',
    anoPublicado: '2018',
    formato: 'PDF',
    tamanho: '2.4 mb',
    sinopse:
      'Curso completo de Python 3 e análise de dados em língua portuguesa (licença Creative Commons, GitHub Free Programming Books).',
    capaUrl: 'assets/images/capa-python.svg',
    totalPaginas: 240,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'GitHub Books',
    textoUrl: 'pdf://https://do1.dr-chuck.com/pythonlearn/PT_br/pythonlearn.pdf',
    livroCompleto: true,
    paraTi: true,
    tags: ['Python', 'Programação', 'GitHub Books'],
    capitulos: [
      {
        numero: 1,
        titulo: 'Por que devemos aprender a programar?',
        subtitulo: 'Charles R. Severance',
        paragrafos: [
          'Aprender a pensar como programador abre portas para automatizar tarefas, analisar dados e construir aplicações modernas.',
          'Carrega em Download na página do livro para descarregar todos os capítulos na íntegra.',
        ],
      },
    ],
  },
  {
    id: 'banco-dados-usp-pt',
    titulo: 'Introdução a Banco de Dados',
    autor: 'João Eduardo Ferreira (IME-USP)',
    categoria: 'Contemporâneo',
    anoPublicado: '2016',
    formato: 'PDF',
    tamanho: '1.1 mb',
    sinopse:
      'Livro universitário aberto sobre modelação relacional, SQL, álgebra relacional e transações (GitHub Free Programming Books).',
    capaUrl: 'assets/images/capa-bd.svg',
    totalPaginas: 180,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'GitHub Books',
    textoUrl: 'pdf://https://www.ime.usp.br/~jef/apostila.pdf',
    livroCompleto: true,
    paraTi: true,
    tags: ['Bases de Dados', 'SQL', 'GitHub Books'],
    capitulos: [
      {
        numero: 1,
        titulo: 'Fundamentos de Bancos de Dados',
        subtitulo: 'IME-USP',
        paragrafos: [
          'Estudo estruturado sobre modelos entidade-relacionamento, normalização e linguagem SQL.',
          'Carrega em Download para extrair o conteúdo integral e ler offline na Livrify.',
        ],
      },
    ],
  },
  {
    id: 'down-and-out-magic-kingdom-2003',
    titulo: 'Down and Out in the Magic Kingdom',
    autor: 'Cory Doctorow',
    categoria: 'Contemporâneo',
    anoPublicado: '2003',
    formato: 'TXT',
    tamanho: '560 kb',
    sinopse:
      'Romance moderno de ficção científica num futuro onde o dinheiro deu lugar à reputação digital (Whuffie) e equipas disputam atrações clássicas — texto integral gratuito.',
    capaUrl: 'https://archive.org/services/img/DownAndOutInTheMagicKingdom',
    totalPaginas: 210,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'For You',
    textoUrl: 'ia://DownAndOutInTheMagicKingdom',
    livroCompleto: true,
    paraTi: true,
    tags: ['Sci-Fi', 'Contemporâneo', 'Jovem Adulto'],
    capitulos: [
      {
        numero: 1,
        titulo: 'Chapter 1',
        subtitulo: 'Cory Doctorow',
        paragrafos: [
          'I lived long enough to see the cure for death and to watch reputation become the only currency that mattered.',
          'Carrega em Download para obter todos os capítulos completos offline.',
        ],
      },
    ],
  },
  {
    id: 'tale-of-two-cities',
    titulo: 'A Tale of Two Cities',
    autor: 'Charles Dickens',
    categoria: 'Classics',
    anoPublicado: '1859',
    formato: 'TXT',
    tamanho: '790 kb',
    sinopse:
      'Clássico intemporal passado entre Londres e Paris em tempos de revolução, contrastes sociais e sacrifício.',
    capaUrl: 'https://www.gutenberg.org/cache/epub/98/pg98.cover.medium.jpg',
    totalPaginas: 340,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'Esta semana',
    tags: ['Contemporâneo', 'Romance'],
    serie: 'Clássicos Ilustrados',
    textoUrl: 'https://www.gutenberg.org/cache/epub/98/pg98.txt',
    livroCompleto: true,
    paraTi: true,
    capitulos: [
      {
        numero: 1,
        titulo: 'O Período',
        subtitulo: 'Livro Primeiro',
        paragrafos: [
          'Era o melhor dos tempos, era o pior dos tempos; era a idade da sabedoria, era a idade da insensatez.',
          'Era a época da crença, era a época da incredulidade; era a estação da Luz, era a estação das Trevas.',
          'Tínhamos tudo diante de nós, não tínhamos nada diante de nós.',
        ],
      },
    ],
  },
  {
    id: 'pride-and-prejudice',
    titulo: 'Pride and Prejudice',
    autor: 'Jane Austen',
    categoria: 'Romance',
    anoPublicado: '1813',
    formato: 'TXT',
    tamanho: '720 kb',
    sinopse:
      'Elizabeth Bennet e Fitzwilliam Darcy enfrentam o orgulho, os preconceitos sociais e os mal-entendidos do coração na Inglaterra georgiana.',
    capaUrl: 'https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg',
    totalPaginas: 320,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'For You',
    textoUrl: 'https://www.gutenberg.org/cache/epub/1342/pg1342.txt',
    livroCompleto: true,
    paraTi: true,
    capitulos: [
      {
        numero: 1,
        titulo: 'Chapter 1',
        subtitulo: 'Jane Austen',
        paragrafos: [
          'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.',
          'However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered the rightful property of some one or other of their daughters.',
        ],
      },
    ],
  },
  {
    id: 'os-maias-pt',
    titulo: 'Os Maias',
    autor: 'Eça de Queirós',
    categoria: 'Classics',
    anoPublicado: '1888',
    formato: 'EPUB',
    tamanho: '840 kb',
    sinopse:
      'Crónica magistral da sociedade lisboeta do século XIX centrada na família Maia e na Casa do Ramalhete — edição revista conforme o Acordo Ortográfico.',
    capaUrl: 'https://archive.org/services/img/os-maias_lusolivros',
    totalPaginas: 690,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'For You',
    textoUrl: 'ia://os-maias_lusolivros',
    livroCompleto: true,
    paraTi: true,
    tags: ['Português', 'Clássico', 'Realismo'],
    capitulos: [
      {
        numero: 1,
        titulo: 'CAPÍTULO I',
        subtitulo: 'Eça de Queirós',
        paragrafos: [
          'A casa que os Maias vieram habitar em Lisboa, no Outono de 1875, era conhecida na vizinhança da Rua de S. Francisco de Paula, e em todo o bairro das Janelas Verdes, pela Casa do Ramalhete, ou simplesmente o Ramalhete.',
          'Apesar deste fresco nome de vivenda campestre, o Ramalhete, sombrio casarão de paredes severas, com um renque de estreitas varandas de ferro no primeiro andar, e por cima uma tímida fila de janelinhas abrigadas à beira do telhado, tinha o aspeto tristonho de residência eclesiástica que competia a uma edificação do reinado da senhora D. Maria I.',
        ],
      },
    ],
  },
  {
    id: 'dom-casmurro-pt',
    titulo: 'Dom Casmurro',
    autor: 'Machado de Assis',
    categoria: 'Classics',
    anoPublicado: '1899',
    formato: 'TXT',
    tamanho: '410 kb',
    sinopse:
      'Bento Santiago revisita as memórias da sua juventude e da misteriosa Capitu numa das maiores obras da língua portuguesa.',
    capaUrl: 'https://www.gutenberg.org/cache/epub/55752/pg55752.cover.medium.jpg',
    totalPaginas: 256,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'For You',
    textoUrl: 'https://www.gutenberg.org/cache/epub/55752/pg55752.txt',
    livroCompleto: true,
    paraTi: true,
    capitulos: [
      {
        numero: 1,
        titulo: 'Do título',
        subtitulo: 'Machado de Assis',
        paragrafos: [
          'Uma noite destas, vindo da cidade para o Engenho Novo, encontrei no trem da Central um rapaz aqui do bairro, que eu conheço de vista e de chapéu.',
          'Não consultes dicionários. Casmurro não está aqui no sentido que eles lhe dão, mas no que lhe pôs o vulgo de homem calado e metido consigo.',
        ],
      },
    ],
  },
  {
    id: 'sherlock-holmes',
    titulo: 'The Adventures of Sherlock Holmes',
    autor: 'Arthur Conan Doyle',
    categoria: 'Action',
    anoPublicado: '1892',
    formato: 'TXT',
    tamanho: '590 kb',
    sinopse:
      'Doze mistérios brilhantes resolvidos pelo detetive mais célebre de Baker Street e pelo fiel Dr. Watson.',
    capaUrl: 'https://www.gutenberg.org/cache/epub/1661/pg1661.cover.medium.jpg',
    totalPaginas: 307,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'For You',
    textoUrl: 'https://www.gutenberg.org/cache/epub/1661/pg1661.txt',
    livroCompleto: true,
    paraTi: true,
    capitulos: [
      {
        numero: 1,
        titulo: 'A Scandal in Bohemia',
        subtitulo: 'Arthur Conan Doyle',
        paragrafos: [
          'To Sherlock Holmes she is always the woman. I have seldom heard him mention her under any other name.',
          'In his eyes she eclipses and predominates the whole of her sex.',
        ],
      },
    ],
  },
  {
    id: 'frankenstein',
    titulo: 'Frankenstein',
    autor: 'Mary Shelley',
    categoria: 'Action',
    anoPublicado: '1818',
    formato: 'TXT',
    tamanho: '440 kb',
    sinopse:
      'Victor Frankenstein desafia os limites da ciência ao criar vida, desencadeando uma perseguição trágica pelo Ártico.',
    capaUrl: 'https://www.gutenberg.org/cache/epub/84/pg84.cover.medium.jpg',
    totalPaginas: 280,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'For You',
    textoUrl: 'https://www.gutenberg.org/cache/epub/84/pg84.txt',
    livroCompleto: true,
    paraTi: true,
    capitulos: [
      {
        numero: 1,
        titulo: 'Letter 1',
        subtitulo: 'Mary Shelley',
        paragrafos: [
          'You will rejoice to hear that no disaster has accompanied the commencement of an enterprise which you have regarded with such evil forebodings.',
        ],
      },
    ],
  },
  {
    id: 'alice-wonderland',
    titulo: "Alice's Adventures in Wonderland",
    autor: 'Lewis Carroll',
    categoria: 'Classics',
    anoPublicado: '1865',
    formato: 'TXT',
    tamanho: '180 kb',
    sinopse:
      'Ao seguir um coelho branco apressado, Alice cai numa toca e descobre um mundo cheio de enigmas e personagens excêntricos.',
    capaUrl: 'https://www.gutenberg.org/cache/epub/11/pg11.cover.medium.jpg',
    totalPaginas: 192,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'For You',
    textoUrl: 'https://www.gutenberg.org/cache/epub/11/pg11.txt',
    livroCompleto: true,
    paraTi: true,
    capitulos: [
      {
        numero: 1,
        titulo: 'Down the Rabbit-Hole',
        subtitulo: 'Lewis Carroll',
        paragrafos: [
          'Alice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do.',
          'Suddenly a White Rabbit with pink eyes ran close by her.',
        ],
      },
    ],
  },
  {
    id: 'dracula',
    titulo: 'Dracula',
    autor: 'Bram Stoker',
    categoria: 'Action',
    anoPublicado: '1897',
    formato: 'TXT',
    tamanho: '860 kb',
    sinopse:
      'Jonathan Harker viaja até aos Cárpatos para tratar de negócios com o misterioso Conde Drácula, sem imaginar o terror que o espera.',
    capaUrl: 'https://www.gutenberg.org/cache/epub/345/pg345.cover.medium.jpg',
    totalPaginas: 418,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'For You',
    textoUrl: 'https://www.gutenberg.org/cache/epub/345/pg345.txt',
    livroCompleto: true,
    paraTi: true,
    capitulos: [
      {
        numero: 1,
        titulo: "Jonathan Harker's Journal",
        subtitulo: 'Bram Stoker',
        paragrafos: [
          '3 May. Bistritz. — Left Munich at 8:35 P.M., on 1st May, arriving at Vienna early next morning; should have arrived at 6:46, but train was an hour late.',
        ],
      },
    ],
  },
  {
    id: 'conde-monte-cristo',
    titulo: 'The Count of Monte Cristo',
    autor: 'Alexandre Dumas',
    categoria: 'Action',
    anoPublicado: '1844',
    formato: 'TXT',
    tamanho: '1.2 mb',
    sinopse: 'Aventura épica de traição, fuga, mistério e justiça planeada ao milímetro.',
    capaUrl: 'https://www.gutenberg.org/cache/epub/1184/pg1184.cover.medium.jpg',
    totalPaginas: 410,
    paginaAtual: 1,
    descarregado: false,
    adicionadoEm: 'Este mês',
    textoUrl: 'https://www.gutenberg.org/cache/epub/1184/pg1184.txt',
    livroCompleto: true,
    paraTi: true,
    capitulos: [
      {
        numero: 1,
        titulo: 'Marseilles — The Arrival',
        subtitulo: 'Aventura',
        paragrafos: [
          'On the 24th of February, 1815, the look-out at Notre-Dame de la Garde signalled the three-master, the Pharaon from Smyrna, Trieste, and Naples.',
        ],
      },
    ],
  },
];

@Injectable({ providedIn: 'root' })
export class LivrosService {
  private readonly storage = inject(StorageService);
  private readonly auth = inject(AuthService);
  private readonly api = inject(ApiServidorService);

  private readonly livrosSignal = signal<Livro[]>([]);
  private readonly segundosHojeSignal = signal<number>(0);
  private readonly segundosSessaoSignal = signal<number>(0);
  private readonly carregadoParaUtilizador = signal<string | null>(null);
  private dataTempoAtual = obterDataLocalIso();

  constructor() {
    effect(() => {
      const userId = this.auth.utilizador()?.id ?? null;
      const carregado = untracked(() => this.carregadoParaUtilizador());
      if (carregado !== null && carregado !== (userId ?? 'anonimo')) {
        this.limparEstadoEmMemoria();
      }
    });
  }

  private limparEstadoEmMemoria(): void {
    this.livrosSignal.set([]);
    this.segundosHojeSignal.set(0);
    this.segundosSessaoSignal.set(0);
    this.carregadoParaUtilizador.set(null);
  }

  readonly livros = this.livrosSignal.asReadonly();
  readonly segundosHoje = this.segundosHojeSignal.asReadonly();
  readonly segundosSessao = this.segundosSessaoSignal.asReadonly();
  readonly minutosHoje = computed(() => Math.floor(this.segundosHojeSignal() / 60));
  readonly tempoLeituraHojeFormatado = computed(() => formatarDuracaoLeitura(this.segundosHojeSignal()));

  readonly recentementeLidos = computed(() =>
    [...this.livrosSignal()]
      .filter((l) => l.ultimaLeituraEm || l.descarregado)
      .sort((a, b) => (b.ultimaLeituraEm ?? '').localeCompare(a.ultimaLeituraEm ?? ''))
      .slice(0, 12),
  );

  /** Sugestões curadas "For You" priorizando livros recentes e completos */
  readonly paraTi = computed(() => {
    const lista = this.livrosSignal();
    const destacados = lista.filter((l) => l.paraTi || l.livroCompleto);
    const base = destacados.length > 0 ? destacados : lista;
    return [...base]
      .sort((a, b) => {
        const anoA = Number.parseInt(a.anoPublicado, 10) || 0;
        const anoB = Number.parseInt(b.anoPublicado, 10) || 0;
        return anoB - anoA;
      })
      .slice(0, 12);
  });

  readonly livrosEmProgresso = computed(
    () => this.livrosSignal().filter((l) => l.paginaAtual > 1 || l.descarregado).length,
  );

  readonly autores = computed<AutorResumo[]>(() => {
    const mapa = new Map<string, Livro[]>();
    for (const livro of this.livrosSignal()) {
      const lista = mapa.get(livro.autor) ?? [];
      lista.push(livro);
      mapa.set(livro.autor, lista);
    }
    return [...mapa.entries()]
      .map(([nome, lista]) => ({
        nome,
        totalLivros: lista.length,
        capas: lista.slice(0, 2).map((l) => l.capaUrl),
      }))
      .sort((a, b) => b.totalLivros - a.totalLivros || a.nome.localeCompare(b.nome));
  });

  readonly tagsUnicas = computed(() => {
    const mapa = new Map<string, number>();
    for (const livro of this.livrosSignal()) {
      for (const tag of livro.tags ?? [livro.categoria]) {
        mapa.set(tag, (mapa.get(tag) ?? 0) + 1);
      }
    }
    return [...mapa.entries()]
      .map(([nome, total]) => ({ nome, total }))
      .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
  });

  readonly seriesUnicas = computed(() => {
    const mapa = new Map<string, Livro[]>();
    for (const livro of this.livrosSignal()) {
      const s = livro.serie?.trim();
      if (!s) continue;
      const lista = mapa.get(s) ?? [];
      lista.push(livro);
      mapa.set(s, lista);
    }
    return [...mapa.entries()]
      .map(([nome, livros]) => ({ nome, total: livros.length, capa: livros[0]?.capaUrl }))
      .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
  });

  async onboardingVisto(): Promise<boolean> {
    return this.storage.obter<boolean>(CHAVE_ONBOARDING, false);
  }

  async marcarOnboardingVisto(): Promise<void> {
    await this.storage.guardar(CHAVE_ONBOARDING, true);
  }

  async carregar(forcarServidor = false): Promise<void> {
    const userId = this.auth.utilizador()?.id ?? 'anonimo';
    if (!forcarServidor && this.carregadoParaUtilizador() === userId && this.livrosSignal().length > 0) {
      return;
    }
    if (this.carregadoParaUtilizador() !== userId) {
      this.limparEstadoEmMemoria();
    }

    const chave = this.chaveLivros();
    const guardados = await this.storage.obter<Livro[]>(chave, []);
    const mesclados = this.mesclarCatalogo(guardados);
    await this.storage.guardar(chave, mesclados);

    const registoTempo = await this.storage.obter<RegistoTempoLeituraDia | null>(this.chaveMinutos(), null);
    const hojeIso = obterDataLocalIso();
    this.dataTempoAtual = hojeIso;
    const segsLocais = registoTempo?.data === hojeIso ? Math.max(0, Math.round(registoTempo.segundos || 0)) : 0;
    this.livrosSignal.set(mesclados);
    this.segundosHojeSignal.set(segsLocais);
    this.carregadoParaUtilizador.set(userId);

    if (this.auth.modoServidor()) {
      try {
        const res = await this.api.pedido<{
          livros: Livro[];
          minutosHoje?: number;
          segundosHoje?: number;
          dataLeitura?: string | null;
        }>('/api/livros');

        if (res.dataLeitura === hojeIso && typeof res.segundosHoje === 'number') {
          const melhor = Math.max(segsLocais, Math.round(res.segundosHoje));
          this.segundosHojeSignal.set(melhor);
          await this.storage.guardar(this.chaveMinutos(), { data: hojeIso, segundos: melhor });
        }

        if (res.livros.length > 0) {
          const finais = this.mesclarCatalogo(res.livros);
          await this.storage.guardar(chave, finais);
          this.livrosSignal.set(finais);
        } else {
          await this.api.pedido('/api/livros/lote', {
            metodo: 'PUT',
            corpo: { livros: mesclados },
          });
        }
      } catch {
        // Mantém os dados locais em cache se o servidor não responder
      }
    }
  }

  obterPorId(id: string): Livro | undefined {
    return this.livrosSignal().find((l) => l.id === id);
  }

  livrosDoAutor(nomeAutor: string): Livro[] {
    return this.livrosSignal().filter((l) => l.autor.toLowerCase() === nomeAutor.toLowerCase());
  }

  async descarregarLivro(id: string): Promise<void> {
    await this.carregar();
    const alvo = this.obterPorId(id);
    if (!alvo) {
      return;
    }

    let capitulos = alvo.capitulos;
    let totalPaginas = alvo.totalPaginas;

    if (alvo.textoUrl && (alvo.capitulos.length <= 2 || !alvo.descarregado || ehTextoComErrosOcr(alvo.capitulos))) {
      if (alvo.textoUrl.startsWith('ia://')) {
        const iaId = alvo.textoUrl.slice(5);
        const capsIa = await this.obterCapitulosInternetArchive(iaId, alvo.titulo, alvo.autor);
        if (capsIa.length > 0) {
          capitulos = capsIa;
          totalPaginas = Math.max(
            capsIa.length * 10,
            capsIa.reduce((acc, c) => acc + c.paragrafos.length, 0),
          );
        }
      } else {
        const textoReal = await this.obterTextoLivro(alvo.textoUrl);
        const extraidos = converterTextoEmCapitulos(textoReal, alvo.titulo, alvo.autor);
        if (extraidos.length > 0) {
          capitulos = extraidos;
          totalPaginas = Math.max(
            extraidos.length * 10,
            extraidos.reduce((acc, c) => acc + c.paragrafos.length, 0),
          );
        }
      }
    }

    const atualizados = this.livrosSignal().map((livro) =>
      livro.id === id
        ? {
            ...livro,
            capitulos,
            totalPaginas,
            descarregado: true,
            ultimaLeituraEm: new Date().toISOString(),
          }
        : livro,
    );
    await this.guardarLivros(atualizados);
    const livroAtualizado = atualizados.find((l) => l.id === id);
    if (livroAtualizado) {
      void this.sincronizarLivroCloud(livroAtualizado);
    }
  }

  reiniciarSessaoLeitura(): void {
    this.segundosSessaoSignal.set(0);
  }

  async adicionarSegundosLeituraAtiva(segundos: number, sincronizarServidor = false): Promise<void> {
    const inc = Math.max(0, Math.round(segundos));
    if (inc === 0 && !sincronizarServidor) {
      return;
    }

    const hojeIso = obterDataLocalIso();
    if (this.dataTempoAtual !== hojeIso) {
      this.dataTempoAtual = hojeIso;
      this.segundosHojeSignal.set(0);
    }

    const totalHoje = this.segundosHojeSignal() + inc;
    this.segundosHojeSignal.set(totalHoje);
    if (inc > 0) {
      this.segundosSessaoSignal.set(this.segundosSessaoSignal() + inc);
    }

    await this.storage.guardar(this.chaveMinutos(), { data: hojeIso, segundos: totalHoje });

    if (sincronizarServidor && this.auth.modoServidor()) {
      try {
        await this.api.pedido('/api/perfil/minutos', {
          metodo: 'PUT',
          corpo: {
            minutosHoje: Math.floor(totalHoje / 60),
            segundosHoje: totalHoje,
            dataLeitura: hojeIso,
          },
        });
      } catch {
        // Mantém tempo acumulado localmente caso o servidor esteja offline
      }
    }
  }

  async registarLeitura(
    id: string,
    paginaAtual: number,
    _minutosExtras = 0,
    ultimoCapitulo?: number,
  ): Promise<void> {
    await this.carregar();
    const agora = new Date().toISOString();
    const atualizados = this.livrosSignal().map((livro) =>
      livro.id === id
        ? {
            ...livro,
            descarregado: true,
            paginaAtual: Math.max(1, Math.min(paginaAtual, livro.totalPaginas)),
            ...(typeof ultimoCapitulo === 'number'
              ? { ultimoCapitulo: Math.max(0, Math.min(ultimoCapitulo, Math.max(0, livro.capitulos.length - 1))) }
              : {}),
            ultimaLeituraEm: agora,
          }
        : livro,
    );
    await this.guardarLivros(atualizados);

    const livroAtualizado = atualizados.find((l) => l.id === id);
    if (livroAtualizado) {
      void this.sincronizarLivroCloud(livroAtualizado);
    }
  }

  /**
   * Remove o texto offline pesado de um livro já descarregado mantendo o registo no catálogo.
   */
  async libertarOfflineLivro(id: string): Promise<void> {
    await this.carregar();
    const base = CATALOGO_INICIAL.find((l) => l.id === id);
    const atualizados = this.livrosSignal().map((livro) => {
      if (livro.id !== id) return livro;
      const capitulosMinimos = base
        ? base.capitulos
        : [
            {
              numero: 1,
              titulo: livro.titulo,
              subtitulo: livro.autor,
              paragrafos: [
                'Texto offline removido para libertar espaço. Carrega em Download para voltar a descarregar quando precisares.',
              ],
            },
          ];
      return {
        ...livro,
        descarregado: false,
        paginaAtual: 1,
        ultimoCapitulo: 0,
        capitulos: capitulosMinimos,
      };
    });
    await this.guardarLivros(atualizados);
  }

  async importarFicheiroLocal(ficheiro: File): Promise<Livro> {
    await this.carregar();
    const novo = await importarLivroDeFicheiro(ficheiro);
    await this.guardarLivros([novo, ...this.livrosSignal()]);
    void this.sincronizarLivroCloud(novo);
    return novo;
  }

  /**
   * Pesquisa livros completos (Internet Archive / Gutendex) e catálogo moderno (Open Library).
   */
  async pesquisarOpenLibrary(
    termo: string,
    modo: 'todos' | 'contemporaneos' | 'completos' = 'todos',
  ): Promise<ResultadoApiLivro[]> {
    const query = termo.trim();
    if (!query) {
      return [];
    }

    const tarefas: Promise<ResultadoApiLivro[]>[] = [
      this.pesquisarCatalogoOpenLibrary(query, modo),
      this.pesquisarGitHubLivros(query),
    ];
    if (modo !== 'contemporaneos') {
      tarefas.push(this.pesquisarGutendex(query));
    }

    const resultados = await Promise.allSettled(tarefas);
    const combinados: { item: ResultadoApiLivro; indice: number }[] = [];
    for (const res of resultados) {
      if (res.status === 'fulfilled') {
        res.value.forEach((item, idx) => combinados.push({ item, indice: idx }));
      }
    }

    if (combinados.length === 0 && resultados.every((r) => r.status === 'rejected')) {
      throw new Error('Não foi possível consultar as APIs de livros.');
    }

    const baseModo =
      modo === 'completos'
        ? combinados.filter((entrada) => entrada.item.livroCompleto)
        : combinados;

    const listaTrabalho = modo === 'completos' ? baseModo : combinados;

    const vistos = new Map<string, { item: ResultadoApiLivro; indice: number; pontos: number }>();
    for (const { item, indice } of listaTrabalho) {
      const chave = `${normalizarTextoPesquisa(item.titulo)}|${normalizarTextoPesquisa(item.autor)}`;
      const pontos = pontuarResultadoOnline(item, query, modo, indice);
      const atual = vistos.get(chave);
      if (!atual || pontos > atual.pontos || (item.livroCompleto && !atual.item.livroCompleto && pontos >= atual.pontos - 10)) {
        vistos.set(chave, { item, indice, pontos });
      }
    }

    return [...vistos.values()]
      .sort((a, b) => b.pontos - a.pontos || a.indice - b.indice)
      .map((entrada) => entrada.item)
      .slice(0, 14);
  }

  private async pesquisarGutendex(query: string): Promise<ResultadoApiLivro[]> {
    let dados: GutendexResposta | null = null;
    const urlDireto = `https://gutendex.com/books?search=${encodeURIComponent(query)}`;

    if (Capacitor.isNativePlatform()) {
      try {
        const res = await CapacitorHttp.get({
          url: urlDireto,
          connectTimeout: 10000,
          readTimeout: 12000,
        });
        if (res.status >= 200 && res.status < 300) {
          dados =
            typeof res.data === 'string'
              ? (JSON.parse(res.data) as GutendexResposta)
              : (res.data as GutendexResposta);
        }
      } catch {
        // fallback abaixo via proxy Funnel
      }
    }

    if (!dados) {
      const proxyUrls = this.obterEndpointsProxy(`/pesquisar?q=${encodeURIComponent(query)}`);
      const urls = Capacitor.isNativePlatform() ? proxyUrls : [urlDireto, ...proxyUrls];

      for (const url of urls) {
        try {
          const r = await fetchComTimeout(url, {}, 12000);
          if (r.ok) {
            dados = (await r.json()) as GutendexResposta;
            break;
          }
        } catch {
          // tenta próximo
        }
      }
    }

    return (dados?.results ?? [])
      .map((livro): ResultadoApiLivro | null => {
        if (!livro.title) {
          return null;
        }
        const formats = livro.formats ?? {};
        const urlTxt =
          formats['text/plain; charset=utf-8'] ||
          formats['text/plain; charset=us-ascii'] ||
          formats['text/plain'] ||
          `https://www.gutenberg.org/ebooks/${livro.id}.txt.utf-8`;

        return {
          chaveApi: `gutenberg-${livro.id}`,
          titulo: livro.title,
          autor: livro.authors?.[0]?.name ?? 'Autor desconhecido',
          anoPublicado: livro.authors?.[0]?.birth_year
            ? `Séc. ${Math.floor(livro.authors[0].birth_year / 100) + 1}`
            : 'Domínio Público',
          capaUrl: formats['image/jpeg'] || 'assets/images/capa-padrao.svg',
          categoria: this.mapearCategoria(livro.subjects),
          textoUrl: urlTxt,
          livroCompleto: true,
        };
      })
      .filter((item): item is ResultadoApiLivro => item !== null)
      .slice(0, 8);
  }

  private async pesquisarCatalogoOpenLibrary(
    query: string,
    modo: 'todos' | 'contemporaneos' | 'completos',
  ): Promise<ResultadoApiLivro[]> {
    const qCompleta = modo === 'completos' ? `${query} ebook_access:public` : query;

    const url =
      `https://openlibrary.org/search.json?q=${encodeURIComponent(qCompleta)}` +
      '&limit=18&fields=key,title,author_name,first_publish_year,cover_i,subject,first_sentence,number_of_pages_median,ia,ebook_access';

    let dados: OpenLibraryResposta | null = null;
    if (Capacitor.isNativePlatform()) {
      try {
        const res = await CapacitorHttp.get({
          url,
          connectTimeout: 10000,
          readTimeout: 12000,
        });
        if (res.status >= 200 && res.status < 300) {
          dados =
            typeof res.data === 'string'
              ? (JSON.parse(res.data) as OpenLibraryResposta)
              : (res.data as OpenLibraryResposta);
        }
      } catch {
        // fallback abaixo via fetch padrão
      }
    }

    if (!dados) {
      const proxyUrls = this.obterEndpointsProxy(`/openlibrary?q=${encodeURIComponent(qCompleta)}`);
      const candidatos = Capacitor.isNativePlatform() ? proxyUrls : [url, ...proxyUrls];
      for (const endpoint of candidatos) {
        try {
          const resposta = await fetchComTimeout(endpoint, {}, 10000);
          if (resposta.ok) {
            dados = (await resposta.json()) as OpenLibraryResposta;
            break;
          }
        } catch {
          // tenta próximo fallback via proxy Funnel
        }
      }
    }

    if (!dados) {
      throw new Error('Não foi possível contactar a Open Library.');
    }

    const qNorm = normalizarTextoPesquisa(query);
    const docsMapeados = (dados.docs ?? [])
      .filter((doc) => Boolean(doc.title))
      .map((doc, indice) => {
        const frase = Array.isArray(doc.first_sentence)
          ? doc.first_sentence[0]
          : doc.first_sentence;
        const ehMaiasDoc =
          /\bos\s+maias\b/i.test(doc.title ?? '') &&
          /queir/i.test(doc.author_name?.[0] ?? '');
        const iaPreferido = ehMaiasDoc
          ? 'os-maias_lusolivros'
          : doc.ia && doc.ia.length > 0
            ? (doc.ia.find((id) => id.endsWith('gut')) ??
                doc.ia.find((id) => !id.startsWith('bwb_') && !id.includes('librivox')) ??
                doc.ia[0])
            : undefined;
        const iaPublico = doc.ebook_access === 'public' ? iaPreferido : undefined;

        return {
          chaveApi: doc.key ?? `ol-${indice}-${Date.now()}`,
          titulo: ehMaiasDoc ? 'Os Maias' : (doc.title ?? 'Sem título'),
          autor: ehMaiasDoc ? 'Eça de Queirós' : (doc.author_name?.[0] ?? 'Autor desconhecido'),
          anoPublicado: doc.first_publish_year ? String(doc.first_publish_year) : 'N/D',
          capaUrl: ehMaiasDoc
            ? 'https://archive.org/services/img/os-maias_lusolivros'
            : doc.cover_i
              ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
              : iaPreferido
                ? `https://archive.org/services/img/${iaPreferido}`
                : 'assets/images/capa-padrao.svg',
          categoria: this.mapearCategoria(doc.subject, doc.first_publish_year),
          textoUrl: iaPublico ? `ia://${iaPublico}` : undefined,
          livroCompleto: Boolean(iaPublico),
          primeiraFrase: frase,
          totalPaginas: doc.number_of_pages_median,
        };
      });

    if ((qNorm.includes('maias') || (qNorm.includes('eca') && qNorm.includes('queir'))) && !docsMapeados.some((d) => d.textoUrl === 'ia://os-maias_lusolivros')) {
      docsMapeados.unshift({
        chaveApi: '/works/OL846545W',
        titulo: 'Os Maias',
        autor: 'Eça de Queirós',
        anoPublicado: '1888',
        capaUrl: 'https://archive.org/services/img/os-maias_lusolivros',
        categoria: 'Classics',
        textoUrl: 'ia://os-maias_lusolivros',
        livroCompleto: true,
        primeiraFrase:
          'A casa que os Maias vieram habitar em Lisboa, no Outono de 1875, era conhecida pela Casa do Ramalhete.',
        totalPaginas: 690,
      });
    }

    return docsMapeados;
  }

  async importarDaApi(item: ResultadoApiLivro): Promise<Livro> {
    await this.carregar();
    const existente = this.livrosSignal().find(
      (l) =>
        l.titulo.toLowerCase() === item.titulo.toLowerCase() &&
        l.autor.toLowerCase() === item.autor.toLowerCase(),
    );
    if (existente) {
      return existente;
    }

    const paragrafosIniciais = item.livroCompleto
      ? ['Carrega em Download na página anterior para descarregar o texto completo deste livro.']
      : [
          item.primeiraFrase ||
            `Primeiras notas sobre "${item.titulo}", obra de ${item.autor} (${item.anoPublicado}).`,
          'Nota: livros protegidos por direitos de autor não disponibilizam texto integral grátis online; podes ainda assim guardar notas e citações sobre este livro no TextBook.',
        ];

    const novo: Livro = {
      id: `api-${gerarIdSeguro()}`,
      titulo: item.titulo,
      autor: item.autor,
      categoria: item.categoria,
      anoPublicado: item.anoPublicado,
      formato: item.livroCompleto ? 'TXT' : 'EPUB',
      tamanho: item.livroCompleto ? 'Livro completo' : 'Amostra',
      sinopse: item.livroCompleto
        ? `Livro completo em domínio público (${item.titulo}, de ${item.autor}). Carrega em Download para obter os capítulos reais e ler na íntegra.`
        : `Registo de catálogo da Open Library (${item.titulo}, de ${item.autor}, ${item.anoPublicado}).`,
      capaUrl: item.capaUrl,
      totalPaginas: item.totalPaginas ?? 180,
      paginaAtual: 1,
      descarregado: false,
      adicionadoEm: 'Hoje',
      textoUrl: item.textoUrl,
      livroCompleto: item.livroCompleto,
      tags: [item.categoria, ...(Number.parseInt(item.anoPublicado, 10) >= 2000 ? ['Contemporâneo'] : [])],
      capitulos: [
        {
          numero: 1,
          titulo: item.titulo,
          subtitulo: `Por ${item.autor}`,
          paragrafos: paragrafosIniciais,
        },
      ],
    };

    await this.guardarLivros([novo, ...this.livrosSignal()]);
    void this.sincronizarLivroCloud(novo);
    return novo;
  }

  private mesclarCatalogo(guardados: Livro[]): Livro[] {
    if (guardados.length === 0) {
      return CATALOGO_INICIAL;
    }

    const datasSeedLegadas = new Set([
      '2026-11-27T10:00:00.000Z',
      '2026-11-27T09:30:00.000Z',
      '2026-11-26T20:00:00.000Z',
      '2026-11-27T08:15:00.000Z',
    ]);
    const porId = new Map(CATALOGO_INICIAL.map((c) => [c.id, c]));
    const osMaiasBase = porId.get('os-maias-pt');
    const atualizados = guardados
      .filter((livro) => livro.id !== 'blindsight-2006')
      .map((livro) => {
        const base = porId.get(livro.id);
        const eraSeedLegado = Boolean(livro.ultimaLeituraEm && datasSeedLegadas.has(livro.ultimaLeituraEm));
        if (!base) {
          const ehOsMaias =
            /\bos\s+maias\b/i.test(livro.titulo) && /queir/i.test(livro.autor);
          if (ehOsMaias && osMaiasBase && (livro.textoUrl !== osMaiasBase.textoUrl || ehTextoComErrosOcr(livro.capitulos))) {
            return {
              ...livro,
              textoUrl: osMaiasBase.textoUrl,
              capaUrl: osMaiasBase.capaUrl,
              formato: 'EPUB' as const,
              livroCompleto: true,
              descarregado: false,
              capitulos: osMaiasBase.capitulos,
            };
          }
          return {
            ...livro,
            textoUrl: livro.textoUrl === 'ia://blindsight00watt' ? undefined : livro.textoUrl,
          };
        }
        return {
          ...livro,
          ...(eraSeedLegado
            ? {
                paginaAtual: 1,
                descarregado: false,
                ultimaLeituraEm: undefined,
              }
            : {}),
          titulo: base.titulo,
          autor: base.autor,
          capaUrl: base.capaUrl,
          textoUrl: base.textoUrl,
          livroCompleto: base.livroCompleto,
          paraTi: base.paraTi,
          tags: livro.tags ?? base.tags,
          serie: livro.serie ?? base.serie,
        };
      });

    const idsExistentes = new Set(atualizados.map((l) => l.id));
    const novos = CATALOGO_INICIAL.filter((l) => !idsExistentes.has(l.id));
    return [...atualizados, ...novos];
  }

  private async pesquisarGitHubLivros(query: string): Promise<ResultadoApiLivro[]> {
    const endpoints = this.obterEndpointsProxy(`/github-livros?q=${encodeURIComponent(query)}`);

    for (const url of endpoints) {
      try {
        const res = await fetchComTimeout(url, {}, 10000);
        if (res.ok) {
          const dados = (await res.json()) as { results?: ResultadoApiLivro[] };
          if (Array.isArray(dados?.results)) {
            return dados.results.filter((item) => correspondeGithubLivre(item, query));
          }
        }
      } catch {
        // tenta próximo endpoint
      }
    }
    return [];
  }

  private async obterTextoLivro(textoUrl: string): Promise<string> {
    if (textoUrl.startsWith('ia://')) {
      const iaId = textoUrl.slice(5);
      return this.obterTextoInternetArchive(iaId);
    }
    if (textoUrl.startsWith('pdf://')) {
      const pdfUrl = textoUrl.slice(6);
      return this.obterTextoPdfProxy(pdfUrl);
    }
    return this.obterTextoUrlDireta(textoUrl);
  }

  private obterEndpointsProxy(caminho: string): string[] {
    return resolverCandidatosServidor(PROXY_FUNNEL, PROXY_LOCAL).map((base) => `${base}${caminho}`);
  }

  private async obterTextoPdfProxy(pdfUrl: string): Promise<string> {
    const proxies = this.obterEndpointsProxy(`/pdf-texto?url=${encodeURIComponent(pdfUrl)}`);

    for (const endpoint of proxies) {
      try {
        const resposta = await fetchComTimeout(endpoint, {}, 45000);
        if (resposta.ok) {
          const texto = await resposta.text();
          if (texto.length > 200) {
            return texto;
          }
        }
      } catch {
        // tenta próximo endpoint
      }
    }

    throw new Error('Não foi possível extrair o texto deste PDF do GitHub agora.');
  }

  private async obterCapitulosInternetArchive(
    iaId: string,
    titulo: string,
    autor: string,
  ): Promise<CapituloLivro[]> {
    let temTxtSemOcr = false;
    let nomeEpubPreferido: string | undefined;

    try {
      let files: ArchiveFile[] | undefined;
      if (Capacitor.isNativePlatform()) {
        const metaRes = await CapacitorHttp.get({
          url: `https://archive.org/metadata/${encodeURIComponent(iaId)}/files`,
          connectTimeout: 10000,
          readTimeout: 10000,
        });
        const meta = (typeof metaRes.data === 'string' ? JSON.parse(metaRes.data) : metaRes.data) as {
          result?: ArchiveFile[];
        };
        files = meta.result;
      } else {
        const resMeta = await fetchComTimeout(
          `https://archive.org/metadata/${encodeURIComponent(iaId)}/files`,
          {},
          10000,
        );
        if (resMeta.ok) {
          const meta = (await resMeta.json()) as { result?: ArchiveFile[] };
          files = meta.result;
        }
      }

      if (files?.length) {
        temTxtSemOcr = files.some(
          (f) => f.name?.endsWith('.txt') && !f.name.endsWith('_djvu.txt') && !f.private && f.private !== 'true',
        );
        const epubs = files.filter(
          (f) => f.name && /\.epub$/i.test(f.name) && !f.private && f.private !== 'true',
        );
        nomeEpubPreferido =
          epubs.find((f) => !/images|hocr/i.test(f.name!))?.name ?? epubs[0]?.name;
      }
    } catch {
      // Fallback via proxy /ia-epub para casos sem metadata direta
    }

    if (!temTxtSemOcr && (nomeEpubPreferido || iaId === 'os-maias_lusolivros')) {
      const epubBuf = await this.baixarBufferEpubArchive(iaId, nomeEpubPreferido);
      if (epubBuf) {
        const extraido = await extrairCapitulosDeEpubBuffer(epubBuf, titulo, autor);
        if (extraido.capitulos.length > 0) {
          return extraido.capitulos;
        }
      }
    }

    const textoReal = await this.obterTextoInternetArchive(iaId);
    return converterTextoEmCapitulos(textoReal, titulo, autor);
  }

  private async baixarBufferEpubArchive(
    iaId: string,
    nomeArquivo?: string,
  ): Promise<ArrayBuffer | null> {
    if (Capacitor.isNativePlatform() && nomeArquivo) {
      try {
        const dlRes = await CapacitorHttp.get({
          url: `https://archive.org/download/${encodeURIComponent(iaId)}/${encodeURIComponent(nomeArquivo)}`,
          responseType: 'arraybuffer',
          connectTimeout: 15000,
          readTimeout: 25000,
        });
        if (dlRes.status >= 200 && dlRes.status < 300 && typeof dlRes.data === 'string' && dlRes.data.length > 100) {
          const bin = atob(dlRes.data);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) {
            bytes[i] = bin.charCodeAt(i);
          }
          return bytes.buffer;
        }
      } catch {
        // Fallback abaixo via proxy Funnel
      }
    }

    for (const endpoint of this.obterEndpointsProxy(`/ia-epub?id=${encodeURIComponent(iaId)}`)) {
      try {
        const res = await fetchComTimeout(endpoint, {}, 25000);
        if (res.ok) {
          const buf = await res.arrayBuffer();
          if (buf.byteLength > 200) {
            return buf;
          }
        }
      } catch {
        // Tenta próximo proxy
      }
    }
    return null;
  }

  private async obterTextoInternetArchive(iaId: string): Promise<string> {
    if (Capacitor.isNativePlatform()) {
      try {
        const metaRes = await CapacitorHttp.get({
          url: `https://archive.org/metadata/${encodeURIComponent(iaId)}`,
          connectTimeout: 12000,
          readTimeout: 12000,
        });
        const meta = (
          typeof metaRes.data === 'string' ? JSON.parse(metaRes.data) : metaRes.data
        ) as ArchiveMetadata;
        const ficheiros = (meta.files ?? []).filter(
          (f) => f.name?.endsWith('.txt') && !f.private && f.private !== 'true',
        );
        const escolhido = ficheiros.find((f) => !f.name?.endsWith('_djvu.txt')) ?? ficheiros[0];
        if (escolhido?.name) {
          const dlRes = await CapacitorHttp.get({
            url: `https://archive.org/download/${encodeURIComponent(iaId)}/${encodeURIComponent(escolhido.name)}`,
            responseType: 'text',
            connectTimeout: 15000,
            readTimeout: 20000,
          });
          if (dlRes.status >= 200 && dlRes.status < 300 && typeof dlRes.data === 'string' && dlRes.data.length > 300) {
            return this.limparCabecalhoLivro(dlRes.data);
          }
        }
      } catch {
        // Fallback abaixo via proxy Funnel
      }
    }

    const proxies = this.obterEndpointsProxy(`/ia-texto?id=${encodeURIComponent(iaId)}`);

    for (const endpoint of proxies) {
      try {
        const resposta = await fetchComTimeout(endpoint, {}, 20000);
        if (resposta.ok) {
          const buf = new Uint8Array(await resposta.arrayBuffer());
          const texto = decodificarBytesTexto(buf);
          if (texto.length > 300) {
            return this.limparCabecalhoLivro(texto);
          }
        }
      } catch {
        // Tenta próximo proxy
      }
    }

    throw new Error('Não foi possível descarregar o texto completo do livro.');
  }

  private async obterTextoUrlDireta(url: string): Promise<string> {
    if (Capacitor.isNativePlatform()) {
      try {
        const res = await CapacitorHttp.get({
          url,
          responseType: 'text',
          headers: { 'User-Agent': 'Livrify/1.4 (Android; Ionic)', Accept: 'text/plain, */*' },
          connectTimeout: 12000,
          readTimeout: 20000,
        });
        if (res.status >= 200 && res.status < 300 && typeof res.data === 'string' && res.data.length > 300) {
          return this.limparCabecalhoLivro(res.data);
        }
      } catch {
        // Fallback abaixo via proxy Funnel
      }
    }

    const proxies = this.obterEndpointsProxy(`/texto?url=${encodeURIComponent(url)}`);

    for (const endpoint of proxies) {
      try {
        const resposta = await fetchComTimeout(endpoint, {}, 20000);
        if (resposta.ok) {
          const buf = new Uint8Array(await resposta.arrayBuffer());
          const texto = decodificarBytesTexto(buf);
          if (texto.length > 300) {
            return this.limparCabecalhoLivro(texto);
          }
        }
      } catch {
        // Tenta próximo proxy
      }
    }

    throw new Error('Não foi possível descarregar o texto completo do livro.');
  }

  private limparCabecalhoLivro(bruto: string): string {
    return limparTextoLeitura(bruto);
  }

  private mapearCategoria(subjects?: string[], ano?: number): Exclude<CategoriaLivro, 'All'> {
    const texto = (subjects ?? []).join(' ').toLowerCase();
    if (texto.includes('action') || texto.includes('adventure') || texto.includes('thriller') || texto.includes('sci-fi') || texto.includes('fantasy')) {
      return 'Action';
    }
    if (ano && ano >= 2000) {
      return 'Contemporâneo';
    }
    if (texto.includes('classic') || texto.includes('history')) {
      return 'Classics';
    }
    return 'Romance';
  }

  private async sincronizarLivroCloud(livro: Livro, minutosHoje?: number): Promise<void> {
    if (!this.auth.modoServidor()) {
      return;
    }

    try {
      await this.api.pedido(`/api/livros/${encodeURIComponent(livro.id)}`, {
        metodo: 'PUT',
        corpo: { livro },
      });
      if (typeof minutosHoje === 'number') {
        await this.api.pedido('/api/perfil/minutos', {
          metodo: 'PUT',
          corpo: { minutosHoje },
        });
      }
    } catch {
      // Cache local já foi atualizada
    }
  }

  private async guardarLivros(lista: Livro[]): Promise<void> {
    await this.storage.guardar(this.chaveLivros(), lista);
    this.livrosSignal.set(lista);
  }

  private chaveLivros(): string {
    const id = this.auth.utilizador()?.id ?? 'anonimo';
    return `livrify-livros-${id}`;
  }

  private chaveMinutos(): string {
    const id = this.auth.utilizador()?.id ?? 'anonimo';
    return `livrify-tempo-leitura-${id}`;
  }
}
