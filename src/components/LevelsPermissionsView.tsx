import React, { useMemo, useState } from 'react';
import { Lock, RotateCcw, Layers, ShieldCheck } from 'lucide-react';
import { MobileFullscreenModal } from './MobileFullscreenModal';
import {
  ACCESS_LEVELS,
  AccessLevel,
  AppTab,
  Company,
  CompanyMember,
  CustomRole,
  DEFAULT_LEVEL_PERMISSIONS,
  LEVEL_DESCRIPTIONS,
  LEVEL_ROLE_IDS,
  PERMISSION_LABELS,
  PERMISSION_MATRIX_GROUPS,
  RolePermissions,
  getAccessLevelFromRole,
  inferJobTitleFromLegacyRole,
  roleIdForLevel,
  sanitizeAllowedCategories,
  sanitizeAllowedScreens,
} from '../types/almox';
import {
  resetLevelPermissionsToDefault,
  updateLevelPermissionToggle,
  updateMemberRecord,
} from '../lib/almoxService';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import { CategorySelector, ScreenSelector } from './UsersRolesView';

interface LevelsPermissionsViewProps {
  company: Company;
  roles: CustomRole[];
  members: CompanyMember[];
  availableCategories: string[];
  actorUid: string;
  actorName: string;
  actorLevel: AccessLevel;
  onOpenUsersTab: () => void;
}

