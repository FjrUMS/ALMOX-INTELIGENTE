import { AccessLevel } from '../types/almox';

export interface TourStep {
  id: string;
  target: string; // matches data-tour="..."
  title: string;
  description: string;
  mobileHint?: string;
  introducedAtLevel?: AccessLevel; // lower number = higher privilege where this feature becomes new/expanded
}

export interface GuideTopic {
  id: string;
  title: string;
  summary: string;
  bullets: string[];
  tip?: string;
}

export interface LevelTutorialContent {
  level: AccessLevel;
  headline: string;
  intro: string;
  tourSteps: TourStep[];
  guideTopics: GuideTopic[];
}

/**
 * Rascunho inicial para conferência do dono do app.
 * Cada nível exibe apenas as telas e ações disponíveis para aquele nível.
 */
export const TUTORIAL_CONTENT_DRAFT = true;

export const LEVEL_TUTORIALS: Record<AccessLevel, LevelTutorialContent> = {
  1: {
    level: 1,
    headline: 'Guia do Nível 1 — Coordenador',
    intro:
      'Você possui acesso completo à operação e à administração da empresa. Este guia resume o fluxo diário, a gestão de usuários e as regras de nível.',
    tourSteps: [
      {
        id: 'l1-visao',
        target: 'nav-visao_geral',
        title: 'Visão Geral do Almoxarifado',
        description:
          'Acompanhe saldos críticos, requisições pendentes, movimentações recentes e pedidos ONBOX em um único painel.',
        introducedAtLevel: 2,
      },
      {
        id: 'l1-mapa',
        target: 'nav-mapa',
        title: 'Mapa do Almoxarifado',
        description:
          'Edite corredores, prateleiras, andares e localize rapidamente qualquer material no espaço físico.',
        introducedAtLevel: 4,
      },
      {
        id: 'l1-materiais',
        target: 'nav-materiais',
        title: 'Materiais e Estoque',
        description:
          'Cadastre, edite, consulte endereços e acompanhe o estoque mínimo de todos os itens da empresa.',
        introducedAtLevel: 3,
      },
      {
        id: 'l1-usuarios',
        target: 'nav-usuarios',
        title: 'Usuários e Presença Online',
        description:
          'Gerencie todos os níveis (1 a 6), acompanhe quem está online e promova ou rebaixe usuários de Nível 1 diretamente (exclusivo para Nível 1).',
        introducedAtLevel: 1,
      },
      {
        id: 'l1-niveis',
        target: 'nav-niveis_permissoes',
        title: 'Matriz de Permissões (Controle Total)',
        description:
          'Controle completo para ajustar o que cada nível (2 a 6) pode ver, criar, editar ou exportar. O Nível 1 mantém acesso total permanente.',
        introducedAtLevel: 1,
      },
      {
        id: 'l1-historico',
        target: 'nav-historico',
        title: 'Histórico e Auditoria',
        description:
          'Consulte movimentações, auditoria geral e o registro imutável de todas as mudanças de nível.',
        introducedAtLevel: 2,
      },
      {
        id: 'l1-config',
        target: 'nav-configuracoes',
        title: 'Configurações da Empresa',
        description:
          'Nova função de Nível 1: ajuste dados cadastrais, marca, convite e regras globais da empresa.',
        introducedAtLevel: 1,
      },
      {
        id: 'l1-perfil',
        target: 'nav-perfil',
        title: 'Seu Perfil',
        description:
          'Atualize foto, nome, e-mail de contato, telefone e cargo de exibição da sua própria conta.',
      },
    ],
    guideTopics: [
      {
        id: 'l1-operacao',
        title: 'Operação e controle de estoque',
        summary: 'Acompanhe entradas, saídas, transferências, baixas e compras semanais ONBOX.',
        bullets: [
          'Use a Visão Geral para checar alertas de estoque baixo e pendências do dia.',
          'Em Materiais, mantenha código, unidade, estoque mínimo e endereço sempre preenchidos.',
          'Em Entradas e Saídas, toda movimentação registra saldo anterior e posterior automaticamente.',
          'Em Baixa, finalize as retiradas já atendidas e acompanhe itens inertes.',
        ],
        tip: 'Mantenha o endereço no Mapa atualizado para agilizar a conferência por QR Code.',
      },
      {
        id: 'l1-seguranca',
        title: 'Promoção e rebaixamento de Nível 1',
        summary: 'Regras de proteção para contas de mais alto privilégio.',
        bullets: [
          'Apenas usuários Nível 1 podem promover alguém a Nível 1 ou rebaixar outro usuário Nível 1.',
          'Qualquer Nível 1 pode rebaixar outro Nível 1 sem exceção (inclusive o último).',
          'Ninguém pode alterar o próprio nível de permissão, nem mesmo o criador da empresa.',
        ],
        tip: 'Todas as promoções e rebaixamentos ficam registrados permanentemente no Histórico.',
      },
      {
        id: 'l1-presenca',
        title: 'Status online e histórico imutável',
        summary: 'Visibilidade de uso da equipe e rastreabilidade total.',
        bullets: [
          'Em Usuários e Permissões, apenas Níveis 1 e 2 veem quem está online ou a última vez visto.',
          'Um usuário aparece como offline após cerca de 5 minutos sem atividade no app.',
          'Todas as subidas e descidas de nível ficam em Histórico → Mudanças de nível.',
          'Os registros de mudança de nível não podem ser editados nem apagados por ninguém.',
        ],
      },
      {
        id: 'l1-config',
        title: 'Personalização e configurações',
        summary: 'Ajuste identidade visual, convite e permissões dos demais níveis.',
        bullets: [
          'Em Logo e Convite, personalize a marca da empresa e o código de convite para novos membros.',
          'Em Níveis e permissões, habilite ou bloqueie recursos dos Níveis 2 a 6 conforme necessário.',
          'Em Configurações, revise os dados cadastrais da empresa.',
        ],
      },
    ],
  },
  2: {
    level: 2,
    headline: 'Guia do Nível 2 — Administrador',
    intro:
      'Você apoia a coordenação no controle completo do estoque, aprovações, relatórios e gestão dos usuários dentro das permissões liberadas pelo Nível 1.',
    tourSteps: [
      {
        id: 'l2-visao',
        target: 'nav-visao_geral',
        title: 'Visão Geral do Almoxarifado',
        description:
          'Acompanhe o resumo diário de estoque crítico, requisições e movimentações.',
        introducedAtLevel: 2,
      },
      {
        id: 'l2-materiais',
        target: 'nav-materiais',
        title: 'Materiais e Estoque',
        description:
          'Cadastre novos itens, atualize descrições e revise endereços e estoque mínimo.',
        introducedAtLevel: 3,
      },
      {
        id: 'l2-mov',
        target: 'nav-movimentacoes',
        title: 'Entradas e Saídas',
        description:
          'Registre recebimentos, retiradas e transferências mantendo o histórico sempre exato.',
        introducedAtLevel: 3,
      },
      {
        id: 'l2-req',
        target: 'nav-requisicoes',
        title: 'Requisições e Baixa',
        description:
          'Analise pedidos da equipe, atualize o status e controle o fechamento das baixas.',
        introducedAtLevel: 3,
      },
      {
        id: 'l2-usuarios',
        target: 'nav-usuarios',
        title: 'Usuários e Status Online',
        description:
          'Aprove novos membros nos níveis permitidos e acompanhe quem está online na equipe.',
        introducedAtLevel: 2,
      },
      {
        id: 'l2-niveis',
        target: 'nav-niveis_permissoes',
        title: 'Níveis e Permissões',
        description:
          'Nova função de gestão: configure o que cada nível (3 a 6) pode acessar e operar.',
        introducedAtLevel: 2,
      },
      {
        id: 'l2-relatorios',
        target: 'nav-relatorios',
        title: 'Relatórios',
        description:
          'Gere análises e acompanhe o desempenho de consumo e reposição do almoxarifado.',
        introducedAtLevel: 2,
      },
      {
        id: 'l2-perfil',
        target: 'nav-perfil',
        title: 'Seu Perfil',
        description:
          'Mantenha seus dados de contato, foto e cargo de exibição atualizados.',
      },
    ],
    guideTopics: [
      {
        id: 'l2-diaadia',
        title: 'Rotina diária de gestão',
        summary: 'Como acompanhar materiais, movimentações e pendências.',
        bullets: [
          'Comece pela Visão Geral e priorize itens zerados ou em Estoque Baixo.',
          'Confira requisições abertas e atualize o status conforme separação e atendimento.',
          'Use o leitor de QR Code para conferir saldos e endereços diretamente na prateleira.',
        ],
      },
      {
        id: 'l2-usuarios',
        title: 'Aprovação de usuários e selo de online',
        summary: 'O que você pode gerenciar na equipe.',
        bullets: [
          'Aprove ou ajuste usuários dos Níveis 3 a 6 (e Nível 2 apenas se autorizado pelo Nível 1).',
          'Você não pode promover ninguém a Nível 1, rebaixar Nível 1 nem alterar seu próprio nível.',
          'O selo online mostra quem está usando o app agora; usuários ficam offline após cerca de 5 min sem uso.',
        ],
      },
      {
        id: 'l2-auditoria',
        title: 'Histórico e relatórios',
        summary: 'Rastreie mudanças de estoque e de nível.',
        bullets: [
          'Em Histórico, consulte movimentações, mudanças de nível e ações administrativas.',
          'Use Relatórios e Google Drive (quando habilitado) para exportar dados consolidados.',
        ],
      },
    ],
  },
  3: {
    level: 3,
    headline: 'Guia do Nível 3 — Almoxarife',
    intro:
      'Você conduz a operação diária do almoxarifado: materiais, movimentações, etiquetas QR Code, requisições, baixas e solicitações ONBOX.',
    tourSteps: [
      {
        id: 'l3-mapa',
        target: 'nav-mapa',
        title: 'Mapa do Almoxarifado',
        description:
          'Localize materiais por corredor, prateleira e posição e atualize a organização física.',
        introducedAtLevel: 4,
      },
      {
        id: 'l3-materiais',
        target: 'nav-materiais',
        title: 'Gestão de Materiais',
        description:
          'Agora você pode cadastrar materiais, editar informações e ajustar endereços e mínimos.',
        introducedAtLevel: 3,
      },
      {
        id: 'l3-mov',
        target: 'nav-movimentacoes',
        title: 'Entradas, Saídas e Transferências',
        description:
          'Registre entradas de nota, saídas e transferências entre prateleiras.',
        introducedAtLevel: 3,
      },
      {
        id: 'l3-req',
        target: 'nav-requisicoes',
        title: 'Aprovar e Atender Requisições',
        description:
          'Aprove, separe e atenda os pedidos enviados pelos solicitantes.',
        introducedAtLevel: 3,
      },
      {
        id: 'l3-baixa',
        target: 'nav-baixa',
        title: 'Baixa',
        description:
          'Confirme a baixa operacional dos materiais retirados.',
        introducedAtLevel: 4,
      },
      {
        id: 'l3-qr',
        target: 'nav-qrcode',
        title: 'QR Codes e Leitor',
        description:
          'Nova função: gere etiquetas para as prateleiras e escaneie itens pelo celular.',
        introducedAtLevel: 3,
      },
      {
        id: 'l3-onbox',
        target: 'nav-onbox',
        title: 'ONBOX e Estoque Baixo',
        description:
          'Organize solicitações de reposição semanal e acompanhe alertas críticos.',
        introducedAtLevel: 3,
      },
      {
        id: 'l3-perfil',
        target: 'nav-perfil',
        title: 'Seu Perfil',
        description:
          'Atualize nome, foto, telefone, e-mail de contato e cargo informativo.',
      },
    ],
    guideTopics: [
      {
        id: 'l3-materiais',
        title: 'Cadastro e organização de materiais',
        summary: 'Mantenha o catálogo fiel ao estoque físico.',
        bullets: [
          'Antes de cadastrar um item, pesquise para evitar duplicidade de código ou nome.',
          'Preencha sempre unidade de medida, estoque mínimo e endereço no mapa.',
          'Imprima a etiqueta na aba QR Codes após cadastrar ou mover um material.',
        ],
      },
      {
        id: 'l3-fluxo',
        title: 'Atendimento de requisições e baixas',
        summary: 'Passo a passo do pedido à saída do estoque.',
        bullets: [
          'Abra Requisição de Materiais para revisar pedidos pendentes.',
          'Atualize o status durante a separação e finalize como Atendida ao entregar.',
          'Conclua o registro na aba Baixa para manter a rastreabilidade completa.',
        ],
        tip: 'Se faltar estoque para atender um pedido, sinalize no status e registre solicitação no ONBOX.',
      },
      {
        id: 'l3-onbox',
        title: 'ONBOX e Estoque Baixo',
        summary: 'Antecipe reposições antes da falta de material.',
        bullets: [
          'Acompanhe alertas críticos na aba Estoque Baixo.',
          'Em ONBOX e Solicitação ONBOX, organize pedidos de compra dentro do período semanal.',
        ],
      },
    ],
  },
  4: {
    level: 4,
    headline: 'Guia do Nível 4 — Auxiliar',
    intro:
      'Você apoia as retiradas diretas, acompanha requisições, realiza baixas liberadas e consulta o mapa e o histórico de movimentações.',
    tourSteps: [
      {
        id: 'l4-mapa',
        target: 'nav-mapa',
        title: 'Mapa do Almoxarifado',
        description:
          'Nova função: consulte a localização exata de cada item nas prateleiras.',
        introducedAtLevel: 4,
      },
      {
        id: 'l4-materiais',
        target: 'nav-materiais',
        title: 'Consulta de Materiais',
        description:
          'Veja códigos, saldos disponíveis e endereços antes da retirada.',
      },
      {
        id: 'l4-mov',
        target: 'nav-movimentacoes',
        title: 'Saídas Diretas',
        description:
          'Nova função: registre retiradas rápidas com motivo e quantidade corretos.',
        introducedAtLevel: 4,
      },
      {
        id: 'l4-req',
        target: 'nav-requisicoes',
        title: 'Requisições da Equipe',
        description:
          'Acompanhe suas requisições e os pedidos abertos da equipe.',
        introducedAtLevel: 4,
      },
      {
        id: 'l4-baixa',
        target: 'nav-baixa',
        title: 'Baixa',
        description:
          'Nova função: registre a baixa operacional quando o material for retirado.',
        introducedAtLevel: 4,
      },
      {
        id: 'l4-perfil',
        target: 'nav-perfil',
        title: 'Seu Perfil',
        description:
          'Edite seus dados pessoais de exibição sem alterar seu nível de acesso.',
      },
    ],
    guideTopics: [
      {
        id: 'l4-retirada',
        title: 'Como registrar uma retirada corretamente',
        summary: 'Garanta que o saldo do sistema bata com a prateleira.',
        bullets: [
          'Confira o código e a unidade do material em Materiais ou no Mapa.',
          'Informe a quantidade exata e o motivo/local de uso na retirada.',
          'Em caso de divergência física, avise um usuário Nível 1, 2 ou 3.',
        ],
      },
      {
        id: 'l4-requisicoes',
        title: 'Requisições e baixas',
        summary: 'Acompanhe pedidos e registre a conclusão da entrega.',
        bullets: [
          'Use Requisição de Materiais para criar novos pedidos ou consultar status.',
          'Na aba Baixa, confirme somente os itens realmente entregues.',
          'Você pode consultar Histórico e Relatórios para tirar dúvidas sobre movimentações.',
        ],
      },
    ],
  },
  5: {
    level: 5,
    headline: 'Guia do Nível 5 — Solicitante',
    intro:
      'Seu acesso é focado em consultar materiais disponíveis, enviar requisições para seu local de uso e acompanhar o andamento dos seus próprios pedidos.',
    tourSteps: [
      {
        id: 'l5-materiais',
        target: 'nav-materiais',
        title: 'Consultar Materiais',
        description:
          'Pesquise itens por nome ou código para verificar o saldo antes de solicitar.',
        introducedAtLevel: 5,
      },
      {
        id: 'l5-req',
        target: 'nav-requisicoes',
        title: 'Requisição de Materiais',
        description:
          'Crie seus pedidos informando quantidade e local de uso, e acompanhe cada etapa até a entrega.',
        introducedAtLevel: 5,
      },
      {
        id: 'l5-perfil',
        target: 'nav-perfil',
        title: 'Seu Perfil',
        description:
          'Atualize foto, nome, e-mail de contato, telefone e cargo de exibição.',
      },
      {
        id: 'l5-tutorial',
        target: 'nav-tutorial',
        title: 'Aba Tutorial',
        description:
          'Volte aqui sempre que quiser consultar o guia ou rever este passo a passo.',
      },
    ],
    guideTopics: [
      {
        id: 'l5-pedir',
        title: 'Como fazer uma requisição',
        summary: 'Passo a passo rápido para solicitar materiais.',
        bullets: [
          'Acesse Requisição de Materiais e escolha o material desejado.',
          'Informe a quantidade correta (respeitando a unidade do item) e o local de uso.',
          'Adicione observações se houver urgência ou especificação importante.',
        ],
        tip: 'Se o item não existir no catálogo, use a opção de solicitar material novo (quando disponível).',
      },
      {
        id: 'l5-acompanhar',
        title: 'Acompanhar e cancelar pedidos',
        summary: 'Entenda cada etapa da sua solicitação.',
        bullets: [
          'Os pedidos passam por Pendente → Em análise → Aprovada → Separando material → Atendida.',
          'Enquanto o pedido não for atendido, você pode cancelá-lo caso não precise mais.',
        ],
      },
    ],
  },
  6: {
    level: 6,
    headline: 'Guia do Nível 6 — Acesso Restrito',
    intro:
      'Seu acesso exibe apenas as telas e categorias de material liberadas pela administração da empresa. Veja abaixo como navegar no seu escopo.',
    tourSteps: [
      {
        id: 'l6-materiais',
        target: 'nav-materiais',
        title: 'Materiais do seu escopo',
        description:
          'Consulte apenas as categorias de material liberadas para sua conta.',
      },
      {
        id: 'l6-req',
        target: 'nav-requisicoes',
        title: 'Requisições',
        description:
          'Se liberado para seu perfil, envie e acompanhe suas próprias solicitações.',
      },
      {
        id: 'l6-relatorios',
        target: 'nav-relatorios',
        title: 'Relatórios',
        description:
          'Se habilitado, visualize indicadores restritos ao seu escopo.',
      },
      {
        id: 'l6-perfil',
        target: 'nav-perfil',
        title: 'Seu Perfil',
        description:
          'Edite seus dados de exibição (nome, foto, telefone, e-mail e cargo informativo).',
      },
      {
        id: 'l6-tutorial',
        target: 'nav-tutorial',
        title: 'Guia de Ajuda',
        description:
          'Consulte este guia ou reveja o tutorial interativo sempre que precisar.',
      },
    ],
    guideTopics: [
      {
        id: 'l6-escopo',
        title: 'Entendendo suas permissões',
        summary: 'Por que algumas abas ou itens podem não aparecer.',
        bullets: [
          'Sua conta vê somente as telas e categorias definidas pelo administrador em Usuários e Permissões.',
          'Se precisar acessar uma nova categoria ou tela, solicite a liberação ao responsável Nível 1 ou 2.',
          'O cargo exibido no seu perfil é apenas informativo e não altera suas permissões.',
        ],
      },
      {
        id: 'l6-uso',
        title: 'Consultas e pedidos',
        summary: 'Dicas para usar seu acesso com rapidez.',
        bullets: [
          'Use a busca em Materiais para localizar códigos e conferir saldos permitidos.',
          'Se a aba Requisição de Materiais estiver ativa, acompanhe o andamento dos seus pedidos por lá.',
        ],
      },
    ],
  },
};

/**
 * Retorna os passos com as funções novas ao subir de nível (fromLevel -> toLevel, onde 1 é o mais alto).
 * Se não houver passos marcados especificamente para o intervalo, retorna o tour completo do novo nível.
 */
export function getUpgradeTourSteps(fromLevel: AccessLevel, toLevel: AccessLevel): TourStep[] {
  const full = LEVEL_TUTORIALS[toLevel].tourSteps;
  if (toLevel >= fromLevel) return full;
  const newSteps = full.filter(
    (step) => step.introducedAtLevel !== undefined && step.introducedAtLevel < fromLevel
  );
  return newSteps.length > 0 ? newSteps : full;
}
