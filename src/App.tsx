import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  Map,
  Package,
  ArrowUpDown,
  ClipboardList,
  QrCode,
  AlertTriangle,
  History,
  BarChart3,
  Bot,
  Users,
  Settings,
  LogOut,
  Menu,
  X,
  Camera,
  Image as ImageIcon,
  ClipboardCheck,
  ShoppingCart,
  CalendarRange,
  LayoutDashboard,
  ShieldCheck,
  HardDrive,
  UserCircle2,
  BookOpen,
} from 'lucide-react';
import { auth, db, formatFirestoreErrorMessage, googleProvider } from './lib/firebase';
import {
  AccessLevel,
  AppTab,
  AuditLog,
  Company,
  CompanyMember,
  CustomRole,
  DEFAULT_LEVEL_1_PERMISSIONS,
  DEFAULT_LEVEL_PERMISSIONS,
  DEFAULT_MATERIAL_CATEGORIES,
  LevelChangeLog,
  LowStockAlert,
  MapElement,
  Material,
  MaterialRequisition,
  OnboxRequest,
  IDLE_OVERLAY_MS,
  ONLINE_THRESHOLD_MS,
  PRESENCE_HEARTBEAT_MS,
  RolePermissions,
  SYSTEM_ROLES,
  StockMovement,
  UserDirectory,
  UserPresence,
  getAccessLevelFromRole,
  getEffectiveWriteOffStatus,
  inferJobTitleFromLegacyRole,
  roleIdForLevel,
  sanitizeAllowedCategories,
  sanitizeAllowedScreens,
} from './types/almox';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { PWAInstallButton, OfflineBanner } from './components/PWAInstallButton';
import { WarehouseMapView } from './components/WarehouseMapView';
import { OverviewDashboard } from './components/OverviewDashboard';
import { MaterialsView } from './components/MaterialsView';
import { RequisitionsView } from './components/RequisitionsView';
import { WriteOffView } from './components/WriteOffView';
import { OnboxView } from './components/OnboxView';
import { OnboxPeriodsView } from './components/OnboxPeriodsView';
import { StockMovementsView } from './components/StockMovementsView';
import { QRCodeView } from './components/QRCodeView';
import { LowStockView } from './components/LowStockView';
import { HistoryView } from './components/HistoryView';
import { ReportsView } from './components/ReportsView';
import { GoogleDriveView } from './components/GoogleDriveView';
import { AIAssistantView } from './components/AIAssistantView';
import { UsersRolesView } from './components/UsersRolesView';
import { LevelsPermissionsView } from './components/LevelsPermissionsView';
import { CompanyBrandInviteView } from './components/CompanyBrandInviteView';
import { SettingsView } from './components/SettingsView';
import { ProfileView } from './components/ProfileView';
import { TutorialView } from './components/TutorialView';
import { SpotlightTour } from './components/SpotlightTour';
import { SandConstructionOverlay } from './components/SandConstructionOverlay';
import { LEVEL_TUTORIALS, TourStep, getUpgradeTourSteps } from './data/tutorials';
import {
  getTutorialState,
  saveTutorialState,
  updateOwnPresence,
} from './lib/almoxService';
import { clearDriveToken } from './lib/googleDrive';

type NavGroup = 'principal' | 'operacao' | 'fluxo' | 'gestao' | 'conta' | 'admin';

const NAV_GROUPS: Array<{ id: NavGroup; label: string }> = [
  { id: 'principal', label: 'Principal' },
  { id: 'operacao', label: 'Operação' },
  { id: 'fluxo', label: 'Fluxo e Compras' },
  { id: 'gestao', label: 'Gestão' },
  { id: 'conta', label: 'Minha Conta' },
  { id: 'admin', label: 'Administração' },
];

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: NavGroup;
  permission?: keyof RolePermissions;
  permissionsAny?: Array<keyof RolePermissions>;
  level1Or2Only?: boolean;
  allowLevel1Or2?: boolean;
  alwaysVisible?: boolean;
}> = [
  { id: 'visao_geral', label: 'Visão Geral do Almoxarifado', icon: LayoutDashboard, group: 'principal', permission: 'canViewReports' },
  { id: 'mapa', label: 'Mapa', icon: Map, group: 'operacao', permission: 'canViewMap' },
  { id: 'materiais', label: 'Materiais', icon: Package, group: 'operacao', permission: 'canViewMaterials' },
  { id: 'movimentacoes', label: 'Entradas e Saídas', icon: ArrowUpDown, group: 'operacao', permissionsAny: ['canMoveStock', 'canDirectWithdraw'] },
  { id: 'qrcode', label: 'QR Codes', icon: QrCode, group: 'operacao', permission: 'canViewQRCodes' },
  { id: 'requisicoes', label: 'Requisição de Materiais', icon: ClipboardList, group: 'fluxo', permissionsAny: ['canCreateRequisition', 'canViewOwnRequisitions', 'canViewAllRequisitions'] },
  { id: 'baixa', label: 'Baixa', icon: ClipboardCheck, group: 'fluxo', permissionsAny: ['canViewWriteOff', 'canManageWriteOff', 'canManageInerte'] },
  { id: 'onbox', label: 'ONBOX', icon: ShoppingCart, group: 'fluxo', permissionsAny: ['canUseOnbox', 'canManageOnbox'] },
  { id: 'solicitacao_onbox', label: 'Solicitação ONBOX', icon: CalendarRange, group: 'fluxo', permissionsAny: ['canViewOnboxPeriods', 'canManageOnbox'] },
  { id: 'estoque_baixo', label: 'Estoque Baixo', icon: AlertTriangle, group: 'gestao', permission: 'canViewLowStock' },
  { id: 'historico', label: 'Histórico', icon: History, group: 'gestao', permission: 'canViewHistory' },
  { id: 'relatorios', label: 'Relatórios', icon: BarChart3, group: 'gestao', permission: 'canViewReports' },
  { id: 'google_drive', label: 'Google Drive', icon: HardDrive, group: 'gestao', permission: 'canUseGoogleDrive', allowLevel1Or2: true },
  { id: 'ia', label: 'Assistente IA', icon: Bot, group: 'gestao', permission: 'canUseAI' },
  { id: 'perfil', label: 'Perfil', icon: UserCircle2, group: 'conta', alwaysVisible: true },
  { id: 'tutorial', label: 'Tutorial', icon: BookOpen, group: 'conta', alwaysVisible: true },
  { id: 'usuarios', label: 'Usuários e Permissões', icon: Users, group: 'admin', permission: 'canManageUsers', allowLevel1Or2: true },
  { id: 'niveis_permissoes', label: 'Níveis e permissões', icon: ShieldCheck, group: 'admin', level1Or2Only: true },
  { id: 'logo_empresa', label: 'Logo e Convite', icon: ImageIcon, group: 'admin', permission: 'canManageBrandInvite', allowLevel1Or2: true },
  { id: 'configuracoes', label: 'Configurações', icon: Settings, group: 'admin', permission: 'canManageSettings', allowLevel1Or2: true },
];

function AlmoxApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [currentMember, setCurrentMember] = useState<CompanyMember | null>(null);
  const [pendingCompanyName, setPendingCompanyName] = useState<string>('');

  // Live synced tenant collections
  const [mapElements, setMapElements] = useState<MapElement[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [requisitions, setRequisitions] = useState<MaterialRequisition[]>([]);
  const [onboxRequests, setOnboxRequests] = useState<OnboxRequest[]>([]);
  const [alerts, setAlerts] = useState<LowStockAlert[]>([]);
  const [members, setMembers] = useState<CompanyMember[]>([]);
  const [roles, setRoles] = useState<CustomRole[]>(SYSTEM_ROLES);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [levelChangeLogs, setLevelChangeLogs] = useState<LevelChangeLog[]>([]);
  const [presenceByUid, setPresenceByUid] = useState<Record<string, UserPresence>>({});
  const [completedTutorialLevels, setCompletedTutorialLevels] = useState<number[]>([]);
  const [lastKnownLevel, setLastKnownLevel] = useState<AccessLevel | null>(null);
  const [tutorialStateLoaded, setTutorialStateLoaded] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [activeTourSteps, setActiveTourSteps] = useState<TourStep[]>([]);
  const [idleVisible, setIdleVisible] = useState(false);
  const [idleExiting, setIdleExiting] = useState(false);
  const idleVisibleRef = useRef(false);
  const idleExitingRef = useRef(false);
  const lastActivityRef = useRef<number>(Date.now());
  const lastPresenceWriteRef = useRef<number>(0);
  const [memberLoaded, setMemberLoaded] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [limitWarnings, setLimitWarnings] = useState<string[]>([]);

  // Navigation & cross-tab handoffs (supports PWA shortcut query params)
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    if (typeof window === 'undefined') return 'visao_geral';
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    const validTabs: AppTab[] = [
      'visao_geral', 'mapa', 'materiais', 'movimentacoes', 'requisicoes', 'baixa',
      'onbox', 'solicitacao_onbox', 'qrcode', 'estoque_baixo', 'historico', 'relatorios',
      'google_drive', 'ia', 'perfil', 'tutorial', 'usuarios', 'niveis_permissoes', 'logo_empresa', 'configuracoes',
    ];
    return tabParam && validTabs.includes(tabParam as AppTab) ? (tabParam as AppTab) : 'visao_geral';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [highlightedMaterialId, setHighlightedMaterialId] = useState<string | null>(null);
  const [preselectedMoveMaterial, setPreselectedMoveMaterial] = useState<Material | null>(null);
  const [qrSelectedId, setQrSelectedId] = useState<string | null>(null);
  const [qrDefaultMode, setQrDefaultMode] = useState<'scanner' | 'etiquetas'>(() => {
    if (typeof window === 'undefined') return 'etiquetas';
    return new URLSearchParams(window.location.search).get('mode') === 'scanner' ? 'scanner' : 'etiquetas';
  });
  const [editMaterialTarget, setEditMaterialTarget] = useState<{
    id: string;
    focusAddress: boolean;
  } | null>(null);

  // 1. Auth Listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        clearDriveToken();
        setActiveCompanyId(null);
        setCompany(null);
        setCurrentMember(null);
        setMapElements([]);
        setMaterials([]);
        setMovements([]);
        setRequisitions([]);
        setOnboxRequests([]);
        setAlerts([]);
        setMembers([]);
        setAuditLogs([]);
        setLevelChangeLogs([]);
        setPresenceByUid({});
        setCompletedTutorialLevels([]);
        setLastKnownLevel(null);
        setTutorialStateLoaded(false);
        setTourOpen(false);
        setActiveTourSteps([]);
        setIdleVisible(false);
        setIdleExiting(false);
        lastPresenceWriteRef.current = 0;
        setMemberLoaded(false);
        setSyncError('');
        setLimitWarnings([]);
      }
    });
    return unsub;
  }, []);

  // 2. Load User Directory & active company ID
  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    const loadDir = async () => {
      setWorkspaceLoading(true);
      try {
        const dirSnap = await getDoc(doc(db, 'userDirectory', user.uid));
        if (cancelled) return;
        if (dirSnap.exists()) {
          const data = dirSnap.data() as UserDirectory;
          const targetId = data.activeCompanyId || data.companyIds?.[0] || null;
          setActiveCompanyId(targetId);
        } else {
          setActiveCompanyId(null);
        }
      } catch (err) {
        console.warn('Could not load userDirectory:', err);
        setActiveCompanyId(null);
      } finally {
        if (!cancelled) setWorkspaceLoading(false);
      }
    };
    loadDir();
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // 3. Subscribe to current user's membership status in the active company
  useEffect(() => {
    if (!authReady || !user || !activeCompanyId) {
      setMemberLoaded(false);
      return;
    }
    setMemberLoaded(false);
    const memberRef = doc(db, 'companies', activeCompanyId, 'members', user.uid);
    const unsub = onSnapshot(
      memberRef,
      (snap) => {
        if (snap.exists()) {
          setCurrentMember(snap.data() as CompanyMember);
        } else {
          setCurrentMember(null);
        }
        setMemberLoaded(true);
      },
      (err) => {
        console.warn('Member snapshot error:', err);
        setCurrentMember(null);
        setMemberLoaded(true);
      }
    );
    return unsub;
  }, [authReady, user, activeCompanyId]);

  const isApproved = currentMember?.status === 'approved';
  const isOwner = company !== null && user !== null && company.ownerUid === user.uid;
  const actorLevel: AccessLevel = useMemo(() => {
    const explicit = currentMember?.accessLevel;
    if (explicit && explicit >= 1 && explicit <= 6) return explicit;
    return getAccessLevelFromRole(currentMember?.role, { isOwner });
  }, [isOwner, currentMember]);
  const isLevel1 = actorLevel === 1;
  const isLevel1Or2 = actorLevel === 1 || actorLevel === 2;
  const isCompanyAdmin = isLevel1Or2;

  // Merge Firestore roles with built-in Nível 1–6 defaults
  const mergedRoles: CustomRole[] = useMemo(() => {
    const byId = new globalThis.Map<string, CustomRole>();
    SYSTEM_ROLES.forEach((r) => byId.set(r.id, r));
    roles.forEach((r) => byId.set(r.id, r));
    return Array.from(byId.values());
  }, [roles]);

  // Effective RBAC Permissions strictly driven by accessLevel (1..6)
  const permissions: RolePermissions = useMemo(() => {
    if (isLevel1) return DEFAULT_LEVEL_1_PERMISSIONS;
    if (!currentMember) return DEFAULT_LEVEL_PERMISSIONS[6];
    const levelRoleId = roleIdForLevel(actorLevel);
    const levelDoc = roles.find((r) => r.id === levelRoleId);
    const base = DEFAULT_LEVEL_PERMISSIONS[actorLevel];
    return {
      ...base,
      ...(levelDoc?.permissions || {}),
    };
  }, [isLevel1, actorLevel, currentMember, roles]);

  // Helper to update non-crashing sync error & limit warnings
  const reportSyncError = (label: string, err: unknown) => {
    const msg = formatFirestoreErrorMessage(err, {
      permissionMessage: `Sem permissão para carregar ${label}.`,
      fallbackMessage: `Não foi possível sincronizar ${label}.`,
    });
    setSyncError(msg);
  };

  // 4a. Core company & roles listeners (needed before computing scoped subcollection permissions)
  useEffect(() => {
    if (!authReady || !user || !activeCompanyId || !isApproved) return;
    setSyncError('');
    setLimitWarnings([]);

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'companies', activeCompanyId),
        (snap) => {
          if (snap.exists()) {
            const c = snap.data() as Company;
            setCompany(c);
            if (c.primaryColor) {
              document.documentElement.style.setProperty('--brand-accent', c.primaryColor);
            }
          }
        },
        (err) => reportSyncError('dados da empresa', err)
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'companies', activeCompanyId, 'roles'), limit(30)),
        (snap) => {
          if (!snap.empty) {
            setRoles(snap.docs.map((d) => d.data() as CustomRole));
          } else {
            setRoles(SYSTEM_ROLES);
          }
        },
        (err) => reportSyncError('perfis de acesso', err)
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, user, activeCompanyId, isApproved]);

  const canReadMapEls =
    isLevel1Or2 || permissions.canViewMap || permissions.canManageMaterials || permissions.canMoveStock;
  const canReadMaterials =
    isLevel1Or2 ||
    permissions.canViewMaterials ||
    permissions.canCreateRequisition ||
    permissions.canViewQRCodes ||
    permissions.canUseOnbox ||
    permissions.canViewReports;
  const canReadMovements =
    isLevel1Or2 ||
    permissions.canViewHistory ||
    permissions.canViewReports ||
    permissions.canViewQRCodes ||
    permissions.canMoveStock ||
    permissions.canDirectWithdraw ||
    permissions.canUseAI;
  const canReadAlerts =
    isLevel1Or2 ||
    permissions.canViewLowStock ||
    permissions.canViewReports ||
    permissions.canMoveStock ||
    permissions.canDirectWithdraw ||
    permissions.canUseAI ||
    permissions.canManageMaterials;
  const canReadAllReqs =
    isLevel1Or2 ||
    permissions.canViewAllRequisitions ||
    permissions.canViewWriteOff ||
    permissions.canManageWriteOff ||
    permissions.canManageInerte ||
    permissions.canViewReports ||
    permissions.canUseAI;
  const canReadOwnReqs =
    permissions.canViewOwnRequisitions || permissions.canCreateRequisition;
  const canReadAllOnbox =
    isLevel1Or2 ||
    permissions.canManageOnbox ||
    permissions.canViewOnboxPeriods ||
    permissions.canViewReports;
  const canReadOwnOnbox = permissions.canUseOnbox;
  const canReadMembersList = isLevel1Or2 || permissions.canManageUsers;

  // 4b. Permission-scoped subcollection listeners (strictly aligned with firestore.rules)
  useEffect(() => {
    if (!authReady || !user || !activeCompanyId || !isApproved) return;

    const unsubs: Array<() => void> = [];
    const hitLimits = new Set<string>();
    const markLimit = (label: string, hit: boolean) => {
      if (hit) hitLimits.add(label);
      else hitLimits.delete(label);
      setLimitWarnings(Array.from(hitLimits));
    };

    if (canReadMapEls) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'companies', activeCompanyId, 'mapElements'), limit(500)),
          (snap) => {
            setMapElements(snap.docs.map((d) => d.data() as MapElement));
            markLimit('blocos do mapa (500)', snap.size >= 500);
          },
          (err) => reportSyncError('mapa', err)
        )
      );
    } else {
      setMapElements([]);
    }

    if (canReadMaterials) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'companies', activeCompanyId, 'materials'), orderBy('name'), limit(500)),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as Material);
            list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
            setMaterials(list);
            markLimit('materiais (500)', snap.size >= 500);
          },
          (err) => reportSyncError('materiais', err)
        )
      );
    } else {
      setMaterials([]);
    }

    if (canReadMovements) {
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'companies', activeCompanyId, 'movements'),
            orderBy('createdAt', 'desc'),
            limit(300)
          ),
          (snap) => {
            setMovements(snap.docs.map((d) => d.data() as StockMovement));
            markLimit('movimentações (300)', snap.size >= 300);
          },
          (err) => reportSyncError('movimentações', err)
        )
      );
    } else {
      setMovements([]);
    }

    if (canReadAllReqs || canReadOwnReqs) {
      const reqQuery = canReadAllReqs
        ? query(
            collection(db, 'companies', activeCompanyId, 'requisitions'),
            orderBy('createdAt', 'desc'),
            limit(250)
          )
        : query(
            collection(db, 'companies', activeCompanyId, 'requisitions'),
            where('requesterUid', '==', user.uid),
            orderBy('createdAt', 'desc'),
            limit(250)
          );
      unsubs.push(
        onSnapshot(
          reqQuery,
          (snap) => {
            setRequisitions(snap.docs.map((d) => d.data() as MaterialRequisition));
            markLimit('requisições (250)', snap.size >= 250);
          },
          (err) => reportSyncError('requisições', err)
        )
      );
    } else {
      setRequisitions([]);
    }

    if (canReadAllOnbox || canReadOwnOnbox) {
      const onboxQuery = canReadAllOnbox
        ? query(
            collection(db, 'companies', activeCompanyId, 'onboxRequests'),
            orderBy('createdAt', 'desc'),
            limit(400)
          )
        : query(
            collection(db, 'companies', activeCompanyId, 'onboxRequests'),
            where('requesterUid', '==', user.uid),
            orderBy('createdAt', 'desc'),
            limit(400)
          );
      unsubs.push(
        onSnapshot(
          onboxQuery,
          (snap) => {
            setOnboxRequests(snap.docs.map((d) => d.data() as OnboxRequest));
            markLimit('solicitações ONBOX (400)', snap.size >= 400);
          },
          (err) => reportSyncError('solicitações ONBOX', err)
        )
      );
    } else {
      setOnboxRequests([]);
    }

    if (canReadAlerts) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'companies', activeCompanyId, 'alerts'), limit(200)),
          (snap) => {
            setAlerts(snap.docs.map((d) => d.data() as LowStockAlert));
            markLimit('alertas (200)', snap.size >= 200);
          },
          (err) => reportSyncError('alertas de estoque', err)
        )
      );
    } else {
      setAlerts([]);
    }

    if (canReadMembersList) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'companies', activeCompanyId, 'members'), limit(150)),
          (snap) => {
            setMembers(snap.docs.map((d) => d.data() as CompanyMember));
            markLimit('usuários (150)', snap.size >= 150);
          },
          (err) => reportSyncError('lista de usuários', err)
        )
      );
    } else {
      setMembers(currentMember ? [currentMember] : []);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [
    authReady,
    user,
    activeCompanyId,
    isApproved,
    canReadMapEls,
    canReadMaterials,
    canReadMovements,
    canReadAllReqs,
    canReadOwnReqs,
    canReadAllOnbox,
    canReadOwnOnbox,
    canReadAlerts,
    canReadMembersList,
    currentMember?.uid,
  ]);

  // 5. Subscribe to auditLogs and immutable levelChangeLogs for Níveis 1/2 or anyone allowed to view history
  useEffect(() => {
    if (!authReady || !user || !activeCompanyId || !isApproved || (!isLevel1Or2 && !permissions.canViewHistory)) {
      setAuditLogs([]);
      setLevelChangeLogs([]);
      return;
    }
    const unsubAudit = onSnapshot(
      query(
        collection(db, 'companies', activeCompanyId, 'auditLogs'),
        orderBy('createdAt', 'desc'),
        limit(120)
      ),
      (snap) => setAuditLogs(snap.docs.map((d) => d.data() as AuditLog)),
      (err) => console.warn('AuditLog listener error:', err)
    );
    const unsubLevels = onSnapshot(
      query(
        collection(db, 'companies', activeCompanyId, 'levelChangeLogs'),
        orderBy('createdAt', 'desc'),
        limit(150)
      ),
      (snap) => setLevelChangeLogs(snap.docs.map((d) => d.data() as LevelChangeLog)),
      (err) => console.warn('LevelChangeLog listener error:', err)
    );
    return () => {
      unsubAudit();
      unsubLevels();
    };
  }, [authReady, user, activeCompanyId, isApproved, isLevel1Or2, permissions.canViewHistory]);

  // 6. Throttled presence heartbeat (at most 1 write/min while tab is visible and active within 5 min)
  useEffect(() => {
    if (!authReady || !user || !activeCompanyId || !isApproved) return;

    const markActive = () => {
      lastActivityRef.current = Date.now();
    };

    const sendHeartbeat = (forceInitial = false) => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      const idleMs = now - lastActivityRef.current;
      const elapsedSinceWrite = now - lastPresenceWriteRef.current;
      if (!forceInitial && idleMs >= ONLINE_THRESHOLD_MS) return;
      if (!forceInitial && elapsedSinceWrite < PRESENCE_HEARTBEAT_MS) return;
      if (forceInitial && elapsedSinceWrite < PRESENCE_HEARTBEAT_MS) return;
      lastPresenceWriteRef.current = now;
      void updateOwnPresence(activeCompanyId, user.uid);
    };

    markActive();
    sendHeartbeat(true);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        markActive();
        sendHeartbeat(false);
      }
    };

    window.addEventListener('pointerdown', markActive, { passive: true });
    window.addEventListener('keydown', markActive, { passive: true });
    window.addEventListener('scroll', markActive, { passive: true });
    window.addEventListener('focus', markActive, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    const intervalId = window.setInterval(() => sendHeartbeat(false), PRESENCE_HEARTBEAT_MS);

    return () => {
      window.removeEventListener('pointerdown', markActive);
      window.removeEventListener('keydown', markActive);
      window.removeEventListener('scroll', markActive);
      window.removeEventListener('focus', markActive);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(intervalId);
    };
  }, [authReady, user, activeCompanyId, isApproved]);

  // 7. Subscribe to presence status strictly for Levels 1 & 2
  useEffect(() => {
    if (!authReady || !user || !activeCompanyId || !isApproved || !isLevel1Or2) {
      setPresenceByUid({});
      return;
    }
    const unsub = onSnapshot(
      query(collection(db, 'companies', activeCompanyId, 'presence'), limit(150)),
      (snap) => {
        const next: Record<string, UserPresence> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as UserPresence;
          next[data.uid || d.id] = data;
        });
        setPresenceByUid(next);
      },
      (err) => console.warn('Presence listener error:', err)
    );
    return unsub;
  }, [authReady, user, activeCompanyId, isApproved, isLevel1Or2]);

  // 8. Load per-level tutorial completion & last known level
  useEffect(() => {
    if (!authReady || !user || !activeCompanyId || !isApproved) {
      setCompletedTutorialLevels([]);
      setLastKnownLevel(null);
      setTutorialStateLoaded(false);
      return;
    }
    let cancelled = false;
    setTutorialStateLoaded(false);
    getTutorialState(activeCompanyId, user.uid).then((state) => {
      if (cancelled) return;
      setCompletedTutorialLevels(state.completedLevels);
      setLastKnownLevel(state.lastKnownLevel);
      setTutorialStateLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, user, activeCompanyId, isApproved]);

  // Auto-open spotlight tour ONLY on first access or when user moves UP in level (toward 1).
  // Moving DOWN (toward 6) never shows the tour and silently updates lastKnownLevel.
  useEffect(() => {
    if (!isApproved || !company || !user || !activeCompanyId || !tutorialStateLoaded) return;

    // First-ever access (no lastKnownLevel recorded yet)
    if (lastKnownLevel === null) {
      if (completedTutorialLevels.includes(actorLevel)) {
        // Legacy doc without lastKnownLevel: anchor baseline silently without re-opening
        setLastKnownLevel(actorLevel);
        void saveTutorialState(activeCompanyId, user.uid, actorLevel, completedTutorialLevels, false);
        return;
      }
      const timer = window.setTimeout(() => {
        setActiveTourSteps(LEVEL_TUTORIALS[actorLevel].tourSteps);
        setTourOpen(true);
      }, 500);
      return () => window.clearTimeout(timer);
    }

    // Promoted (1 is highest, 6 is lowest) -> ALWAYS open tour with new features
    if (actorLevel < lastKnownLevel) {
      const fromLevel = lastKnownLevel;
      const timer = window.setTimeout(() => {
        setActiveTourSteps(getUpgradeTourSteps(fromLevel, actorLevel));
        setTourOpen(true);
      }, 350);
      return () => window.clearTimeout(timer);
    }

    // Demoted (toward 6) -> NEVER open tour, just update baseline so future promotion triggers again
    if (actorLevel > lastKnownLevel) {
      setTourOpen(false);
      setLastKnownLevel(actorLevel);
      void saveTutorialState(activeCompanyId, user.uid, actorLevel, completedTutorialLevels, false);
    }
  }, [isApproved, company, user, activeCompanyId, tutorialStateLoaded, lastKnownLevel, completedTutorialLevels, actorLevel]);

  const handleFinishOrSkipTour = () => {
    setTourOpen(false);
    if (!user || !activeCompanyId) return;
    const optimistic = Array.from(new Set([...completedTutorialLevels, actorLevel]));
    setCompletedTutorialLevels(optimistic);
    setLastKnownLevel(actorLevel);
    void saveTutorialState(activeCompanyId, user.uid, actorLevel, completedTutorialLevels, true);
  };

  // 9. Sand construction idle animation (after 20s idle, pauses when hidden, exits smoothly on activity)
  useEffect(() => {
    idleVisibleRef.current = idleVisible;
  }, [idleVisible]);

  useEffect(() => {
    idleExitingRef.current = idleExiting;
  }, [idleExiting]);

  useEffect(() => {
    if (!authReady || !user || !activeCompanyId || !isApproved || !company || tourOpen) {
      if (idleVisibleRef.current && !idleExitingRef.current) {
        setIdleExiting(true);
      }
      return;
    }

    let idleTimer: number | null = null;

    const clearTimer = () => {
      if (idleTimer !== null) {
        window.clearTimeout(idleTimer);
        idleTimer = null;
      }
    };

    const scheduleIdle = () => {
      clearTimer();
      if (document.visibilityState !== 'visible') return;
      idleTimer = window.setTimeout(() => {
        if (document.visibilityState !== 'visible') return;
        setIdleExiting(false);
        setIdleVisible(true);
      }, IDLE_OVERLAY_MS);
    };

    const handleUserActivity = () => {
      if (idleVisibleRef.current) {
        if (!idleExitingRef.current) {
          setIdleExiting(true);
        }
        return;
      }
      scheduleIdle();
    };

    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') {
        clearTimer();
      } else if (!idleVisibleRef.current) {
        scheduleIdle();
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'pointermove',
      'keydown',
      'scroll',
      'touchstart',
      'wheel',
    ];
    events.forEach((evt) => window.addEventListener(evt, handleUserActivity, { passive: true }));
    document.addEventListener('visibilitychange', handleVisibility);

    if (!idleVisibleRef.current) {
      scheduleIdle();
    }

    return () => {
      clearTimer();
      events.forEach((evt) => window.removeEventListener(evt, handleUserActivity));
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [authReady, user, activeCompanyId, isApproved, company, tourOpen, idleVisible]);

  // Effective allowed material categories (null = all categories allowed)
  const effectiveAllowedCategories: string[] | null = useMemo(() => {
    if (isLevel1Or2) return null;
    if (!currentMember) return null;
    const memberCats = sanitizeAllowedCategories(currentMember.allowedCategories);
    if (memberCats.length > 0) return memberCats;
    const levelRoleId = roleIdForLevel(actorLevel);
    const matchedRole =
      mergedRoles.find((r) => r.id === levelRoleId) ||
      mergedRoles.find((r) => r.id === currentMember.role);
    const roleCats = sanitizeAllowedCategories(matchedRole?.allowedCategories);
    if (roleCats.length > 0) return roleCats;
    return null;
  }, [isLevel1Or2, actorLevel, currentMember, mergedRoles]);

  // All known categories for admin selectors
  const availableCategories: string[] = useMemo(() => {
    const seen = new globalThis.Map<string, string>();
    const pool = [
      ...DEFAULT_MATERIAL_CATEGORIES,
      ...materials.map((m) => (m.category || '').trim()),
      ...mergedRoles.flatMap((r) => r.allowedCategories || []),
      ...members.flatMap((m) => m.allowedCategories || []),
    ];
    for (const raw of pool) {
      const t = raw.trim();
      if (!t) continue;
      const k = t.toLowerCase();
      if (!seen.has(k)) seen.set(k, t);
    }
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [materials, mergedRoles, members]);

  // Scoped datasets based on user's allowedCategories
  const visibleMaterials = useMemo(() => {
    if (!effectiveAllowedCategories || effectiveAllowedCategories.length === 0) {
      return materials;
    }
    const allowedSet = new Set(effectiveAllowedCategories.map((c) => c.trim().toLowerCase()));
    return materials.filter((m) => allowedSet.has((m.category || '').trim().toLowerCase()));
  }, [materials, effectiveAllowedCategories]);

  const visibleMaterialIds = useMemo(
    () => new Set(visibleMaterials.map((m) => m.id)),
    [visibleMaterials]
  );

  const visibleMovements = useMemo(() => {
    if (!effectiveAllowedCategories) return movements;
    return movements.filter((mv) => visibleMaterialIds.has(mv.materialId));
  }, [movements, effectiveAllowedCategories, visibleMaterialIds]);

  const visibleRequisitions = useMemo(() => {
    if (!effectiveAllowedCategories) return requisitions;
    return requisitions.filter(
      (rq) =>
        visibleMaterialIds.has(rq.materialId) ||
        (rq.isNewMaterial === true && rq.requesterUid === user?.uid)
    );
  }, [requisitions, effectiveAllowedCategories, visibleMaterialIds, user]);

  const visibleOnboxRequests = useMemo(() => {
    if (!effectiveAllowedCategories) return onboxRequests;
    return onboxRequests.filter(
      (rq) =>
        visibleMaterialIds.has(rq.materialId) ||
        (rq.isNewMaterial === true && rq.requesterUid === user?.uid)
    );
  }, [onboxRequests, effectiveAllowedCategories, visibleMaterialIds, user]);

  const visibleAlerts = useMemo(() => {
    if (!effectiveAllowedCategories) return alerts;
    return alerts.filter((al) => visibleMaterialIds.has(al.materialId));
  }, [alerts, effectiveAllowedCategories, visibleMaterialIds]);

  const visibleNav = useMemo(() => {
    const level6Screens =
      actorLevel === 6 ? sanitizeAllowedScreens(currentMember?.allowedScreens) : [];
    const allowedScreenSet = level6Screens.length > 0 ? new Set<AppTab>(level6Screens) : null;

    return NAV_ITEMS.filter((item) => {
      if (item.alwaysVisible) return true;
      if (item.level1Or2Only) return isLevel1Or2;
      if (allowedScreenSet && !allowedScreenSet.has(item.id)) return false;
      if (item.allowLevel1Or2 && isLevel1Or2) return true;
      if (item.permission && !permissions[item.permission]) return false;
      if (item.permissionsAny && !item.permissionsAny.some((k) => permissions[k])) return false;
      return true;
    });
  }, [actorLevel, currentMember?.allowedScreens, isLevel1Or2, permissions]);

  // Ensure users always land on an authorized screen when level/permissions change
  useEffect(() => {
    if (!isApproved || !company || visibleNav.length === 0) return;
    if (!visibleNav.some((item) => item.id === activeTab)) {
      const preferred =
        visibleNav.find((item) => item.id === 'visao_geral') ||
        visibleNav.find((item) => item.id === 'requisicoes') ||
        visibleNav[0];
      if (preferred) setActiveTab(preferred.id);
    }
  }, [isApproved, company, visibleNav, activeTab]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir o login com o Google.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  // Gate: Not logged in, onboarding, missing membership, or pending approval
  const missingMembership = Boolean(user && activeCompanyId && memberLoaded && !currentMember);
  if (!authReady || workspaceLoading || (user && activeCompanyId && !memberLoaded) || !user || !activeCompanyId || !isApproved || !company) {
    return (
      <>
        <AuthGate
          user={user}
          authLoading={!authReady || workspaceLoading || Boolean(user && activeCompanyId && !memberLoaded)}
          signingIn={signingIn}
          authError={authError}
          onGoogleSignIn={handleGoogleSignIn}
          onSignOut={handleSignOut}
          pendingCompanyName={pendingCompanyName || company?.name}
          pendingMember={currentMember}
          hasNoCompany={Boolean(user && !activeCompanyId)}
          missingMembership={missingMembership}
          onResetCompany={() => {
            setActiveCompanyId(null);
            setCompany(null);
            setCurrentMember(null);
            setPendingCompanyName('');
          }}
          onCompanyReady={(created) => {
            setCompany(created);
            setActiveCompanyId(created.id);
          }}
          onAccessRequested={(cid, cname) => {
            setPendingCompanyName(cname);
            setActiveCompanyId(cid);
          }}
        />
        <OfflineBanner />
      </>
    );
  }

  const actorUid = user.uid;
  const actorName = currentMember?.displayName || user.displayName || user.email || 'Usuário';
  const actorJobTitle =
    currentMember?.jobTitle?.trim() || inferJobTitleFromLegacyRole(currentMember?.role);
  const canAccessTab = (tab: AppTab) => visibleNav.some((item) => item.id === tab);
  const canUseQRScanner = canAccessTab('qrcode');
  const lowStockBadge = visibleAlerts.length;
  const pendingReqBadge = visibleRequisitions.filter((r) => r.status === 'Pendente').length;
  const pendingWriteOffBadge = visibleRequisitions.filter(
    (r) =>
      r.status !== 'Cancelada' &&
      r.status !== 'Recusada' &&
      getEffectiveWriteOffStatus(r) !== 'realizada'
  ).length;
  const pendingOnboxBadge = visibleOnboxRequests.filter((r) => r.status === 'Pendente').length;

  const navigateTo = (tab: AppTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const handleLocateOnMap = (mat: Material) => {
    setHighlightedMaterialId(mat.id);
    navigateTo('mapa');
  };

  const handleOpenMovement = (mat: Material) => {
    setPreselectedMoveMaterial(mat);
    navigateTo('movimentacoes');
  };

  const handleOpenQR = (mat: Material) => {
    setQrSelectedId(mat.id);
    setQrDefaultMode('etiquetas');
    navigateTo('qrcode');
  };

  const handleRegisterAddress = (mat: Material) => {
    setEditMaterialTarget({ id: mat.id, focusAddress: true });
    navigateTo('materiais');
  };

  const safeBackgroundUrl =
    company.backgroundUrl &&
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(company.backgroundUrl)
      ? company.backgroundUrl
      : '';

  return (
    <div className="relative min-h-screen bg-[#0A0C10] text-[#F1F3F6] flex">
      {/* Fixed ultra-subtle company background layer */}
      {safeBackgroundUrl && (
        <>
          <img
            src={safeBackgroundUrl}
            alt=""
            aria-hidden="true"
            className="corp-app-bg-layer no-print"
          />
          <div
            aria-hidden="true"
            className="fixed inset-0 z-0 pointer-events-none bg-[#0A0C10]/35 no-print"
          />
        </>
      )}

      {/* Desktop Fixed Sidebar (Corporate Graphite Shell) */}
      <aside className="hidden md:flex md:w-[264px] md:flex-col md:fixed md:inset-y-0 bg-[#0E1117] border-r border-[#202632] z-30 no-print">
        <div className="px-5 py-4 border-b border-[#202632] flex items-center gap-3">
          {company.logoUrl ? (
            <img
              src={company.logoUrl}
              alt={company.name}
              className="w-9 h-9 rounded-md object-cover border border-[#C8A86B]/35 shrink-0"
              referrerPolicy="no-referrer"
            />
          ) : (
            <img
              src="/src/assets/images/almox_emblem_icon_1797879152334.jpg"
              alt="UM Studios · ALMOX"
              className="w-9 h-9 rounded-md object-cover border border-[#C8A86B]/35 shrink-0"
              referrerPolicy="no-referrer"
            />
          )}
          <div className="min-w-0">
            <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-[#C8A86B] truncate">
              UM Studios
            </p>
            <p className="text-[13px] font-semibold text-[#F1F3F6] truncate leading-tight">
              {company.name}
            </p>
            <p className="text-[10px] text-[#7D8798] truncate">ALMOX Inteligente</p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-3 space-y-4 overflow-y-auto">
          {NAV_GROUPS.map((group) => {
            const items = visibleNav.filter((item) => item.group === group.id);
            if (items.length === 0) return null;
            return (
              <div key={group.id} className="space-y-0.5">
                <p className="px-2.5 pb-1 text-[10px] font-medium uppercase tracking-[0.14em] text-[#667085]">
                  {group.label}
                </p>
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  const count =
                    item.id === 'estoque_baixo'
                      ? lowStockBadge
                      : item.id === 'requisicoes'
                      ? pendingReqBadge
                      : item.id === 'baixa'
                      ? pendingWriteOffBadge
                      : item.id === 'onbox'
                      ? pendingOnboxBadge
                      : 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-tour={`nav-${item.id}`}
                      onClick={() => navigateTo(item.id)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-[12px] font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#171B24] text-[#F1F3F6] border border-[#2C3444]'
                          : 'text-[#8E97A8] hover:text-[#E2E6EC] hover:bg-[#141820] border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-[15px] h-[15px] shrink-0 transition-colors ${
                            active ? 'text-[#C8A86B]' : 'text-[#6F798B]'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {count > 0 && (
                        <span
                          className={`font-mono text-[10px] tabular-nums shrink-0 ${
                            active ? 'text-[#DEC28A]' : 'text-[#9BA4B5]'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#202632] space-y-3 bg-[#0C0F14]">
          <PWAInstallButton />
          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => navigateTo('perfil')}
              className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-90 transition-opacity cursor-pointer"
              title="Abrir meu perfil"
            >
              {currentMember?.photoUrl ? (
                <img
                  src={currentMember.photoUrl}
                  alt={actorName}
                  className="w-8 h-8 rounded-lg object-cover border border-[#C8A86B]/35 shrink-0"
                />
              ) : (
                <span className="w-8 h-8 rounded-lg bg-[#1A202C] border border-[#2B3344] text-[11px] font-bold text-[#C8A86B] flex items-center justify-center shrink-0">
                  {actorName.trim().slice(0, 2).toUpperCase() || 'U'}
                </span>
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#F1F3F6] truncate">{actorName}</p>
                <p className="text-[11px] text-[#C8A86B] font-medium truncate">
                  Nível {actorLevel}
                  {isOwner ? ' · Dono' : ''}
                  {actorJobTitle ? (
                    <span className="text-[#7D8798] font-normal"> · {actorJobTitle}</span>
                  ) : null}
                </p>
                {effectiveAllowedCategories && (
                  <p className="text-[10px] text-[#C8A86B] truncate mt-0.5">
                    Escopo: {effectiveAllowedCategories.join(', ')}
                  </p>
                )}
              </div>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="p-2 rounded-md text-[#7D8798] hover:text-[#FCA5A5] hover:bg-[#161A22] transition-colors cursor-pointer shrink-0"
              title="Sair da conta"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative z-10 flex-1 md:pl-[264px] flex flex-col min-h-screen min-w-0">
        {/* Refined Executive Top Bar */}
        <header className="sticky top-0 z-20 h-14 bg-[#0A0C10]/95 backdrop-blur border-b border-[#202632] px-4 md:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 -ml-2 text-[#C6CDD8] hover:text-[#F1F3F6] cursor-pointer"
              aria-label="Abrir menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="hidden lg:inline text-[11px] uppercase tracking-[0.14em] text-[#667085] whitespace-nowrap">
                UM Studios
              </span>
              <span className="hidden lg:inline text-[#2C3444]">/</span>
              <h1 className="text-sm font-semibold text-[#F1F3F6] truncate tracking-[-0.01em]">
                {NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'ALMOX Inteligente'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-[11px] text-[#8E97A8] font-mono tabular-nums whitespace-nowrap">
              {visibleMaterials.length} itens
              <span className="text-[#2C3444] mx-2">|</span>
              {visibleAlerts.length} alertas
              {effectiveAllowedCategories ? ` · ${effectiveAllowedCategories.join(', ')}` : ''}
            </span>
            {canUseQRScanner && (
              <button
                type="button"
                onClick={() => {
                  setQrDefaultMode('scanner');
                  navigateTo('qrcode');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#C8A86B] text-[#0A0C10] text-xs font-semibold hover:bg-[#DEC28A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Escanear QR</span>
              </button>
            )}
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 md:p-6 lg:p-7 pb-24 md:pb-10 min-w-0">
          {syncError && (
            <div className="mb-4 flex items-center justify-between gap-3 px-4 py-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5] no-print">
              <span>{syncError}</span>
              <button
                type="button"
                onClick={() => setSyncError('')}
                className="p-1 text-[#FCA5A5] hover:text-white cursor-pointer shrink-0"
                aria-label="Fechar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {limitWarnings.length > 0 && (
            <div className="mb-4 px-4 py-2.5 rounded-lg bg-[#E5A93C]/10 border border-[#E5A93C]/30 text-xs text-[#FDE68A] no-print">
              Exibindo os registros mais recentes em: {limitWarnings.join(', ')}. Use filtros ou
              exporte relatórios para consultar o histórico completo.
            </div>
          )}
          {visibleNav.length === 0 ? (
            <div className="max-w-lg mx-auto my-12 bg-[#12151B] border border-[#242934] rounded-xl p-8 text-center space-y-3">
              <ShieldCheck className="w-8 h-8 text-[#C9A45C] mx-auto" />
              <h2 className="text-lg font-semibold text-[#F2F4F7]">Nenhuma tela liberada</h2>
              <p className="text-sm text-[#8C95A6] leading-relaxed">
                Seu nível de acesso atual ainda não possui abas habilitadas nesta empresa. Peça ao
                administrador para liberar as telas desejadas em Usuários e Permissões.
              </p>
              <button
                type="button"
                onClick={handleSignOut}
                className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#181C24] border border-[#242934] text-xs font-medium text-[#F2F4F7] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sair da conta
              </button>
            </div>
          ) : (
          <div key={activeTab} className="corp-view-enter">
          {activeTab === 'visao_geral' && canAccessTab('visao_geral') && (
            <OverviewDashboard
              company={company}
              materials={visibleMaterials}
              movements={visibleMovements}
              requisitions={visibleRequisitions}
              onboxRequests={visibleOnboxRequests}
              alerts={visibleAlerts}
              actorName={actorName}
              onNavigate={navigateTo}
              canAccessTab={canAccessTab}
              onOpenScanner={() => {
                setQrDefaultMode('scanner');
                navigateTo('qrcode');
              }}
            />
          )}

          {activeTab === 'mapa' && canAccessTab('mapa') && (
            <WarehouseMapView
              company={company}
              elements={mapElements}
              materials={visibleMaterials}
              permissions={permissions}
              isAdmin={isCompanyAdmin}
              actorUid={actorUid}
              actorName={actorName}
              highlightedMaterialId={highlightedMaterialId}
              onClearHighlight={() => setHighlightedMaterialId(null)}
              onSelectMaterialForAction={(mat, action) => {
                if (action === 'movimentar') handleOpenMovement(mat);
                if (action === 'qr') handleOpenQR(mat);
                if (action === 'editar') {
                  setEditMaterialTarget({ id: mat.id, focusAddress: false });
                  navigateTo('materiais');
                }
              }}
            />
          )}

          {activeTab === 'materiais' && canAccessTab('materiais') && (
            <MaterialsView
              company={company}
              materials={visibleMaterials}
              mapElements={mapElements}
              permissions={permissions}
              actorUid={actorUid}
              actorName={actorName}
              onLocateOnMap={handleLocateOnMap}
              onOpenMovement={handleOpenMovement}
              onOpenQR={handleOpenQR}
              initialEditMaterialId={editMaterialTarget?.id || null}
              focusAddressOnEdit={Boolean(editMaterialTarget?.focusAddress)}
              onClearInitialEdit={() => setEditMaterialTarget(null)}
            />
          )}

          {activeTab === 'movimentacoes' && canAccessTab('movimentacoes') && (
            <StockMovementsView
              company={company}
              materials={visibleMaterials}
              mapElements={mapElements}
              permissions={permissions}
              actorUid={actorUid}
              actorName={actorName}
              preselectedMaterial={preselectedMoveMaterial}
              onClearPreselected={() => setPreselectedMoveMaterial(null)}
            />
          )}

          {activeTab === 'requisicoes' && canAccessTab('requisicoes') && (
            <RequisitionsView
              company={company}
              materials={visibleMaterials}
              requisitions={visibleRequisitions}
              permissions={permissions}
              isAdmin={isCompanyAdmin}
              actorUid={actorUid}
              actorName={actorName}
              onOpenOnboxTab={canAccessTab('onbox') ? () => navigateTo('onbox') : undefined}
            />
          )}

          {activeTab === 'baixa' && canAccessTab('baixa') && (
            <WriteOffView
              company={company}
              requisitions={visibleRequisitions}
              permissions={permissions}
              isAdmin={isCompanyAdmin}
              actorUid={actorUid}
              actorName={actorName}
            />
          )}

          {activeTab === 'onbox' && canAccessTab('onbox') && (
            <OnboxView
              company={company}
              materials={visibleMaterials}
              onboxRequests={visibleOnboxRequests}
              permissions={permissions}
              isAdmin={isCompanyAdmin}
              actorUid={actorUid}
              actorName={actorName}
              onOpenPeriodsTab={
                canAccessTab('solicitacao_onbox') ? () => navigateTo('solicitacao_onbox') : undefined
              }
            />
          )}

          {activeTab === 'solicitacao_onbox' && canAccessTab('solicitacao_onbox') && (
            <OnboxPeriodsView
              company={company}
              onboxRequests={visibleOnboxRequests}
              permissions={permissions}
            />
          )}

          {activeTab === 'qrcode' && canAccessTab('qrcode') && (
            <QRCodeView
              company={company}
              materials={visibleMaterials}
              movements={visibleMovements}
              permissions={permissions}
              canAccessMap={canAccessTab('mapa')}
              initialSelectedId={qrSelectedId}
              defaultMode={qrDefaultMode}
              onLocateOnMap={handleLocateOnMap}
              onOpenMovement={handleOpenMovement}
              onRegisterAddress={handleRegisterAddress}
            />
          )}

          {activeTab === 'estoque_baixo' && canAccessTab('estoque_baixo') && (
            <LowStockView
              company={company}
              alerts={visibleAlerts}
              materials={visibleMaterials}
              permissions={permissions}
              actorUid={actorUid}
              actorName={actorName}
              onLocateMaterial={handleLocateOnMap}
              onOpenMovement={handleOpenMovement}
            />
          )}

          {activeTab === 'historico' && canAccessTab('historico') && (
            <HistoryView
              movements={visibleMovements}
              materials={visibleMaterials}
              auditLogs={auditLogs}
              levelChangeLogs={levelChangeLogs}
              canViewAllAudit={isLevel1Or2}
            />
          )}

          {activeTab === 'relatorios' && canAccessTab('relatorios') && (
            <ReportsView
              company={company}
              materials={visibleMaterials}
              movements={visibleMovements}
              alerts={visibleAlerts}
              permissions={permissions}
            />
          )}

          {activeTab === 'google_drive' && canAccessTab('google_drive') && (
            <GoogleDriveView
              company={company}
              materials={visibleMaterials}
              movements={visibleMovements}
              requisitions={visibleRequisitions}
              onboxRequests={visibleOnboxRequests}
              canExportReports={permissions.canExportReports}
            />
          )}

          {activeTab === 'ia' && canAccessTab('ia') && (
            <AIAssistantView
              company={company}
              materials={visibleMaterials}
              movements={visibleMovements}
              requisitions={visibleRequisitions}
              alerts={visibleAlerts}
            />
          )}

          {activeTab === 'perfil' && currentMember && (
            <ProfileView
              company={company}
              member={currentMember}
              user={user}
              actorLevel={actorLevel}
            />
          )}

          {activeTab === 'tutorial' && (
            <TutorialView
              actorLevel={actorLevel}
              onStartTour={() => {
                setActiveTourSteps(LEVEL_TUTORIALS[actorLevel].tourSteps);
                setTourOpen(true);
              }}
            />
          )}

          {activeTab === 'usuarios' && canAccessTab('usuarios') && (isLevel1Or2 || permissions.canManageUsers) && (
            <UsersRolesView
              company={company}
              members={members}
              roles={mergedRoles}
              presenceByUid={presenceByUid}
              availableCategories={availableCategories}
              actorUid={actorUid}
              actorName={actorName}
              actorLevel={actorLevel}
              canManageLevel2={isLevel1 || Boolean(permissions.canManageLevel2)}
              onOpenLevelsTab={() => navigateTo('niveis_permissoes')}
            />
          )}

          {activeTab === 'niveis_permissoes' && isLevel1Or2 && (
            <LevelsPermissionsView
              company={company}
              roles={mergedRoles}
              members={members}
              availableCategories={availableCategories}
              actorUid={actorUid}
              actorName={actorName}
              actorLevel={actorLevel}
              onOpenUsersTab={() => navigateTo('usuarios')}
            />
          )}

          {activeTab === 'logo_empresa' && canAccessTab('logo_empresa') && (isLevel1Or2 || permissions.canManageBrandInvite) && (
            <CompanyBrandInviteView
              company={company}
              actorUid={actorUid}
              actorName={actorName}
              canEditBackground={isLevel1Or2}
            />
          )}

          {activeTab === 'configuracoes' && canAccessTab('configuracoes') && (isLevel1Or2 || permissions.canManageSettings) && (
            <SettingsView
              company={company}
              auditLogs={auditLogs}
              memberCount={members.length}
              materialCount={visibleMaterials.length}
              canEdit={isLevel1Or2 || permissions.canManageSettings}
              canViewAudit={isLevel1Or2 || permissions.canViewHistory}
              canSeeMemberCount={isLevel1Or2 || permissions.canManageUsers}
            />
          )}
          </div>
          )}
        </main>
      </div>

      {/* Mobile Touch Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-[#0E1117]/95 backdrop-blur border-t border-[#202632] flex items-stretch justify-around px-1 no-print">
        {(
          [
            { id: 'visao_geral', label: 'Visão', icon: LayoutDashboard },
            { id: 'mapa', label: 'Mapa', icon: Map },
            { id: 'materiais', label: 'Itens', icon: Package },
            { id: 'qrcode', label: 'QR', icon: Camera, isScanner: true },
            { id: 'requisicoes', label: 'Pedir', icon: ClipboardList },
          ] as Array<{
            id: AppTab;
            label: string;
            icon: React.ComponentType<{ className?: string }>;
            isScanner?: boolean;
          }>
        )
          .filter((btn) => canAccessTab(btn.id))
          .slice(0, 4)
          .concat([{ id: 'visao_geral', label: 'Menu', icon: Menu }])
          .map((btn) => {
            const Icon = btn.icon;
            const isMenu = btn.label === 'Menu';
            const active = !isMenu && activeTab === btn.id;
            return (
              <button
                key={btn.label}
                type="button"
                onClick={() => {
                  if (isMenu) {
                    setMobileMenuOpen(true);
                  } else {
                    if (btn.isScanner) setQrDefaultMode('scanner');
                    navigateTo(btn.id);
                  }
                }}
                className={`flex-1 flex flex-col items-center justify-center gap-1 min-h-[44px] cursor-pointer transition-colors ${
                  active ? 'text-[#C8A86B]' : 'text-[#7D8798]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium">{btn.label}</span>
              </button>
            );
          })}
      </nav>

      {/* Mobile Full Drawer Menu */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-black/80 flex">
          <div className="w-72 max-w-[85vw] bg-[#0E1117] h-full border-r border-[#202632] flex flex-col">
            <div className="p-4 border-b border-[#202632] flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-[0.18em] text-[#C8A86B]">UM Studios</p>
                <p className="text-sm font-semibold text-[#F1F3F6] truncate">{company.name}</p>
                <p className="text-[11px] text-[#7D8798]">ALMOX Inteligente</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-[#8E97A8] hover:text-[#F1F3F6] cursor-pointer"
                aria-label="Fechar menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-4 overflow-y-auto">
              {NAV_GROUPS.map((group) => {
                const items = visibleNav.filter((item) => item.group === group.id);
                if (items.length === 0) return null;
                return (
                  <div key={group.id} className="space-y-0.5">
                    <p className="px-3 pb-1 text-[10px] font-medium uppercase tracking-[0.14em] text-[#667085]">
                      {group.label}
                    </p>
                    {items.map((item) => {
                      const Icon = item.icon;
                      const active = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => navigateTo(item.id)}
                          className={`w-full min-h-[42px] flex items-center gap-3 px-3 py-2 rounded-md text-[13px] font-medium cursor-pointer ${
                            active
                              ? 'bg-[#171B24] text-[#F1F3F6] border border-[#2C3444]'
                              : 'text-[#8E97A8] border border-transparent'
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              active ? 'text-[#C8A86B]' : 'text-[#6F798B]'
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#202632] space-y-3 bg-[#0C0F14]">
              <button
                type="button"
                onClick={() => navigateTo('perfil')}
                className="w-full flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
              >
                {currentMember?.photoUrl ? (
                  <img
                    src={currentMember.photoUrl}
                    alt={actorName}
                    className="w-8 h-8 rounded-lg object-cover border border-[#C8A86B]/35 shrink-0"
                  />
                ) : (
                  <span className="w-8 h-8 rounded-lg bg-[#1A202C] border border-[#2B3344] text-[11px] font-bold text-[#C8A86B] flex items-center justify-center shrink-0">
                    {actorName.trim().slice(0, 2).toUpperCase() || 'U'}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#F1F3F6] truncate">{actorName}</p>
                  <p className="text-[11px] text-[#C8A86B] font-medium truncate">
                    Nível {actorLevel}
                    {isOwner ? ' · Dono' : ''}
                    {actorJobTitle ? (
                      <span className="text-[#7D8798] font-normal"> · {actorJobTitle}</span>
                    ) : null}
                  </p>
                </div>
              </button>
              <PWAInstallButton />
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full min-h-[42px] flex items-center justify-center gap-2 rounded-md bg-[#161A22] border border-[#232A36] text-xs font-medium text-[#FCA5A5] cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sair da conta
              </button>
            </div>
          </div>
          <button
            type="button"
            className="flex-1 cursor-default"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Fechar"
          />
        </div>
      )}

      <SpotlightTour
        open={tourOpen}
        steps={activeTourSteps.length > 0 ? activeTourSteps : LEVEL_TUTORIALS[actorLevel].tourSteps}
        level={actorLevel}
        onFinish={handleFinishOrSkipTour}
        onSkip={handleFinishOrSkipTour}
      />

      <SandConstructionOverlay
        visible={idleVisible}
        exiting={idleExiting}
        companyLogoUrl={company?.logoUrl}
        companyName={company?.name}
        onExited={() => {
          setIdleVisible(false);
          setIdleExiting(false);
        }}
      />

      <OfflineBanner />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AlmoxApp />
    </ErrorBoundary>
  );
}
