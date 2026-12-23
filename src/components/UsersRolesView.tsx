import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Check,
  UserPlus,
  Trash2,
  Layers,
  Search,
  Pencil,
  ArrowRightLeft,
  ShieldAlert,
  LayoutGrid,
  Lock,
} from 'lucide-react';
import { MobileFullscreenModal } from './MobileFullscreenModal';
import {
  ACCESS_LEVELS,
  AccessLevel,
  AppTab,
  Company,
  CompanyMember,
  CustomRole,
  LEVEL_6_ASSIGNABLE_SCREENS,
  LEVEL_DESCRIPTIONS,
  MemberStatus,
  ONLINE_THRESHOLD_MS,
  UserPresence,
  getAccessLevelFromRole,
  inferJobTitleFromLegacyRole,
  isLegacyRoleId,
  roleIdForLevel,
  sanitizeAllowedCategories,
  sanitizeAllowedScreens,
  toDateObject,
} from '../types/almox';
import {
  createCompanyMemberRecord,
  deleteCompanyMemberRecord,
  migrateLegacyMembersAndRoles,
  updateMemberRecord,
} from '../lib/almoxService';
import { formatFirestoreErrorMessage } from '../lib/firebase';

interface UsersRolesViewProps {
  company: Company;
  members: CompanyMember[];
  roles: CustomRole[];
  presenceByUid?: Record<string, UserPresence>;
  availableCategories: string[];
  actorUid: string;
  actorName: string;
  actorLevel: AccessLevel;
  canManageLevel2: boolean;
  onOpenLevelsTab: () => void;
}

function formatPresenceStatus(
  presence: UserPresence | undefined,
  nowMs: number
): { online: boolean; label: string } {
  const dt = presence?.lastSeenAt ? toDateObject(presence.lastSeenAt) : null;
  if (!dt) return { online: false, label: 'Nunca visto' };
  const diffMs = Math.max(0, nowMs - dt.getTime());
  if (diffMs <= ONLINE_THRESHOLD_MS) {
    return { online: true, label: 'Online' };
  }
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) {
    return { online: false, label: `Visto há ${mins} min` };
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return { online: false, label: `Visto há ${hours} h` };
  }
  const dateStr = dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  const timeStr = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return { online: false, label: `Último acesso: ${dateStr} ${timeStr}` };
}

interface CategorySelectorProps {
  availableCategories: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  helperText?: string;
}

