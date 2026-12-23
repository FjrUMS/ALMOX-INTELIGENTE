export type PlanType = 'Starter' | 'Pro' | 'Enterprise';
export type MemberStatus = 'pending' | 'approved' | 'suspended';
export type MapElementType =
  | 'aisle'
  | 'rack'
  | 'shelf'
  | 'position'
  | 'receiving'
  | 'shipping'
  | 'storage'
  | 'obstacle'
  | 'wall'
  | 'entrance';

export interface MapFloor {
  id: string;
  name: string;
  order: number;
}

export const DEFAULT_MAP_FLOORS: MapFloor[] = [
  { id: 'terreo', name: 'Térreo', order: 0 },
];

export type MovementType = 'entrada' | 'saida' | 'transferencia' | 'ajuste';

export type RequisitionStatus =
  | 'Pendente'
  | 'Em análise'
  | 'Aprovada'
  | 'Separando material'
  | 'Atendida'
  | 'Recusada'
  | 'Cancelada';

export type WriteOffStatus = 'pendente' | 'realizada';
export type EffectiveWriteOffStatus = 'pendente' | 'inerte' | 'realizada';

export const WRITE_OFF_INERTE_MS = 5 * 24 * 60 * 60 * 1000; // 5 dias

export type AlertCriticality = 'Zerado' | 'Crítico' | 'Baixo';

export type AccessLevel = 1 | 2 | 3 | 4 | 5 | 6;

export const ACCESS_LEVELS: AccessLevel[] = [1, 2, 3, 4, 5, 6];

export type LevelRoleId =
  | 'nivel_1'
  | 'nivel_2'
  | 'nivel_3'
  | 'nivel_4'
  | 'nivel_5'
  | 'nivel_6';

export const LEVEL_ROLE_IDS: Record<AccessLevel, LevelRoleId> = {
  1: 'nivel_1',
  2: 'nivel_2',
  3: 'nivel_3',
  4: 'nivel_4',
  5: 'nivel_5',
  6: 'nivel_6',
};

export interface RolePermissions {
  canViewMap: boolean;
  canEditMap: boolean;
  canViewMaterials: boolean;
  canManageMaterials: boolean;
  canMoveStock: boolean;
  canDirectWithdraw: boolean;
  canViewLowStock: boolean;
  canViewHistory: boolean;
  canViewReports: boolean;
  canExportReports: boolean;
  canUseGoogleDrive: boolean;
  canCreateRequisition: boolean;
  canViewOwnRequisitions: boolean;
  canViewAllRequisitions: boolean;
  canApproveRequisition: boolean;
  canChangeRequisitionStatus: boolean;
  canCancelRequisition: boolean;
  canViewWriteOff: boolean;
  canManageWriteOff: boolean;
  canManageInerte: boolean;
  canUseOnbox: boolean;
  canManageOnbox: boolean;
  canViewOnboxPeriods: boolean;
  canViewQRCodes: boolean;
  canManageUsers: boolean;
  canManageLevel2: boolean;
  canManageBrandInvite: boolean;
  canManageSettings: boolean;
  canUseAI: boolean;
}

export interface CustomRole {
  id: string;
  name: string;
  description?: string;
  permissions: RolePermissions;
  allowedCategories?: string[];
  isSystem: boolean;
  updatedAt?: unknown;
}