export const LevelsPermissionsView: React.FC<LevelsPermissionsViewProps> = ({
  company,
  roles,
  members,
  availableCategories,
  actorUid,
  actorName,
  actorLevel,
  onOpenUsersTab,
}) => {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Inline modal to edit Nível 6 user's categories & screens directly from this tab
  const [editingMember, setEditingMember] = useState<CompanyMember | null>(null);
  const [editCats, setEditCats] = useState<string[]>([]);
  const [editScreens, setEditScreens] = useState<AppTab[]>([]);
  const [savingScope, setSavingScope] = useState(false);

  const isLevel1Actor = actorLevel === 1;

  // Build effective CustomRole objects for Níveis 1..6
  const levelRoles = useMemo(() => {
    const map = {} as Record<AccessLevel, CustomRole>;
    for (const lv of ACCESS_LEVELS) {
      const id = LEVEL_ROLE_IDS[lv];
      const existing = roles.find((r) => r.id === id);
      const perms: RolePermissions =
        lv === 1
          ? { ...DEFAULT_LEVEL_PERMISSIONS[1] }
          : {
              ...DEFAULT_LEVEL_PERMISSIONS[lv],
              ...(existing?.permissions || {}),
            };
      map[lv] = {
        id,
        name: `Nível ${lv}`,
        description: existing?.description || LEVEL_DESCRIPTIONS[lv],
        permissions: perms,
        allowedCategories: sanitizeAllowedCategories(existing?.allowedCategories),
        isSystem: true,
      };
    }
    return map;
  }, [roles]);

  const level6Members = useMemo(
    () =>
      members
        .filter(
          (m) =>
            getAccessLevelFromRole(m.role, {
              isOwner: m.uid === company.ownerUid,
              accessLevel: m.accessLevel,
            }) === 6
        )
        .sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR')),
    [members, company.ownerUid]
  );

  const notify = (msg: string) => {
    setErrorMsg('');
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3500);
  };

  const handleToggle = async (level: AccessLevel, key: keyof RolePermissions) => {
    if (level === 1) return;
    if (key === 'canManageLevel2' && !isLevel1Actor) return;
    const role = levelRoles[level];
    const currentVal = Boolean(role.permissions[key]);
    const cellKey = `${level}-${key}`;
    setBusyKey(cellKey);
    setErrorMsg('');
    try {
      await updateLevelPermissionToggle({
        companyId: company.id,
        role,
        level,
        permissionKey: key,
        nextValue: !currentVal,
        actorUid,
        actorName,
      });
      notify(
        `Nível ${level}: "${PERMISSION_LABELS[key]}" ${!currentVal ? 'ligado' : 'desligado'} e registrado no Histórico.`
      );
    } catch (err) {
      setErrorMsg(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para alterar esta permissão.',
          fallbackMessage: 'Não foi possível alterar esta permissão.',
        })
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleResetDefaults = async () => {
    setResetting(true);
    setErrorMsg('');
    try {
      await resetLevelPermissionsToDefault({
        companyId: company.id,
        actorLevel,
        existingRoles: roles,
        actorUid,
        actorName,
      });
      notify('Permissões dos Níveis 2 a 6 restauradas para o padrão inicial.');
    } catch (err) {
      setErrorMsg(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para restaurar permissões.',
          fallbackMessage: 'Não foi possível restaurar as permissões padrão.',
        })
      );
    } finally {
      setResetting(false);
    }
  };

  const openScopeModal = (member: CompanyMember) => {
    setEditingMember(member);
    setEditCats(sanitizeAllowedCategories(member.allowedCategories));
    setEditScreens(sanitizeAllowedScreens(member.allowedScreens));
  };

  const handleSaveScope = async () => {
    if (!editingMember) return;
    setSavingScope(true);
    setErrorMsg('');
    try {
      await updateMemberRecord({
        companyId: company.id,
        member: editingMember,
        status: editingMember.status,
        role: roleIdForLevel(6),
        allowedCategories: editCats,
        allowedScreens: editScreens,
        actorUid,
        actorName,
      });
      notify(`Acesso restrito de "${editingMember.displayName}" atualizado e salvo no Histórico.`);
      setEditingMember(null);
    } catch (err) {
      setErrorMsg(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para atualizar as restrições do usuário.',
          fallbackMessage: 'Não foi possível atualizar as restrições do usuário.',
        })
      );
    } finally {
      setSavingScope(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F1F3F6] tracking-[-0.01em]">
            Níveis e permissões
          </h2>
          <p className="text-xs text-[#8E97A8] mt-0.5">
            Matriz de acesso para Nível 1 a Nível 6 · Toda alteração vale imediatamente e fica registrada no Histórico
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onOpenUsersTab}
            className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#11141B] border border-[#232A36] text-xs font-medium text-[#C6CDD8] hover:border-[#C8A86B]/50 hover:text-[#F1F3F6] cursor-pointer"
          >
            <span>Gerenciar usuários</span>
          </button>
          <button
            type="button"
            disabled={resetting}
            onClick={handleResetDefaults}
            className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#11141B] border border-[#232A36] text-xs font-medium text-[#DEC28A] hover:border-[#C8A86B]/50 disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{resetting ? 'Restaurando…' : 'Restaurar padrão inicial'}</span>
          </button>
        </div>
      </div>

      {/* Security Locks Summary */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 rounded-lg bg-[#11141B] border border-[#202632] text-xs text-[#8E97A8]">
        <span className="inline-flex items-center gap-1.5 text-[#DEC28A]">
          <Lock className="w-3.5 h-3.5" />
          Nível 1 sempre ativo e bloqueado contra edição
        </span>
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[#C8A86B]" />
          Somente o Nível 1 altera “Gerenciar Nível 2”
        </span>
      </div>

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

      {/* Permissions Matrix Table */}
      <div className="bg-[#11141B] border border-[#202632] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-[#202632] bg-[#0C0F14]">
                <th className="py-3.5 px-4 text-[11px] font-medium uppercase tracking-[0.06em] text-[#7D8798] sticky left-0 bg-[#0C0F14] z-10 min-w-[270px]">
                  Ação / Módulo
                </th>
                {ACCESS_LEVELS.map((lv) => (
                  <th
                    key={lv}
                    className="py-3 px-2.5 text-center border-l border-[#1A202B] min-w-[88px]"
                  >
                    <p
                      className={`text-xs font-semibold tabular-nums ${
                        lv === 1 ? 'text-[#DEC28A]' : 'text-[#F1F3F6]'
                      }`}
                    >
                      Nível {lv}
                    </p>
                    {lv === 1 && (
                      <p className="text-[10px] text-[#7D8798] font-normal flex items-center justify-center gap-0.5 mt-0.5">
                        <Lock className="w-2.5 h-2.5" />
                        Fixo
                      </p>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMISSION_MATRIX_GROUPS.map((group) => (
                <React.Fragment key={group.id}>
                  <tr className="bg-[#0E1117] border-y border-[#1E2430]">
                    <td
                      colSpan={7}
                      className="py-2 px-4 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#C8A86B]"
                    >
                      {group.label}
                    </td>
                  </tr>
                  {group.keys.map((key) => {
                    const isLevel2GuardRow = key === 'canManageLevel2';
                    return (
                      <tr
                        key={key}
                        className="border-b border-[#191F29] hover:bg-[#151922]/55 transition-colors"
                      >
                        <td className="py-2.5 px-4 sticky left-0 bg-[#11141B] z-10">
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-[#E2E6EC]">
                              {PERMISSION_LABELS[key]}
                            </span>
                            {isLevel2GuardRow && (
                              <Lock
                                className="w-3 h-3 text-[#C8A86B] shrink-0"
                                aria-label="Somente Nível 1 pode alterar"
                              />
                            )}
                          </div>
                        </td>
                        {ACCESS_LEVELS.map((lv) => {
                          const checked = lv === 1 ? true : Boolean(levelRoles[lv].permissions[key]);
                          const locked = lv === 1 || (isLevel2GuardRow && !isLevel1Actor);
                          const isBusy = busyKey === `${lv}-${key}`;
                          return (
                            <td
                              key={lv}
                              className="py-2.5 px-2.5 text-center border-l border-[#1A202B]"
                            >
                              <button
                                type="button"
                                role="switch"
                                aria-checked={checked}
                                aria-label={`${PERMISSION_LABELS[key]} — Nível ${lv}`}
                                disabled={locked || isBusy}
                                onClick={() => handleToggle(lv, key)}
                                className={`relative inline-flex h-5 w-9 items-center rounded-full border transition-colors duration-150 ${
                                  locked
                                    ? 'cursor-not-allowed opacity-70'
                                    : 'cursor-pointer'
                                } ${
                                  checked
                                    ? 'bg-[#C8A86B] border-[#C8A86B]'
                                    : 'bg-[#0A0C10] border-[#2E3747]'
                                } ${isBusy ? 'opacity-50' : ''}`}
                              >
                                <span
                                  className={`inline-block h-3.5 w-3.5 transform rounded-full transition-transform duration-150 ${
                                    checked
                                      ? 'translate-x-[18px] bg-[#0A0C10]'
                                      : 'translate-x-[2px] bg-[#6F798B]'
                                  }`}
                                />
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Nível 6: Per-user categories and screens */}
      <div className="bg-[#11141B] border border-[#202632] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#202632] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#F1F3F6] flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#C8A86B]" />
              Nível 6 — Categorias e telas visíveis por usuário
            </h3>
            <p className="text-xs text-[#8E97A8] mt-0.5">
              Personalize exatamente o que cada usuário de acesso restrito pode consultar (ex.: DP vê apenas Eventos, Técnica de Segurança vê apenas EPI).
            </p>
          </div>
          <span className="text-[11px] font-mono text-[#7D8798] tabular-nums">
            {level6Members.length} usuário(s) no Nível 6
          </span>
        </div>

        {level6Members.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-[#7D8798]">
            Nenhum usuário está no Nível 6 no momento.
          </div>
        ) : (
          <div className="divide-y divide-[#1A202B]">
            {level6Members.map((m) => {
              const cats = sanitizeAllowedCategories(m.allowedCategories);
              const screens = sanitizeAllowedScreens(m.allowedScreens);
              const job =
                m.jobTitle || inferJobTitleFromLegacyRole(m.role, m.department) || 'Sem cargo informado';
              return (
                <div
                  key={m.uid}
                  className="px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-[#151922]/50 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F1F3F6] truncate">
                      {m.displayName}{' '}
                      <span className="text-xs font-normal text-[#7D8798]">· {job}</span>
                    </p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs mt-1">
                      <span className={cats.length > 0 ? 'text-[#DEC28A]' : 'text-[#8E97A8]'}>
                        Categorias: {cats.length > 0 ? cats.join(', ') : 'Todas'}
                      </span>
                      <span className="text-[#8E97A8]">
                        Telas:{' '}
                        {screens.length > 0 ? `${screens.length} selecionada(s)` : 'Padrão do Nível 6'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openScopeModal(m)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0A0C10] border border-[#232A36] text-xs font-medium text-[#C6CDD8] hover:border-[#C8A86B]/50 hover:text-[#F1F3F6] cursor-pointer self-start md:self-center shrink-0"
                  >
                    <Layers className="w-3.5 h-3.5 text-[#C8A86B]" />
                    <span>Configurar acesso</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal: Configure Nível 6 user scope */}
      <MobileFullscreenModal
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title="Acesso restrito — Nível 6"
        subtitle={
          editingMember ? `${editingMember.displayName} · ${editingMember.email}` : undefined
        }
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
              type="button"
              disabled={savingScope}
              onClick={handleSaveScope}
              className="flex-1 sm:flex-none min-h-[46px] sm:min-h-0 px-4 py-2.5 sm:py-2 rounded-md bg-[#C8A86B] text-[#0A0C10] text-sm sm:text-xs font-semibold hover:bg-[#DEC28A] disabled:opacity-60 cursor-pointer"
            >
              {savingScope ? 'Salvando…' : 'Salvar acesso'}
            </button>
          </>
        }
      >
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#DEC28A]">
            Categorias de material visíveis
          </p>
          <CategorySelector
            availableCategories={availableCategories}
            selected={editCats}
            onChange={setEditCats}
          />
        </div>

        <div className="space-y-2 pt-3 border-t border-[#202632]">
          <p className="text-xs font-semibold text-[#DEC28A]">
            Telas visíveis no menu
          </p>
          <ScreenSelector selected={editScreens} onChange={setEditScreens} />
        </div>
      </MobileFullscreenModal>
    </div>
  );
};