export const CategorySelector: React.FC<CategorySelectorProps> = ({
  availableCategories,
  selected,
  onChange,
  disabled,
  helperText,
}) => {
  const [customInput, setCustomInput] = useState('');

  const allOptions = useMemo(() => {
    const map = new globalThis.Map<string, string>();
    [...availableCategories, ...selected].forEach((c) => {
      const t = c.trim();
      if (!t) return;
      const k = t.toLowerCase();
      if (!map.has(k)) map.set(k, t);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [availableCategories, selected]);

  const isSelected = (cat: string) =>
    selected.some((s) => s.trim().toLowerCase() === cat.trim().toLowerCase());

  const toggle = (cat: string) => {
    if (disabled) return;
    if (isSelected(cat)) {
      onChange(selected.filter((s) => s.trim().toLowerCase() !== cat.trim().toLowerCase()));
    } else {
      onChange(sanitizeAllowedCategories([...selected, cat]));
    }
  };

  const handleAddCustom = () => {
    if (disabled) return;
    const t = customInput.trim();
    if (!t) return;
    onChange(sanitizeAllowedCategories([...selected, t]));
    setCustomInput('');
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#8E97A8]">
          {helperText ||
            'Nenhuma selecionada = vê todas as categorias. Marque para restringir o acesso.'}
        </p>
        {!disabled && selected.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-[11px] font-medium text-[#DEC28A] hover:underline cursor-pointer"
          >
            Liberar todas
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {allOptions.map((cat) => {
          const checked = isSelected(cat);
          return (
            <label
              key={cat}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-md border text-xs transition-colors ${
                disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
              } ${
                checked
                  ? 'bg-[#C8A86B]/12 border-[#C8A86B]/50 text-[#F1F3F6]'
                  : 'bg-[#0A0C10] border-[#232A36] text-[#8E97A8] hover:text-[#F1F3F6]'
              }`}
            >
              <input
                type="checkbox"
                disabled={disabled}
                checked={checked}
                onChange={() => toggle(cat)}
                className="accent-[#C8A86B] w-3.5 h-3.5 shrink-0"
              />
              <span className="truncate">{cat}</span>
            </label>
          );
        })}
      </div>

      {!disabled && (
        <div className="flex items-center gap-2">
          <input
            type="text"
            maxLength={80}
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddCustom();
              }
            }}
            placeholder="Adicionar categoria (ex.: Uniformes, Química)"
            className="flex-1 px-3 py-2 rounded-md bg-[#0A0C10] border border-[#232A36] text-xs text-[#F1F3F6] placeholder:text-[#5E6778]"
          />
          <button
            type="button"
            onClick={handleAddCustom}
            className="px-3 py-2 rounded-md bg-[#161A22] border border-[#232A36] text-xs font-medium text-[#F1F3F6] hover:border-[#C8A86B]/40 cursor-pointer shrink-0"
          >
            Adicionar
          </button>
        </div>
      )}
    </div>
  );
};

interface ScreenSelectorProps {
  selected: AppTab[];
  onChange: (next: AppTab[]) => void;
  disabled?: boolean;
}

export const ScreenSelector: React.FC<ScreenSelectorProps> = ({
  selected,
  onChange,
  disabled,
}) => {
  const toggle = (screenId: AppTab) => {
    if (disabled) return;
    if (selected.includes(screenId)) {
      onChange(selected.filter((id) => id !== screenId));
    } else {
      onChange(sanitizeAllowedScreens([...selected, screenId]));
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#8E97A8]">
          Deixe vazio para seguir o padrão do Nível 6 ou marque exatamente quais telas o usuário verá.
        </p>
        {!disabled && selected.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="text-[11px] font-medium text-[#DEC28A] hover:underline cursor-pointer"
          >
            Usar padrão do Nível 6
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {LEVEL_6_ASSIGNABLE_SCREENS.map((screen) => {
          const checked = selected.includes(screen.id);
          return (
            <label
              key={screen.id}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-md border text-xs transition-colors ${
                disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
              } ${
                checked
                  ? 'bg-[#C8A86B]/12 border-[#C8A86B]/50 text-[#F1F3F6]'
                  : 'bg-[#0A0C10] border-[#232A36] text-[#8E97A8] hover:text-[#F1F3F6]'
              }`}
            >
              <input
                type="checkbox"
                disabled={disabled}
                checked={checked}
                onChange={() => toggle(screen.id)}
                className="accent-[#C8A86B] w-3.5 h-3.5 shrink-0"
              />
              <span className="truncate">{screen.label}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
};

const LEVEL_COLOR_TEXT: Record<AccessLevel, string> = {
  1: 'text-[#DEC28A]',
  2: 'text-[#E2E6EC]',
  3: 'text-[#93C5FD]',
  4: 'text-[#86EFAC]',
  5: 'text-[#C6CDD8]',
  6: 'text-[#9BA4B5]',
};

export const UsersRolesView: React.FC<UsersRolesViewProps> = ({
  company,
  members,
  roles,
  presenceByUid = {},
  availableCategories,
  actorUid,
  actorName,
  actorLevel,
  canManageLevel2,
  onOpenLevelsTab,
}) => {
  const canSeePresence = actorLevel === 1 || actorLevel === 2;
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!canSeePresence) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [canSeePresence]);
  const [copied, setCopied] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [levelFilter, setLevelFilter] = useState<'todos' | AccessLevel>('todos');
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [migrating, setMigrating] = useState(false);

  // Create user modal
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserJobTitle, setNewUserJobTitle] = useState('');
  const [newUserLevel, setNewUserLevel] = useState<AccessLevel>(5);
  const [newUserStatus, setNewUserStatus] = useState<MemberStatus>('approved');
  const [newUserCategories, setNewUserCategories] = useState<string[]>([]);
  const [newUserScreens, setNewUserScreens] = useState<AppTab[]>([]);
  const [creatingUser, setCreatingUser] = useState(false);

  // Edit user modal (cargo, nível, categorias & telas para Nível 6)
  const [editingMember, setEditingMember] = useState<CompanyMember | null>(null);
  const [editJobTitle, setEditJobTitle] = useState('');
  const [editLevel, setEditLevel] = useState<AccessLevel>(6);
  const [editCategories, setEditCategories] = useState<string[]>([]);
  const [editScreens, setEditScreens] = useState<AppTab[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete confirmation modal
  const [memberToDelete, setMemberToDelete] = useState<CompanyMember | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pendingSelfLevel, setPendingSelfLevel] = useState<{ member: CompanyMember; nextLevel: AccessLevel } | null>(null);
  const [savingSelfLevel, setSavingSelfLevel] = useState(false);

  const getMemberLevel = (m: CompanyMember): AccessLevel =>
    getAccessLevelFromRole(m.role, {
      isOwner: m.uid === company.ownerUid && (m.accessLevel === undefined || m.accessLevel === null),
      accessLevel: m.accessLevel,
    });

  const isLevel1Actor = actorLevel === 1;
  const assignableLevels: AccessLevel[] = useMemo(() => {
    if (isLevel1Actor) return [1, 2, 3, 4, 5, 6];
    if (canManageLevel2) return [2, 3, 4, 5, 6];
    return [3, 4, 5, 6];
  }, [isLevel1Actor, canManageLevel2]);

  const createAssignableLevels: AccessLevel[] = useMemo(
    () => assignableLevels.filter((lv) => lv !== 1),
    [assignableLevels]
  );

  const canModifyTarget = (member: CompanyMember): boolean => {
    // Only Level 1 users may alter their own level
    if (member.uid === actorUid) return isLevel1Actor;
    const targetLevel = getMemberLevel(member);
    // Any Level 1 can manage any other user (including ownerUid and other Level 1s)
    if (isLevel1Actor) return true;
    if (targetLevel === 1) return false;
    if (targetLevel === 2) return canManageLevel2;
    return true;
  };

  const canDeleteOrSuspendTarget = (member: CompanyMember): boolean => {
    if (member.uid === actorUid) return false;
    if (!canModifyTarget(member)) return false;
    return getMemberLevel(member) !== 1;
  };

  const legacyMembersCount = useMemo(
    () =>
      members.filter((m) => isLegacyRoleId(m.role) || !m.accessLevel).length,
    [members]
  );

  const levelCounts = useMemo(() => {
    const counts: Record<AccessLevel, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    for (const m of members) {
      const lv = getMemberLevel(m);
      counts[lv] += 1;
    }
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members, company.ownerUid]);

  const filteredMembers = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return [...members]
      .filter((m) => {
        const lv = getMemberLevel(m);
        if (levelFilter !== 'todos' && lv !== levelFilter) return false;
        if (!q) return true;
        const job = (m.jobTitle || inferJobTitleFromLegacyRole(m.role, m.department)).toLowerCase();
        return (
          m.displayName.toLowerCase().includes(q) ||
          m.email.toLowerCase().includes(q) ||
          job.includes(q) ||
          `nível ${lv}`.includes(q) ||
          `nivel ${lv}`.includes(q)
        );
      })
      .sort((a, b) => {
        const lvA = getMemberLevel(a);
        const lvB = getMemberLevel(b);
        if (lvA !== lvB) return lvA - lvB;
        return a.displayName.localeCompare(b.displayName, 'pt-BR');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members, levelFilter, searchText, company.ownerUid]);

  const notify = (msg: string) => {
    setErrorMsg('');
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 4000);
  };

  const notifyError = (err: unknown, fallback: string) => {
    setFeedback('');
    setErrorMsg(
      formatFirestoreErrorMessage(err, {
        permissionMessage: 'Você não tem permissão para gerenciar este usuário.',
        fallbackMessage: fallback,
      })
    );
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(company.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleMigrateLegacy = async () => {
    setMigrating(true);
    setErrorMsg('');
    try {
      const res = await migrateLegacyMembersAndRoles({
        company,
        members,
        existingRoles: roles,
        actorUid,
        actorName,
      });
      notify(
        `Migração concluída: ${res.migratedUsers} usuário(s) atualizado(s) para o padrão Nível 1 a Nível 6. Revise os níveis na tabela abaixo.`
      );
    } catch (err) {
      notifyError(err, 'Não foi possível concluir a migração dos níveis.');
    } finally {
      setMigrating(false);
    }
  };

  const openCreateUserModal = () => {
    setNewUserName('');
    setNewUserEmail('');
    setNewUserJobTitle('');
    setNewUserLevel(createAssignableLevels.includes(5) ? 5 : createAssignableLevels[0] || 6);
    setNewUserStatus('approved');
    setNewUserCategories([]);
    setNewUserScreens([]);
    setCreateModalOpen(true);
  };

  const handleCreateUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName.trim() || !newUserEmail.trim()) return;
    if (members.length >= company.maxUsers) {
      setErrorMsg(`Limite de ${company.maxUsers} usuários atingido.`);
      return;
    }
    setCreatingUser(true);
    setErrorMsg('');
    try {
      await createCompanyMemberRecord({
        companyId: company.id,
        displayName: newUserName.trim(),
        email: newUserEmail.trim(),
        role: roleIdForLevel(newUserLevel),
        status: newUserStatus,
        jobTitle: newUserJobTitle.trim(),
        department: newUserJobTitle.trim(),
        allowedCategories: newUserLevel === 6 ? newUserCategories : [],
        allowedScreens: newUserLevel === 6 ? newUserScreens : [],
        actorUid,
        actorName,
      });
      setCreateModalOpen(false);
      notify(`Usuário "${newUserName.trim()}" criado no Nível ${newUserLevel}.`);
    } catch (err) {
      notifyError(err, 'Não foi possível criar o usuário.');
    } finally {
      setCreatingUser(false);
    }
  };

  const executeLevelChange = async (member: CompanyMember, nextLevel: AccessLevel) => {
    const jobTitle = member.jobTitle || inferJobTitleFromLegacyRole(member.role, member.department);
    const allowedCategories = nextLevel === 6 ? sanitizeAllowedCategories(member.allowedCategories) : [];
    const allowedScreens = nextLevel === 6 ? sanitizeAllowedScreens(member.allowedScreens) : [];

    try {
      await updateMemberRecord({
        companyId: company.id,
        member,
        status: member.status,
        role: roleIdForLevel(nextLevel),
        jobTitle,
        allowedCategories,
        allowedScreens,
        actorUid,
        actorName,
      });
      notify(
        member.uid === actorUid
          ? `Seu nível foi alterado para Nível ${nextLevel}.`
          : `"${member.displayName}" agora está no Nível ${nextLevel}.`
      );
    } catch (err) {
      notifyError(err, 'Não foi possível alterar o nível do usuário.');
    }
  };

  const handleQuickLevelChange = async (member: CompanyMember, nextLevel: AccessLevel) => {
    if (!canModifyTarget(member)) return;
    if (!assignableLevels.includes(nextLevel)) {
      setErrorMsg(`Seu nível não permite atribuir o Nível ${nextLevel}.`);
      return;
    }
    const prevLevel = getMemberLevel(member);
    if (prevLevel === nextLevel) return;

    if (member.uid === actorUid && prevLevel === 1 && nextLevel !== 1) {
      setPendingSelfLevel({ member, nextLevel });
      return;
    }

    if (prevLevel !== 1 && nextLevel === 1 && member.status !== 'approved') {
      setErrorMsg('Apenas usuários aprovados podem ser promovidos a Nível 1.');
      return;
    }

    await executeLevelChange(member, nextLevel);
  };

  const handleConfirmSelfLevel = async () => {
    if (!pendingSelfLevel) return;
    setSavingSelfLevel(true);
    setErrorMsg('');
    try {
      await executeLevelChange(pendingSelfLevel.member, pendingSelfLevel.nextLevel);
      setPendingSelfLevel(null);
    } finally {
      setSavingSelfLevel(false);
    }
  };

  const handleQuickStatusChange = async (
    member: CompanyMember,
    level: AccessLevel,
    nextStatus: MemberStatus
  ) => {
    if (!canDeleteOrSuspendTarget(member)) return;
    try {
      await updateMemberRecord({
        companyId: company.id,
        member,
        status: nextStatus,
        role: roleIdForLevel(level),
        actorUid,
        actorName,
      });
      notify(
        nextStatus === 'approved'
          ? `"${member.displayName}" aprovado com sucesso.`
          : `"${member.displayName}" suspenso com sucesso.`
      );
    } catch (err) {
      notifyError(
        err,
        nextStatus === 'approved'
          ? 'Não foi possível aprovar o usuário.'
          : 'Não foi possível suspender o usuário.'
      );
    }
  };

  const openEditModal = (member: CompanyMember) => {
    const currentLevel = getMemberLevel(member);
    setEditingMember(member);
    setEditJobTitle(
      member.jobTitle || inferJobTitleFromLegacyRole(member.role, member.department)
    );
    setEditLevel(currentLevel);
    setEditCategories(sanitizeAllowedCategories(member.allowedCategories));
    setEditScreens(sanitizeAllowedScreens(member.allowedScreens));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember || !canModifyTarget(editingMember)) return;
    if (!assignableLevels.includes(editLevel)) {
      setErrorMsg(`Seu nível não permite atribuir o Nível ${editLevel}.`);
      return;
    }

    const prevLevel = getMemberLevel(editingMember);
    if (prevLevel !== 1 && editLevel === 1 && editingMember.status !== 'approved') {
      setErrorMsg('Apenas usuários aprovados podem ser promovidos a Nível 1.');
      return;
    }

    setSavingEdit(true);
    setErrorMsg('');
    try {
      await updateMemberRecord({
        companyId: company.id,
        member: editingMember,
        status: editingMember.status,
        role: roleIdForLevel(editLevel),
        jobTitle: editJobTitle.trim(),
        department: editJobTitle.trim(),
        allowedCategories: editLevel === 6 ? editCategories : [],
        allowedScreens: editLevel === 6 ? editScreens : [],
        actorUid,
        actorName,
      });
      notify(`Dados de "${editingMember.displayName}" atualizados.`);
      setEditingMember(null);
    } catch (err) {
      notifyError(err, 'Não foi possível salvar as alterações do usuário.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!memberToDelete) return;
    setDeleting(true);
    setErrorMsg('');
    try {
      await deleteCompanyMemberRecord({
        companyId: company.id,
        member: memberToDelete,
        actorUid,
        actorName,
      });
      notify(`Usuário "${memberToDelete.displayName}" removido.`);
      setMemberToDelete(null);
    } catch (err) {
      notifyError(err, 'Não foi possível remover o usuário.');
    } finally {
      setDeleting(false);
    }
  };

  const getDisplayJobTitle = (m: CompanyMember): string => {
    if (m.jobTitle && m.jobTitle.trim()) return m.jobTitle.trim();
    const inferred = inferJobTitleFromLegacyRole(m.role, m.department);
    return inferred || '—';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F1F3F6] tracking-[-0.01em]">
            Usuários e Permissões
          </h2>
          <p className="text-xs text-[#8E97A8] mt-0.5 tabular-nums">
            {members.length} / {company.maxUsers} usuários · Controle por Nível 1 a Nível 6 (cargo é apenas informativo)
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onOpenLevelsTab}
            className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#11141B] border border-[#232A36] text-xs font-medium text-[#C6CDD8] hover:border-[#C8A86B]/50 hover:text-[#F1F3F6] transition-colors cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[#C8A86B]" />
            <span>Níveis e permissões</span>
          </button>
          <button
            type="button"
            onClick={handleCopyInvite}
            className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#11141B] border border-[#232A36] text-xs text-[#DEC28A] font-mono cursor-pointer hover:border-[#C8A86B]/45 transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>Convite: {company.inviteCode}</span>
          </button>
          <button
            type="button"
            onClick={openCreateUserModal}
            className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#C8A86B] text-[#0A0C10] text-xs font-semibold hover:bg-[#DEC28A] transition-colors cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Novo usuário</span>
          </button>
        </div>
      </div>

      {/* Legacy Migration Banner (shown only to Nível 1 when unmigrated members exist) */}
      {isLevel1Actor && legacyMembersCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 rounded-lg bg-[#161A22] border border-[#C8A86B]/40">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-4 h-4 text-[#C8A86B] shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed">
              <p className="font-semibold text-[#F1F3F6]">
                {legacyMembersCount} usuário(s) ainda no formato antigo
              </p>
              <p className="text-[#8E97A8] mt-0.5">
                Migração automática: Dono → Nível 1 · Administrador → Nível 2 · Almoxarife → Nível 3 ·
                Funcionário → Nível 5 · Consulta, DP e Técnica de Segurança → Nível 6.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={migrating}
            onClick={handleMigrateLegacy}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#C8A86B] text-[#0A0C10] text-xs font-semibold hover:bg-[#DEC28A] disabled:opacity-60 cursor-pointer shrink-0 self-start sm:self-center"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>{migrating ? 'Migrando…' : 'Migrar para Níveis 1–6'}</span>
          </button>
        </div>
      )}

      {feedback && (
        <div className="px-4 py-2.5 rounded-md bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs text-[#86EFAC]">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="px-4 py-2.5 rounded-md bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
          {errorMsg}
        </div>
      )}

      {/* Search + Filter by Level */}
      <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between bg-[#11141B] border border-[#202632] rounded-lg p-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#7D8798] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Buscar por nome, cargo ou e-mail…"
            className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-md bg-[#0A0C10] border border-[#232A36] text-xs text-[#F1F3F6] placeholder:text-[#5E6778]"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 lg:pb-0">
          <button
            type="button"
            onClick={() => setLevelFilter('todos')}
            className={`px-3 py-1.5 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
              levelFilter === 'todos'
                ? 'bg-[#C8A86B] text-[#0A0C10] font-semibold'
                : 'text-[#8E97A8] hover:text-[#F1F3F6] hover:bg-[#161A22]'
            }`}
          >
            Todos ({members.length})
          </button>
          {ACCESS_LEVELS.map((lv) => (
            <button
              key={lv}
              type="button"
              onClick={() => setLevelFilter(lv)}
              className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                levelFilter === lv
                  ? 'bg-[#C8A86B] text-[#0A0C10] font-semibold'
                  : 'text-[#8E97A8] hover:text-[#F1F3F6] hover:bg-[#161A22]'
              }`}
            >
              Nível {lv} ({levelCounts[lv]})
            </button>
          ))}
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-[#11141B] border border-[#202632] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#202632] bg-[#0C0F14] text-[11px] font-medium uppercase tracking-[0.06em] text-[#7D8798]">
                <th className="py-3 px-4">Nome</th>
                <th className="py-3 px-4">Cargo (informativo)</th>
                <th className="py-3 px-4">Nível</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Escopo (Nível 6)</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A202B] text-sm">
              {filteredMembers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center text-xs text-[#7D8798]">
                    Nenhum usuário encontrado para o filtro selecionado.
                  </td>
                </tr>
              ) : (
                filteredMembers.map((m) => {
                  const isOwner = m.uid === company.ownerUid;
                  const isSelf = m.uid === actorUid;
                  const level = getMemberLevel(m);
                  const canEdit = canModifyTarget(m);
                  const canRemoveOrSuspend = canDeleteOrSuspendTarget(m);
                  const isLevel6 = level === 6;
                  const cats = sanitizeAllowedCategories(m.allowedCategories);
                  const screens = sanitizeAllowedScreens(m.allowedScreens);

                  return (
                    <tr key={m.uid} className="hover:bg-[#151922]/60 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#F1F3F6] text-[13px] flex items-center gap-2 flex-wrap">
                          <span>{m.displayName}</span>
                          {isSelf && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#C8A86B]/15 text-[#DEC28A] border border-[#C8A86B]/30">
                              Você
                            </span>
                          )}
                          {canSeePresence && (() => {
                            const status = formatPresenceStatus(presenceByUid[m.uid], nowMs);
                            return (
                              <span
                                className={`inline-flex items-center gap-1.5 text-[10px] font-medium whitespace-nowrap ${
                                  status.online ? 'text-[#86EFAC]' : 'text-[#8E97A8]'
                                }`}
                                title={status.online ? 'Ativo nos últimos 5 minutos' : status.label}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    status.online ? 'bg-[#22C55E]' : 'bg-[#5E6778]'
                                  }`}
                                />
                                <span>{status.label}</span>
                              </span>
                            );
                          })()}
                        </div>
                        <p className="text-[11px] font-mono text-[#7D8798]">{m.email}</p>
                      </td>

                      <td className="py-3 px-4 text-xs text-[#C6CDD8]">
                        {getDisplayJobTitle(m)}
                      </td>

                      <td className="py-3 px-4">
                        {canEdit ? (
                          <div className="inline-flex items-center gap-2">
                            <select
                              value={level}
                              onChange={(e) =>
                                handleQuickLevelChange(m, Number(e.target.value) as AccessLevel)
                              }
                              className={`px-2.5 py-1.5 rounded-md bg-[#0A0C10] border border-[#232A36] text-xs font-medium cursor-pointer ${LEVEL_COLOR_TEXT[level]}`}
                            >
                              {assignableLevels.map((lv) => (
                                <option key={lv} value={lv} className="text-[#F1F3F6] bg-[#0A0C10]">
                                  Nível {lv}
                                </option>
                              ))}
                            </select>
                            {isOwner && (
                              <span className="text-[11px] text-[#DEC28A] font-medium whitespace-nowrap">
                                Dono
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className={`inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums ${LEVEL_COLOR_TEXT[level]}`}>
                            {isSelf && <Lock className="w-3 h-3 opacity-80" />}
                            <span>
                              Nível {level}
                              {isOwner ? ' · Dono' : ''}
                            </span>
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-xs font-medium">
                        <span
                          className={
                            m.status === 'approved'
                              ? 'text-[#86EFAC]'
                              : m.status === 'pending'
                              ? 'text-[#DEC28A]'
                              : 'text-[#FCA5A5]'
                          }
                        >
                          {m.status === 'approved'
                            ? 'Aprovado'
                            : m.status === 'pending'
                            ? 'Pendente'
                            : 'Suspenso'}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-xs">
                        {isLevel6 ? (
                          <div className="space-y-0.5 max-w-[260px]">
                            <p className={cats.length > 0 ? 'text-[#DEC28A]' : 'text-[#8E97A8]'}>
                              {cats.length > 0 ? cats.join(', ') : 'Todas as categorias'}
                            </p>
                            <p className="text-[11px] text-[#6F798B] truncate">
                              {screens.length > 0
                                ? `${screens.length} tela(s) selecionada(s)`
                                : 'Telas padrão do Nível 6'}
                            </p>
                          </div>
                        ) : (
                          <span className="text-[#6F798B]">Pelo Nível {level}</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditModal(m)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#0A0C10] border border-[#232A36] text-[11px] font-medium text-[#C6CDD8] hover:border-[#C8A86B]/50 hover:text-[#F1F3F6] cursor-pointer"
                            >
                              {isLevel6 ? (
                                <Layers className="w-3.5 h-3.5 text-[#C8A86B]" />
                              ) : (
                                <Pencil className="w-3 h-3 text-[#C8A86B]" />
                              )}
                              <span>{isLevel6 ? 'Editar / Acesso' : 'Editar'}</span>
                            </button>
                          )}

                          {canRemoveOrSuspend && m.status !== 'approved' && (
                            <button
                              type="button"
                              onClick={() => handleQuickStatusChange(m, level, 'approved')}
                              className="px-2.5 py-1.5 rounded-md bg-[#22C55E]/12 border border-[#22C55E]/35 text-[11px] font-medium text-[#86EFAC] cursor-pointer"
                            >
                              Aprovar
                            </button>
                          )}

                          {canRemoveOrSuspend && m.status !== 'suspended' && (
                            <button
                              type="button"
                              onClick={() => handleQuickStatusChange(m, level, 'suspended')}
                              className="px-2.5 py-1.5 rounded-md bg-[#EF4444]/10 border border-[#EF4444]/30 text-[11px] font-medium text-[#FCA5A5] cursor-pointer"
                            >
                              Suspender
                            </button>
                          )}

                          {canRemoveOrSuspend && (
                            <button
                              type="button"
                              onClick={() => setMemberToDelete(m)}
                              title="Remover usuário"
                              className="p-1.5 rounded-md text-[#7D8798] hover:text-[#FCA5A5] hover:bg-[#161A22] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Create User */}
      <MobileFullscreenModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="Cadastrar novo usuário"
        formId="create-user-form"
        onSubmit={handleCreateUserSubmit}
        maxWidthClass="sm:max-w-2xl"
        maxHeightClass="sm:max-h-[90vh]"
        surfaceClassName="bg-[#11141B] sm:border-[#232A36] sm:rounded-lg"
        headerBorderClassName="border-[#202632]"
        footerBorderClassName="border-[#202632]"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateModalOpen(false)}
              className="flex-1 sm:flex-none min-h-[46px] sm:min-h-0 px-4 py-2.5 sm:py-2 rounded-md bg-[#161A22] border border-[#232A36] text-sm sm:text-xs font-medium text-[#8E97A8] hover:text-[#F1F3F6] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="create-user-form"
              disabled={creatingUser}
              className="flex-1 sm:flex-none min-h-[46px] sm:min-h-0 px-4 py-2.5 sm:py-2 rounded-md bg-[#C8A86B] text-[#0A0C10] text-sm sm:text-xs font-semibold hover:bg-[#DEC28A] cursor-pointer disabled:opacity-60"
            >
              {creatingUser ? 'Salvando…' : 'Criar usuário'}
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-3">
          <div>
            <label className="block text-xs font-medium text-[#8E97A8] mb-1.5 sm:mb-1">Nome</label>
            <input
              type="text"
              required
              maxLength={120}
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              placeholder="Ex.: Maria Oliveira"
              className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-md bg-[#0A0C10] border border-[#232A36] text-base sm:text-sm text-[#F1F3F6] focus:border-[#C8A86B] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#8E97A8] mb-1.5 sm:mb-1">E-mail</label>
            <input
              type="email"
              required
              maxLength={180}
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              placeholder="Ex.: maria@empresa.com.br"
              className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-md bg-[#0A0C10] border border-[#232A36] text-base sm:text-sm text-[#F1F3F6] focus:border-[#C8A86B] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-3">
          <div>
            <label className="block text-xs font-medium text-[#8E97A8] mb-1.5 sm:mb-1">
              Cargo (informativo)
            </label>
            <input
              type="text"
              maxLength={100}
              value={newUserJobTitle}
              onChange={(e) => setNewUserJobTitle(e.target.value)}
              placeholder="Ex.: Mestre de obra"
              className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-md bg-[#0A0C10] border border-[#232A36] text-base sm:text-sm text-[#F1F3F6] focus:border-[#C8A86B] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#8E97A8] mb-1.5 sm:mb-1">
              Nível de acesso
            </label>
            <select
              value={newUserLevel}
              onChange={(e) => setNewUserLevel(Number(e.target.value) as AccessLevel)}
              className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-md bg-[#0A0C10] border border-[#232A36] text-base sm:text-sm text-[#F1F3F6] focus:border-[#C8A86B] focus:outline-none"
            >
              {createAssignableLevels.map((lv) => (
                <option key={lv} value={lv}>
                  Nível {lv}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#8E97A8] mb-1.5 sm:mb-1">Status</label>
            <select
              value={newUserStatus}
              onChange={(e) => setNewUserStatus(e.target.value as MemberStatus)}
              className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-md bg-[#0A0C10] border border-[#232A36] text-base sm:text-sm text-[#F1F3F6] focus:border-[#C8A86B] focus:outline-none"
            >
              <option value="approved">Aprovado</option>
              <option value="pending">Pendente</option>
              <option value="suspended">Suspenso</option>
            </select>
          </div>
        </div>

        <p className="text-[11px] text-[#7D8798] bg-[#0A0C10] border border-[#202632] rounded-md px-3 py-2">
          <strong className="text-[#C6CDD8]">Nível {newUserLevel}:</strong>{' '}
          {LEVEL_DESCRIPTIONS[newUserLevel]}
          {isLevel1Actor && (
            <span className="block mt-1 text-[#DEC28A]">
              Para tornar alguém Nível 1, cadastre primeiro como Nível 2–6 e depois promova para Nível 1 na tabela de usuários.
            </span>
          )}
        </p>

        <p className="text-[11px] text-[#DEC28A] bg-[#C8A86B]/10 border border-[#C8A86B]/30 rounded-md px-3 py-2 leading-relaxed">
          <strong>Importante:</strong> este pré-cadastro cria apenas o registro administrativo do
          usuário. Para acessar o sistema com conta Google real, a pessoa deve entrar usando o{' '}
          <strong>código de convite da empresa</strong> (aba Logo e Convite) e depois ser aprovada
          com o nível desejado.
        </p>

        {newUserLevel === 6 && (
          <div className="space-y-4 pt-2 border-t border-[#202632]">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#DEC28A]">
                Categorias de material visíveis (Nível 6)
              </p>
              <CategorySelector
                availableCategories={availableCategories}
                selected={newUserCategories}
                onChange={setNewUserCategories}
              />
            </div>
            <div className="space-y-2 pt-2 border-t border-[#202632]">
              <p className="text-xs font-semibold text-[#DEC28A]">
                Telas visíveis no menu (Nível 6)
              </p>
              <ScreenSelector selected={newUserScreens} onChange={setNewUserScreens} />
            </div>
          </div>
        )}
      </MobileFullscreenModal>

      {/* Modal: Edit User */}
      <MobileFullscreenModal
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title="Editar usuário"
        subtitle={
          editingMember ? `${editingMember.displayName} · ${editingMember.email}` : undefined
        }
        formId="edit-user-form"
        onSubmit={handleSaveEdit}
        maxWidthClass="sm:max-w-2xl"
        maxHeightClass="sm:max-h-[90vh]"
        surfaceClassName="bg-[#11141B] sm:border-[#232A36] sm:rounded-lg"
        headerBorderClassName="border-[#202632]"
        footerBorderClassName="border-[#202632]"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditingMember(null)}
              className="flex-1 sm:flex-none min-h-[46px] sm:min-h-0 px-4 py-2.5 sm:py-2 rounded-md bg-[#161A22] border border-[#232A36] text-sm sm:text-xs font-medium text-[#8E97A8] hover:text-[#F1F3F6] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="edit-user-form"
              disabled={savingEdit}
              className="flex-1 sm:flex-none min-h-[46px] sm:min-h-0 px-4 py-2.5 sm:py-2 rounded-md bg-[#C8A86B] text-[#0A0C10] text-sm sm:text-xs font-semibold hover:bg-[#DEC28A] cursor-pointer disabled:opacity-60"
            >
              {savingEdit ? 'Salvando…' : 'Salvar alterações'}
            </button>
          </>
        }
      >
        {editingMember && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-3">
              <div>
                <label className="block text-xs font-medium text-[#8E97A8] mb-1.5 sm:mb-1">
                  Cargo (texto livre, informativo)
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={editJobTitle}
                  onChange={(e) => setEditJobTitle(e.target.value)}
                  placeholder="Ex.: Almoxarife, Técnica de Segurança…"
                  className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-md bg-[#0A0C10] border border-[#232A36] text-base sm:text-sm text-[#F1F3F6] focus:border-[#C8A86B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#8E97A8] mb-1.5 sm:mb-1">
                  Nível de acesso
                </label>
                <select
                  disabled={!canModifyTarget(editingMember)}
                  value={editLevel}
                  onChange={(e) => setEditLevel(Number(e.target.value) as AccessLevel)}
                  className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-md bg-[#0A0C10] border border-[#232A36] text-base sm:text-sm text-[#F1F3F6] disabled:opacity-60 focus:border-[#C8A86B] focus:outline-none"
                >
                  {assignableLevels.map((lv) => (
                    <option key={lv} value={lv}>
                      Nível {lv}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <p className="text-[11px] text-[#7D8798] bg-[#0A0C10] border border-[#202632] rounded-md px-3 py-2">
              <strong className="text-[#C6CDD8]">Nível {editLevel}:</strong>{' '}
              {LEVEL_DESCRIPTIONS[editLevel]}
              {editingMember.uid === actorUid && editLevel !== 1 && (
                <span className="block mt-1.5 text-[#FCA5A5]">
                  Atenção: ao reduzir o seu próprio nível para Nível {editLevel}, você perderá o acesso de Nível 1 imediatamente e precisará de outro Nível 1 para voltar.
                </span>
              )}
            </p>

            {editLevel === 6 && editingMember.uid !== actorUid && (
              <div className="space-y-4 pt-2 border-t border-[#202632]">
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#DEC28A]">
                    Categorias de material visíveis
                  </p>
                  <CategorySelector
                    availableCategories={availableCategories}
                    selected={editCategories}
                    onChange={setEditCategories}
                  />
                </div>
                <div className="space-y-2 pt-2 border-t border-[#202632]">
                  <p className="text-xs font-semibold text-[#DEC28A]">
                    Telas visíveis no menu
                  </p>
                  <ScreenSelector selected={editScreens} onChange={setEditScreens} />
                </div>
              </div>
            )}
          </>
        )}
      </MobileFullscreenModal>

      {/* Modal: Confirm Delete */}
      {memberToDelete && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#11141B] border border-[#232A36] rounded-lg p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#F1F3F6]">Remover usuário</h3>
            <p className="text-xs text-[#8E97A8] leading-relaxed">
              Tem certeza de que deseja remover{' '}
              <strong className="text-[#F1F3F6]">{memberToDelete.displayName}</strong> (
              {memberToDelete.email})? O acesso será revogado imediatamente e a ação ficará
              registrada no Histórico.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMemberToDelete(null)}
                className="px-4 py-2 rounded-md bg-[#161A22] border border-[#232A36] text-xs text-[#C6CDD8] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-md bg-[#EF4444] text-white text-xs font-semibold hover:bg-[#DC2626] disabled:opacity-60 cursor-pointer"
              >
                {deleting ? 'Removendo…' : 'Confirmar remoção'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal: Confirm Self Level Change */}
      {pendingSelfLevel && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#11141B] border border-[#232A36] rounded-lg p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#F1F3F6]">Alterar seu próprio nível</h3>
            <p className="text-xs text-[#8E97A8] leading-relaxed">
              Você está mudando seu acesso de <strong className="text-[#F1F3F6]">Nível 1</strong> para{' '}
              <strong className="text-[#DEC28A]">Nível {pendingSelfLevel.nextLevel}</strong>. Suas
              permissões serão reduzidas imediatamente e você precisará de outro usuário Nível 1 para
              voltar.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingSelfLevel(null)}
                className="px-4 py-2 rounded-md bg-[#161A22] border border-[#232A36] text-xs text-[#C6CDD8] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={savingSelfLevel}
                onClick={handleConfirmSelfLevel}
                className="px-4 py-2 rounded-md bg-[#C8A86B] text-[#0A0C10] text-xs font-semibold hover:bg-[#DEC28A] disabled:opacity-60 cursor-pointer"
              >
                {savingSelfLevel ? 'Alterando…' : `Confirmar Nível ${pendingSelfLevel.nextLevel}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