export interface Company {
  id: string;
  name: string;
  cnpj?: string;
  inviteCode: string;
  plan: PlanType;
  maxUsers: number;
  maxMaterials: number;
  primaryColor: string;
  logoUrl?: string;
  backgroundUrl?: string;
  alertEmail?: string;
  aislePrefix?: string;
  mapWidth?: number;
  mapHeight?: number;
  mapFloors?: MapFloor[];
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CompanyMember {
  uid: string;
  companyId: string;
  displayName: string;
  email: string;
  role: string;
  status: MemberStatus;
  jobTitle?: string;
  department?: string;
  photoUrl?: string;
  phone?: string;
  lastLevel1AuthId?: string;
  accessLevel?: AccessLevel;
  allowedCategories?: string[];
  allowedScreens?: AppTab[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserDirectory {
  uid: string;
  displayName: string;
  email: string;
  activeCompanyId?: string;
  companyIds: string[];
  updatedAt?: unknown;
}

export const ONLINE_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutos
export const PRESENCE_HEARTBEAT_MS = 60 * 1000; // no máximo 1 gravação por minuto
export const IDLE_OVERLAY_MS = 20 * 1000; // 20 segundos sem atividade
export const BUILDING_BUILD_DURATION_MS = 5 * 60 * 1000; // 5 minutos por prédio
export const MAX_CITY_BUILDINGS = 7; // limite entre 6 e 8 prédios

export interface UserPresence {
  uid: string;
  companyId: string;
  lastSeenAt?: unknown;
}

export interface TutorialState {
  uid: string;
  companyId: string;
  completedLevels: number[];
  lastKnownLevel?: AccessLevel;
  updatedAt?: unknown;
}

export interface MapElement {
  id: string;
  companyId: string;
  type: MapElementType;
  label: string;
  code?: string;
  floorId?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  aisleName?: string;
  shelvesCount?: number;
  positionsCount?: number;
  updatedAt?: unknown;
}

export interface Material {
  id: string;
  companyId: string;
  name: string;
  code: string;
  normalizedCode: string;
  description?: string;
  category: string;
  unit: string;
  allowDecimal: boolean;
  quantity: number;
  minQuantity: number;
  aisle?: string;
  rack?: string;
  shelf?: string;
  position?: string;
  mapElementId?: string;
  qrCodeValue: string;
  responsibleName: string;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StockMovement {
  id: string;
  companyId: string;
  materialId: string;
  materialName: string;
  materialCode: string;
  unit: string;
  type: MovementType;
  quantity: number;
  previousBalance: number;
  newBalance: number;
  reason: string;
  responsibleName: string;
  responsibleUid: string;
  previousLocation?: string;
  newLocation?: string;
  requisitionId?: string;
  requisitionNumber?: string;
  notes?: string;
  createdAt?: unknown;
}

export interface MaterialRequisition {
  id: string;
  companyId: string;
  number: string;
  materialId: string;
  materialName: string;
  materialCode: string;
  unit: string;
  quantity: number;
  usageLocation: string;
  notes?: string;
  requesterUid: string;
  requesterName: string;
  status: RequisitionStatus;
  statusNote?: string;
  linkedMovementId?: string;
  handledByUid?: string;
  handledByName?: string;
  isNewMaterial?: boolean;
  writeOffStatus?: WriteOffStatus;
  writeOffAt?: unknown;
  writeOffByUid?: string;
  writeOffByName?: string;
  writeOffNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OnboxRequest {
  id: string;
  companyId: string;
  number: string;
  materialId: string;
  materialName: string;
  materialCode: string;
  isNewMaterial?: boolean;
  unit: string;
  quantity: number;
  usageLocation: string;
  notes?: string;
  requesterUid: string;
  requesterName: string;
  status: RequisitionStatus;
  statusNote?: string;
  handledByUid?: string;
  handledByName?: string;
  periodKey: string;
  periodStart: string;
  periodEnd: string;
  periodLabel: string;
  periodShortLabel: string;
  deferredAfterCutoff?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LowStockAlert {
  id: string;
  companyId: string;
  materialId: string;
  materialName: string;
  materialCode: string;
  unit?: string;
  currentQuantity: number;
  minQuantity: number;
  location?: string;
  criticality: AlertCriticality;
  acknowledged: boolean;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  companyId: string;
  actorUid: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt?: unknown;
}

export interface LevelChangeLog {
  id: string;
  companyId: string;
  changedByUid: string;
  changedByName: string;
  targetUid: string;
  targetName: string;
  previousLevel: AccessLevel;
  newLevel: AccessLevel;
  createdAt?: unknown;
}

export type AppTab =
  | 'visao_geral'
  | 'mapa'
  | 'materiais'
  | 'movimentacoes'
  | 'requisicoes'
  | 'baixa'
  | 'onbox'
  | 'solicitacao_onbox'
  | 'qrcode'
  | 'estoque_baixo'
  | 'historico'
  | 'relatorios'
  | 'google_drive'
  | 'ia'
  | 'perfil'
  | 'tutorial'
  | 'usuarios'
  | 'niveis_permissoes'
  | 'logo_empresa'
  | 'configuracoes';

// ---- Default Permissions by Access Level (Nível 1 to Nível 6) ----

// Nível 1 — Coordenador (acesso total permanente, imutável)
export const DEFAULT_LEVEL_1_PERMISSIONS: RolePermissions = {
  canViewMap: true,
  canEditMap: true,
  canViewMaterials: true,
  canManageMaterials: true,
  canMoveStock: true,
  canDirectWithdraw: true,
  canViewLowStock: true,
  canViewHistory: true,
  canViewReports: true,
  canExportReports: true,
  canUseGoogleDrive: true,
  canCreateRequisition: true,
  canViewOwnRequisitions: true,
  canViewAllRequisitions: true,
  canApproveRequisition: true,
  canChangeRequisitionStatus: true,
  canCancelRequisition: true,
  canViewWriteOff: true,
  canManageWriteOff: true,
  canManageInerte: true,
  canUseOnbox: true,
  canManageOnbox: true,
  canViewOnboxPeriods: true,
  canViewQRCodes: true,
  canManageUsers: true,
  canManageLevel2: true,
  canManageBrandInvite: true,
  canManageSettings: true,
  canUseAI: true,
};

// Nível 2 — Administrador (acesso total às funções, gerencia Níveis 3 a 6)
export const DEFAULT_LEVEL_2_PERMISSIONS: RolePermissions = {
  canViewMap: true,
  canEditMap: true,
  canViewMaterials: true,
  canManageMaterials: true,
  canMoveStock: true,
  canDirectWithdraw: true,
  canViewLowStock: true,
  canViewHistory: true,
  canViewReports: true,
  canExportReports: true,
  canUseGoogleDrive: true,
  canCreateRequisition: true,
  canViewOwnRequisitions: true,
  canViewAllRequisitions: true,
  canApproveRequisition: true,
  canChangeRequisitionStatus: true,
  canCancelRequisition: true,
  canViewWriteOff: true,
  canManageWriteOff: true,
  canManageInerte: true,
  canUseOnbox: true,
  canManageOnbox: true,
  canViewOnboxPeriods: true,
  canViewQRCodes: true,
  canManageUsers: true,
  canManageLevel2: false,
  canManageBrandInvite: true,
  canManageSettings: true,
  canUseAI: true,
};

// Nível 3 — Almoxarife (operação completa, sem gerenciar usuários/permissões/configurações)
export const DEFAULT_LEVEL_3_PERMISSIONS: RolePermissions = {
  canViewMap: true,
  canEditMap: true,
  canViewMaterials: true,
  canManageMaterials: true,
  canMoveStock: true,
  canDirectWithdraw: true,
  canViewLowStock: true,
  canViewHistory: true,
  canViewReports: true,
  canExportReports: true,
  canUseGoogleDrive: true,
  canCreateRequisition: true,
  canViewOwnRequisitions: true,
  canViewAllRequisitions: true,
  canApproveRequisition: true,
  canChangeRequisitionStatus: true,
  canCancelRequisition: true,
  canViewWriteOff: true,
  canManageWriteOff: true,
  canManageInerte: false,
  canUseOnbox: true,
  canManageOnbox: true,
  canViewOnboxPeriods: true,
  canViewQRCodes: true,
  canManageUsers: false,
  canManageLevel2: false,
  canManageBrandInvite: false,
  canManageSettings: false,
  canUseAI: true,
};

// Nível 4 — Auxiliar do almoxarife (consulta, solicitações, baixa e saídas)
export const DEFAULT_LEVEL_4_PERMISSIONS: RolePermissions = {
  canViewMap: true,
  canEditMap: false,
  canViewMaterials: true,
  canManageMaterials: false,
  canMoveStock: false,
  canDirectWithdraw: true,
  canViewLowStock: false,
  canViewHistory: true,
  canViewReports: true,
  canExportReports: false,
  canUseGoogleDrive: false,
  canCreateRequisition: true,
  canViewOwnRequisitions: true,
  canViewAllRequisitions: true,
  canApproveRequisition: false,
  canChangeRequisitionStatus: false,
  canCancelRequisition: true,
  canViewWriteOff: true,
  canManageWriteOff: true,
  canManageInerte: false,
  canUseOnbox: false,
  canManageOnbox: false,
  canViewOnboxPeriods: false,
  canViewQRCodes: false,
  canManageUsers: false,
  canManageLevel2: false,
  canManageBrandInvite: false,
  canManageSettings: false,
  canUseAI: false,
};

// Nível 5 — Solicitante (apenas pesquisa materiais para solicitar e acompanha próprias requisições)
export const DEFAULT_LEVEL_5_PERMISSIONS: RolePermissions = {
  canViewMap: false,
  canEditMap: false,
  canViewMaterials: true,
  canManageMaterials: false,
  canMoveStock: false,
  canDirectWithdraw: false,
  canViewLowStock: false,
  canViewHistory: false,
  canViewReports: false,
  canExportReports: false,
  canUseGoogleDrive: false,
  canCreateRequisition: true,
  canViewOwnRequisitions: true,
  canViewAllRequisitions: false,
  canApproveRequisition: false,
  canChangeRequisitionStatus: false,
  canCancelRequisition: true,
  canViewWriteOff: false,
  canManageWriteOff: false,
  canManageInerte: false,
  canUseOnbox: false,
  canManageOnbox: false,
  canViewOnboxPeriods: false,
  canViewQRCodes: false,
  canManageUsers: false,
  canManageLevel2: false,
  canManageBrandInvite: false,
  canManageSettings: false,
  canUseAI: false,
};

// Nível 6 — Acesso restrito (consulta materiais/relatórios, faz requisição, escopo por usuário)
export const DEFAULT_LEVEL_6_PERMISSIONS: RolePermissions = {
  canViewMap: false,
  canEditMap: false,
  canViewMaterials: true,
  canManageMaterials: false,
  canMoveStock: false,
  canDirectWithdraw: false,
  canViewLowStock: false,
  canViewHistory: false,
  canViewReports: true,
  canExportReports: false,
  canUseGoogleDrive: false,
  canCreateRequisition: true,
  canViewOwnRequisitions: true,
  canViewAllRequisitions: false,
  canApproveRequisition: false,
  canChangeRequisitionStatus: false,
  canCancelRequisition: true,
  canViewWriteOff: false,
  canManageWriteOff: false,
  canManageInerte: false,
  canUseOnbox: false,
  canManageOnbox: false,
  canViewOnboxPeriods: false,
  canViewQRCodes: false,
  canManageUsers: false,
  canManageLevel2: false,
  canManageBrandInvite: false,
  canManageSettings: false,
  canUseAI: false,
};

// Backward-compatible aliases
export const DEFAULT_ADMIN_PERMISSIONS = DEFAULT_LEVEL_1_PERMISSIONS;
export const DEFAULT_ALMOXARIFE_PERMISSIONS = DEFAULT_LEVEL_3_PERMISSIONS;
export const DEFAULT_FUNCIONARIO_PERMISSIONS = DEFAULT_LEVEL_5_PERMISSIONS;
export const DEFAULT_CONSULTA_PERMISSIONS = DEFAULT_LEVEL_6_PERMISSIONS;
export const DEFAULT_DP_PERMISSIONS = DEFAULT_LEVEL_6_PERMISSIONS;
export const DEFAULT_TEC_SEG_PERMISSIONS = DEFAULT_LEVEL_6_PERMISSIONS;

export const DEFAULT_LEVEL_PERMISSIONS: Record<AccessLevel, RolePermissions> = {
  1: DEFAULT_LEVEL_1_PERMISSIONS,
  2: DEFAULT_LEVEL_2_PERMISSIONS,
  3: DEFAULT_LEVEL_3_PERMISSIONS,
  4: DEFAULT_LEVEL_4_PERMISSIONS,
  5: DEFAULT_LEVEL_5_PERMISSIONS,
  6: DEFAULT_LEVEL_6_PERMISSIONS,
};

export const LEVEL_DESCRIPTIONS: Record<AccessLevel, string> = {
  1: 'Acesso total permanente. Único que gerencia os Níveis 1 e 2 e a permissão de gerenciar Nível 2.',
  2: 'Acesso total às funções e à matriz de permissões. Gerencia usuários dos Níveis 3 a 6.',
  3: 'Gestão completa de materiais, entradas, saídas, baixas, requisições, ONBOX, QR Codes, alertas, histórico e relatórios.',
  4: 'Pesquisa materiais, consulta mapa, histórico e relatórios, solicita materiais, dá baixa e registra saídas.',
  5: 'Pesquisa materiais para montar solicitações e acompanha apenas as próprias requisições.',
  6: 'Consulta restrita: categorias de material e telas visíveis definidas por usuário pelos Níveis 1 ou 2.',
};

export const LEVEL_SHORT_HINT: Record<AccessLevel, string> = {
  1: 'Coordenador',
  2: 'Administrador',
  3: 'Almoxarife',
  4: 'Auxiliar',
  5: 'Solicitante',
  6: 'Acesso restrito',
};

export function getLevelLabel(level: AccessLevel): string {
  return `Nível ${level}`;
}

export function roleIdForLevel(level: AccessLevel): LevelRoleId {
  return LEVEL_ROLE_IDS[level];
}

export function getAccessLevelFromRole(
  role?: string,
  opts?: { isOwner?: boolean; accessLevel?: number }
): AccessLevel {
  if (opts?.accessLevel && opts.accessLevel >= 1 && opts.accessLevel <= 6) {
    return opts.accessLevel as AccessLevel;
  }
  if (opts?.isOwner && (!role || role === 'admin' || role === 'nivel_1')) return 1;
  if (role === 'nivel_1') return 1;
  if (role === 'nivel_2' || role === 'admin') return 2;
  if (role === 'nivel_3' || role === 'almoxarife') return 3;
  if (role === 'nivel_4') return 4;
  if (role === 'nivel_5' || role === 'funcionario') return 5;
  if (
    role === 'nivel_6' ||
    role === 'consulta' ||
    role === 'departamento_pessoal' ||
    role === 'tecnica_seguranca'
  ) {
    return 6;
  }
  if (opts?.isOwner) return 1;
  return 6;
}

export function isLegacyRoleId(role?: string): boolean {
  if (!role) return true;
  return !['nivel_1', 'nivel_2', 'nivel_3', 'nivel_4', 'nivel_5', 'nivel_6'].includes(role);
}

export function inferJobTitleFromLegacyRole(role?: string, fallbackDept?: string): string {
  if (fallbackDept && fallbackDept.trim()) return fallbackDept.trim();
  switch (role) {
    case 'admin':
      return 'Administrador';
    case 'almoxarife':
      return 'Almoxarife';
    case 'funcionario':
      return 'Solicitante';
    case 'departamento_pessoal':
      return 'Departamento Pessoal';
    case 'tecnica_seguranca':
      return 'Técnica de Segurança';
    case 'consulta':
      return 'Consulta';
    default:
      return '';
  }
}

export const DEFAULT_MATERIAL_CATEGORIES = [
  'Eventos',
  'EPI',
  'Manutenção',
  'Elétrica',
  'Mecânica',
  'Geral',
] as const;

export function sanitizeAllowedCategories(list?: string[]): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of list) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim().slice(0, 80);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
    if (result.length >= 50) break;
  }
  return result;
}

export const LEVEL_6_ASSIGNABLE_SCREENS: Array<{ id: AppTab; label: string }> = [
  { id: 'visao_geral', label: 'Visão Geral do Almoxarifado' },
  { id: 'mapa', label: 'Mapa' },
  { id: 'materiais', label: 'Materiais' },
  { id: 'movimentacoes', label: 'Entradas e Saídas' },
  { id: 'requisicoes', label: 'Requisição de Materiais' },
  { id: 'baixa', label: 'Baixa' },
  { id: 'relatorios', label: 'Relatórios' },
  { id: 'google_drive', label: 'Google Drive' },
  { id: 'estoque_baixo', label: 'Estoque Baixo' },
  { id: 'historico', label: 'Histórico' },
  { id: 'qrcode', label: 'QR Codes' },
  { id: 'onbox', label: 'ONBOX' },
  { id: 'solicitacao_onbox', label: 'Solicitação ONBOX' },
  { id: 'ia', label: 'Assistente IA' },
];

export function sanitizeAllowedScreens(list?: string[]): AppTab[] {
  if (!Array.isArray(list)) return [];
  const validIds = new Set<string>(LEVEL_6_ASSIGNABLE_SCREENS.map((s) => s.id));
  const seen = new Set<string>();
  const result: AppTab[] = [];
  for (const raw of list) {
    if (typeof raw !== 'string') continue;
    if (!validIds.has(raw) || seen.has(raw)) continue;
    seen.add(raw);
    result.push(raw as AppTab);
  }
  return result;
}

export const SYSTEM_ROLES: CustomRole[] = ACCESS_LEVELS.map((level) => ({
  id: LEVEL_ROLE_IDS[level],
  name: `Nível ${level}`,
  description: LEVEL_DESCRIPTIONS[level],
  permissions: { ...DEFAULT_LEVEL_PERMISSIONS[level] },
  allowedCategories: [],
  isSystem: true,
}));

export const PERMISSION_LABELS: Record<keyof RolePermissions, string> = {
  canViewReports: 'Ver Visão Geral e Relatórios',
  canExportReports: 'Exportar relatórios (Excel/CSV)',
  canUseGoogleDrive: 'Acessar integração Google Drive',
  canViewMap: 'Ver Mapa do almoxarifado',
  canEditMap: 'Editar Mapa e camadas',
  canViewMaterials: 'Ver e pesquisar Materiais',
  canManageMaterials: 'Cadastrar e editar Materiais',
  canMoveStock: 'Registrar Entradas e Transferências',
  canDirectWithdraw: 'Registrar Saídas (baixa direta)',
  canCreateRequisition: 'Fazer Requisição de Materiais',
  canViewOwnRequisitions: 'Ver próprias requisições',
  canViewAllRequisitions: 'Ver todas as requisições',
  canApproveRequisition: 'Aprovar ou recusar requisições',
  canChangeRequisitionStatus: 'Alterar status de requisições',
  canCancelRequisition: 'Cancelar requisições',
  canViewWriteOff: 'Acessar aba Baixa',
  canManageWriteOff: 'Dar baixa na aba Baixa',
  canManageInerte: 'Alterar itens inertes (após 5 dias)',
  canUseOnbox: 'Acessar e solicitar no ONBOX',
  canManageOnbox: 'Gerenciar solicitações ONBOX',
  canViewOnboxPeriods: 'Ver Solicitação ONBOX (períodos)',
  canViewQRCodes: 'Gerar e consultar QR Codes',
  canViewLowStock: 'Ver Estoque Baixo',
  canViewHistory: 'Ver Histórico',
  canUseAI: 'Usar Assistente IA',
  canManageUsers: 'Gerenciar Usuários e Permissões (Níveis 3–6)',
  canManageLevel2: 'Gerenciar Nível 2 (promover/alterar/remover)',
  canManageBrandInvite: 'Editar Logo e Convite',
  canManageSettings: 'Acessar e editar Configurações',
};

export interface PermissionMatrixGroup {
  id: string;
  label: string;
  keys: Array<keyof RolePermissions>;
}

export const PERMISSION_MATRIX_GROUPS: PermissionMatrixGroup[] = [
  {
    id: 'visao',
    label: 'Visão Geral e Relatórios',
    keys: ['canViewReports', 'canExportReports', 'canUseGoogleDrive'],
  },
  {
    id: 'mapa',
    label: 'Mapa do Almoxarifado',
    keys: ['canViewMap', 'canEditMap'],
  },
  {
    id: 'materiais',
    label: 'Materiais e Estoque',
    keys: ['canViewMaterials', 'canManageMaterials', 'canMoveStock', 'canDirectWithdraw', 'canViewLowStock', 'canViewQRCodes'],
  },
  {
    id: 'requisicoes',
    label: 'Requisições e Baixa',
    keys: [
      'canCreateRequisition',
      'canViewOwnRequisitions',
      'canViewAllRequisitions',
      'canApproveRequisition',
      'canChangeRequisitionStatus',
      'canCancelRequisition',
      'canViewWriteOff',
      'canManageWriteOff',
      'canManageInerte',
    ],
  },
  {
    id: 'onbox',
    label: 'ONBOX e Compras',
    keys: ['canUseOnbox', 'canManageOnbox', 'canViewOnboxPeriods'],
  },
  {
    id: 'consulta',
    label: 'Histórico e Inteligência',
    keys: ['canViewHistory', 'canUseAI'],
  },
  {
    id: 'admin',
    label: 'Administração e Segurança',
    keys: ['canManageUsers', 'canManageLevel2', 'canManageBrandInvite', 'canManageSettings'],
  },
];

export const MOVEMENT_REASONS = [
  'Utilização',
  'Consumo interno',
  'Transferência',
  'Devolução',
  'Recebimento',
  'Atendimento de Requisição',
  'Outros',
] as const;

export const REQUISITION_STATUSES: RequisitionStatus[] = [
  'Pendente',
  'Em análise',
  'Aprovada',
  'Separando material',
  'Atendida',
  'Recusada',
  'Cancelada',
];

export const SUGGESTED_UNITS = [
  { label: 'un', full: 'Unidades', allowDecimal: false },
  { label: 'pç', full: 'Peças', allowDecimal: false },
  { label: 'cx', full: 'Caixas', allowDecimal: false },
  { label: 'par', full: 'Pares', allowDecimal: false },
  { label: 'kit', full: 'Kits', allowDecimal: false },
  { label: 'rolo', full: 'Rolos', allowDecimal: true },
  { label: 'm', full: 'Metros', allowDecimal: true },
  { label: 'kg', full: 'Quilos', allowDecimal: true },
  { label: 'g', full: 'Gramas', allowDecimal: true },
  { label: 'L', full: 'Litros', allowDecimal: true },
  { label: 'mL', full: 'Mililitros', allowDecimal: true },
  { label: 'm²', full: 'Metros quadrados', allowDecimal: true },
];

export function formatLocation(m: Pick<Material, 'aisle' | 'rack' | 'shelf' | 'position'>): string {
  const parts = [
    m.aisle ? `Cor. ${m.aisle}` : '',
    m.rack ? `Est. ${m.rack}` : '',
    m.shelf ? `Prat. ${m.shelf}` : '',
    m.position ? `Pos. ${m.position}` : '',
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' / ') : 'Sem endereço definido';
}

export function formatQuantity(val: number, unit: string): string {
  const formatted = Number.isInteger(val)
    ? val.toLocaleString('pt-BR')
    : val.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 3 });
  return `${formatted} ${unit}`;
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return '—';
  let d: Date | null = null;
  if (ts instanceof Date) d = ts;
  else if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    d = (ts as { toDate: () => Date }).toDate();
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    d = new Date(ts);
  }
  if (!d || Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toDateObject(ts: unknown): Date | null {
  if (!ts) return null;
  if (ts instanceof Date) return ts;
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate();
  }
  if (typeof ts === 'string' || typeof ts === 'number') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export const MAX_STOCK_QUANTITY = 100_000_000;

export function parseStockQuantityInput(
  raw: string | number,
  options: { allowZero?: boolean; allowDecimal?: boolean; label?: string } = {}
): { ok: true; value: number } | { ok: false; error: string } {
  const { allowZero = false, allowDecimal = true, label = 'A quantidade' } = options;
  const str = typeof raw === 'number' ? String(raw) : raw.trim();
  if (!str) {
    return { ok: false, error: `${label} é obrigatória.` };
  }
  const num = Number(str.replace(',', '.'));
  if (!Number.isFinite(num)) {
    return { ok: false, error: `${label} informada é inválida.` };
  }
  if (allowZero ? num < 0 : num <= 0) {
    return {
      ok: false,
      error: allowZero
        ? `${label} não pode ser negativa.`
        : `${label} deve ser maior que zero.`,
    };
  }
  if (num > MAX_STOCK_QUANTITY) {
    return {
      ok: false,
      error: `${label} excede o limite máximo permitido (${MAX_STOCK_QUANTITY.toLocaleString('pt-BR')}).`,
    };
  }
  if (!allowDecimal && !Number.isInteger(num)) {
    return {
      ok: false,
      error: `${label} aceita apenas números inteiros para este material.`,
    };
  }
  return { ok: true, value: num };
}

function shortHashHex(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function normalizeCode(code: string): string {
  const canonical = code.trim().toUpperCase();
  if (!canonical) return '';
  const isCleanAscii = /^[A-Z0-9_-]+$/.test(canonical);
  if (isCleanAscii && canonical.length <= 48) {
    return canonical;
  }
  const sanitized = canonical.replace(/[^A-Z0-9_-]/g, '_');
  const hash = shortHashHex(canonical);
  const maxPrefix = 48 - hash.length - 1;
  return `${sanitized.slice(0, maxPrefix)}_${hash}`;
}

export function computeCriticality(quantity: number, minQuantity: number): AlertCriticality | null {
  if (quantity <= 0) return 'Zerado';
  if (minQuantity > 0 && quantity <= minQuantity * 0.5) return 'Crítico';
  if (minQuantity > 0 && quantity <= minQuantity) return 'Baixo';
  return null;
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '-');
}

export function getEffectiveWriteOffStatus(
  req: Pick<MaterialRequisition, 'writeOffStatus' | 'createdAt'>,
  nowMs: number = Date.now()
): EffectiveWriteOffStatus {
  if (req.writeOffStatus === 'realizada') return 'realizada';
  const created = toDateObject(req.createdAt);
  if (created && nowMs - created.getTime() >= WRITE_OFF_INERTE_MS) {
    return 'inerte';
  }
  return 'pendente';
}

export function getWriteOffRemainingLabel(
  req: Pick<MaterialRequisition, 'writeOffStatus' | 'createdAt'>,
  nowMs: number = Date.now()
): string {
  if (req.writeOffStatus === 'realizada') return 'Baixa realizada';
  const created = toDateObject(req.createdAt);
  if (!created) return 'Aguardando baixa (prazo de 5 dias)';
  const elapsed = nowMs - created.getTime();
  const remaining = WRITE_OFF_INERTE_MS - elapsed;
  if (remaining <= 0) {
    const overdueDays = Math.floor(Math.abs(remaining) / (24 * 60 * 60 * 1000));
    return overdueDays > 0
      ? `Inerte há ${overdueDays} ${overdueDays === 1 ? 'dia' : 'dias'}`
      : 'Inerte (prazo de 5 dias vencido)';
  }
  const days = Math.floor(remaining / (24 * 60 * 60 * 1000));
  const hours = Math.floor((remaining % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
  if (days > 0) return `Prazo: ${days}d ${hours}h para inerte`;
  const mins = Math.max(1, Math.floor((remaining % (60 * 60 * 1000)) / (60 * 1000)));
  return hours > 0 ? `Prazo: ${hours}h ${mins}m para inerte` : `Prazo: ${mins}m para inerte`;
}
