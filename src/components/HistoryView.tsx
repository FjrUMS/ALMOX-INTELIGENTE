import React, { useMemo, useState } from 'react';
import { History, Search, CalendarClock, ShieldCheck, ArrowRightLeft, Lock } from 'lucide-react';
import {
  AuditLog,
  LevelChangeLog,
  Material,
  StockMovement,
  formatQuantity,
  formatTimestamp,
  toDateObject,
} from '../types/almox';

interface HistoryViewProps {
  movements: StockMovement[];
  materials: Material[];
  auditLogs?: AuditLog[];
  levelChangeLogs?: LevelChangeLog[];
  canViewAllAudit?: boolean;
}

const PERMISSION_AUDIT_ACTIONS = new Set([
  'PERMISSAO_ALTERADA',
  'PERMISSOES_RESTAURADAS',
  'USUARIO_NIVEL_ALTERADO',
  'USUARIO_CRIADO',
  'USUARIO_ATUALIZADO',
  'USUARIO_REMOVIDO',
  'MIGRACAO_NIVEIS',
  'CODIGO_CONVITE_ALTERADO',
  'CODIGO_NIVEL1_CONFIGURADO',
  'CODIGO_NIVEL1_ALTERADO',
  'FUNDO_ALTERADO',
  'FUNDO_REMOVIDO',
]);

const ACTION_LABELS: Record<string, string> = {
  EMPRESA_CRIADA: 'Empresa criada',
  MATERIAL_CADASTRADO: 'Material cadastrado',
  MATERIAL_ATUALIZADO: 'Material atualizado',
  MATERIAL_MOVIDO_MAPA: 'Material movido no mapa',
  MOV_ENTRADA: 'Entrada de estoque',
  MOV_SAIDA: 'Saída de estoque',
  MOV_TRANSFERENCIA: 'Transferência de local',
  MOV_AJUSTE: 'Ajuste de estoque',
  REQUISICAO_CRIADA: 'Requisição criada',
  REQUISICAO_EDITADA: 'Requisição editada',
  REQUISICAO_STATUS: 'Status de requisição',
  REQUISICAO_CANCELADA: 'Requisição cancelada',
  BAIXA_REALIZADA: 'Baixa realizada',
  BAIXA_REABERTA: 'Baixa reaberta',
  ONBOX_CRIADO: 'Solicitação ONBOX criada',
  ONBOX_EDITADO: 'Solicitação ONBOX editada',
  ONBOX_STATUS: 'Status ONBOX alterado',
  ONBOX_CANCELADA: 'Solicitação ONBOX cancelada',
  ALERTA_RECONHECIDO: 'Alerta reconhecido',
  LOGO_ALTERADA: 'Logotipo alterado',
  LOGO_REMOVIDA: 'Logotipo removido',
  PERMISSAO_ALTERADA: 'Permissão alterada',
  PERMISSOES_RESTAURADAS: 'Permissões restauradas',
  USUARIO_NIVEL_ALTERADO: 'Nível alterado',
  USUARIO_CRIADO: 'Usuário criado',
  USUARIO_ATUALIZADO: 'Usuário atualizado',
  USUARIO_REMOVIDO: 'Usuário removido',
  MIGRACAO_NIVEIS: 'Migração de níveis',
  CODIGO_CONVITE_ALTERADO: 'Código de convite',
  CODIGO_NIVEL1_CONFIGURADO: 'Código Nível 1 configurado',
  CODIGO_NIVEL1_ALTERADO: 'Código Nível 1 alterado',
  FUNDO_ALTERADO: 'Imagem de fundo alterada',
  FUNDO_REMOVIDO: 'Imagem de fundo removida',
};

export const HistoryView: React.FC<HistoryViewProps> = ({
  movements,
  materials,
  auditLogs = [],
  levelChangeLogs = [],
  canViewAllAudit = false,
}) => {
  const [subTab, setSubTab] = useState<'movimentacoes' | 'niveis' | 'permissoes'>('movimentacoes');
  const [showAllAudit, setShowAllAudit] = useState(false);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('todos');
  const [reconstructDate, setReconstructDate] = useState('');
  const [reconstructMatId, setReconstructMatId] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter((mv) => {
      if (typeFilter !== 'todos' && mv.type !== typeFilter) return false;
      if (!q) return true;
      return (
        mv.materialName.toLowerCase().includes(q) ||
        mv.materialCode.toLowerCase().includes(q) ||
        mv.responsibleName.toLowerCase().includes(q) ||
        mv.reason.toLowerCase().includes(q) ||
        (mv.requisitionNumber || '').toLowerCase().includes(q)
      );
    });
  }, [movements, search, typeFilter]);

  const filteredAuditLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((log) => {
      const isPermLog =
        PERMISSION_AUDIT_ACTIONS.has(log.action) ||
        log.entityType === 'role' ||
        log.entityType === 'member';
      if (!canViewAllAudit) {
        if (isPermLog) return false;
      } else if (!showAllAudit && !isPermLog) {
        return false;
      }
      if (!q) return true;
      return (
        log.actorName.toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, canViewAllAudit, showAllAudit, search]);

  const filteredLevelLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return levelChangeLogs.filter((log) => {
      if (!q) return true;
      return (
        log.changedByName.toLowerCase().includes(q) ||
        log.targetName.toLowerCase().includes(q) ||
        `nível ${log.previousLevel}`.includes(q) ||
        `nivel ${log.previousLevel}`.includes(q) ||
        `nível ${log.newLevel}`.includes(q) ||
        `nivel ${log.newLevel}`.includes(q)
      );
    });
  }, [levelChangeLogs, search]);

  // Reconstruct historical balance at a chosen past date
  const reconstructedBalance = useMemo(() => {
    if (!reconstructDate || !reconstructMatId) return null;
    const cutoff = new Date(`${reconstructDate}T23:59:59`);
    const mat = materials.find((m) => m.id === reconstructMatId);
    if (!mat) return null;

    const relevant = movements
      .filter((mv) => mv.materialId === reconstructMatId)
      .map((mv) => ({ mv, dt: toDateObject(mv.createdAt) }))
      .filter((x): x is { mv: StockMovement; dt: Date } => x.dt !== null && x.dt <= cutoff)
      .sort((a, b) => b.dt.getTime() - a.dt.getTime());

    if (relevant.length === 0) {
      return {
        material: mat,
        balance: 0,
        note:
          movements.length >= 300
            ? 'Nenhuma movimentação encontrada entre os 300 registros mais recentes carregados.'
            : 'Nenhuma movimentação registrada até esta data.',
      };
    }
    return {
      material: mat,
      balance: relevant[0].mv.newBalance,
      note: `Última movimentação considerada: ${relevant[0].dt.toLocaleString('pt-BR')} (${relevant[0].mv.type}).`,
    };
  }, [reconstructDate, reconstructMatId, movements, materials]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-[#F1F3F6] tracking-[-0.01em]">Histórico</h2>
          <p className="text-xs text-[#8E97A8] mt-0.5 tabular-nums">
            {subTab === 'movimentacoes'
              ? `Registro imutável (${movements.length} movimentações) · Rastreabilidade de saldo e requisições`
              : subTab === 'niveis'
                ? `Registro imutável (${filteredLevelLogs.length} alterações) · Não pode ser editado nem apagado por ninguém`
                : canViewAllAudit
                  ? `Alterações de permissões, convite e visual (${filteredAuditLogs.length} registros) · Quem mudou, o que mudou e quando`
                  : `Registro de ações operacionais (${filteredAuditLogs.length} registros) · Auditoria do almoxarifado`}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#11141B] border border-[#202632] rounded-md self-start overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setSubTab('movimentacoes')}
            className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
              subTab === 'movimentacoes'
                ? 'bg-[#C8A86B] text-[#0A0C10] font-semibold'
                : 'text-[#8E97A8] hover:text-[#F1F3F6]'
            }`}
          >
            Movimentações
          </button>
          <button
            type="button"
            onClick={() => setSubTab('niveis')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
              subTab === 'niveis'
                ? 'bg-[#C8A86B] text-[#0A0C10] font-semibold'
                : 'text-[#8E97A8] hover:text-[#F1F3F6]'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>Mudanças de nível</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('permissoes')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
              subTab === 'permissoes'
                ? 'bg-[#C8A86B] text-[#0A0C10] font-semibold'
                : 'text-[#8E97A8] hover:text-[#F1F3F6]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{canViewAllAudit ? 'Alterações e permissões' : 'Registro de ações'}</span>
          </button>
        </div>
      </div>

      {subTab === 'niveis' ? (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#7D8798] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por quem alterou, usuário ou nível…"
                className="w-full min-h-[40px] pl-10 pr-4 py-2 rounded-md bg-[#11141B] border border-[#232A36] text-xs text-[#F1F3F6]"
              />
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[#DEC28A]">
              <Lock className="w-3.5 h-3.5" />
              <span>Registro imutável — não pode ser editado nem apagado</span>
            </span>
          </div>

          {filteredLevelLogs.length === 0 ? (
            <div className="bg-[#11141B] border border-[#202632] rounded-lg p-12 text-center">
              <ArrowRightLeft className="w-8 h-8 text-[#C8A86B]/55 mx-auto mb-3" />
              <p className="text-sm text-[#8E97A8]">
                Nenhuma mudança de nível registrada até o momento.
              </p>
            </div>
          ) : (
            <div className="bg-[#11141B] border border-[#202632] rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#202632] bg-[#0C0F14] text-[11px] font-medium uppercase tracking-[0.06em] text-[#7D8798]">
                      <th className="py-3 px-4">Data / Hora</th>
                      <th className="py-3 px-4">Quem alterou</th>
                      <th className="py-3 px-4">Usuário alterado</th>
                      <th className="py-3 px-4">Nível anterior</th>
                      <th className="py-3 px-4">Nível novo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A202B] text-xs">
                    {filteredLevelLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#151922]/55">
                        <td className="py-3 px-4 font-mono text-[#8E97A8] whitespace-nowrap tabular-nums">
                          {formatTimestamp(log.createdAt)}
                        </td>
                        <td className="py-3 px-4 font-medium text-[#F1F3F6] whitespace-nowrap">
                          {log.changedByName}
                        </td>
                        <td className="py-3 px-4 text-[#C6CDD8] whitespace-nowrap">
                          {log.targetName}
                        </td>
                        <td className="py-3 px-4 font-mono text-[#8E97A8] whitespace-nowrap tabular-nums">
                          Nível {log.previousLevel}
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold whitespace-nowrap tabular-nums">
                          <span
                            className={
                              log.newLevel < log.previousLevel ? 'text-[#DEC28A]' : 'text-[#93C5FD]'
                            }
                          >
                            Nível {log.newLevel}
                          </span>
                          <span className="ml-2 text-[10px] font-sans font-normal text-[#7D8798]">
                            {log.newLevel < log.previousLevel ? '(promoção)' : '(rebaixamento)'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : subTab === 'permissoes' ? (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#7D8798] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por responsável ou alteração…"
                className="w-full min-h-[40px] pl-10 pr-4 py-2 rounded-md bg-[#11141B] border border-[#232A36] text-xs text-[#F1F3F6]"
              />
            </div>
            {canViewAllAudit && (
              <label className="inline-flex items-center gap-2 text-xs text-[#8E97A8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showAllAudit}
                  onChange={(e) => setShowAllAudit(e.target.checked)}
                  className="accent-[#C8A86B] w-3.5 h-3.5"
                />
                <span>Mostrar também demais ações do sistema</span>
              </label>
            )}
          </div>

          {filteredAuditLogs.length === 0 ? (
            <div className="bg-[#11141B] border border-[#202632] rounded-lg p-12 text-center">
              <ShieldCheck className="w-8 h-8 text-[#C8A86B]/55 mx-auto mb-3" />
              <p className="text-sm text-[#8E97A8]">
                {canViewAllAudit
                  ? 'Nenhuma alteração de nível ou permissão registrada até o momento.'
                  : 'Nenhuma ação operacional registrada até o momento.'}
              </p>
            </div>
          ) : (
            <div className="bg-[#11141B] border border-[#202632] rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#202632] bg-[#0C0F14] text-[11px] font-medium uppercase tracking-[0.06em] text-[#7D8798]">
                      <th className="py-3 px-4">Quando</th>
                      <th className="py-3 px-4">Quem mudou</th>
                      <th className="py-3 px-4">Evento</th>
                      <th className="py-3 px-4">O que mudou</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A202B] text-xs">
                    {filteredAuditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#151922]/55">
                        <td className="py-3 px-4 font-mono text-[#8E97A8] whitespace-nowrap tabular-nums">
                          {formatTimestamp(log.createdAt)}
                        </td>
                        <td className="py-3 px-4 font-medium text-[#F1F3F6] whitespace-nowrap">
                          {log.actorName}
                        </td>
                        <td className="py-3 px-4 text-[#DEC28A] whitespace-nowrap">
                          {ACTION_LABELS[log.action] || log.action}
                        </td>
                        <td className="py-3 px-4 text-[#C6CDD8]">{log.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
      <>
      {/* Balance Reconstruction Tool */}
      <div className="bg-[#12151B] border border-[#242934] rounded-xl p-4 grid md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-5">
          <label className="flex items-center gap-1.5 text-xs font-medium text-[#C9A45C] mb-1.5">
            <CalendarClock className="w-3.5 h-3.5" />
            Reconstruir saldo em data passada
          </label>
          <select
            value={reconstructMatId}
            onChange={(e) => setReconstructMatId(e.target.value)}
            className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-xs text-[#F2F4F7]"
          >
            <option value="">Selecione o material…</option>
            {materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.code} — {m.name}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-3">
          <label className="block text-xs text-[#8C95A6] mb-1.5">Data de referência</label>
          <input
            type="date"
            value={reconstructDate}
            onChange={(e) => setReconstructDate(e.target.value)}
            className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-xs text-[#F2F4F7]"
          />
        </div>
        <div className="md:col-span-4 text-xs">
          {reconstructedBalance ? (
            <div className="p-2.5 rounded-lg bg-[#090B0E] border border-[#C9A45C]/30">
              <p className="font-mono text-sm font-semibold text-[#DDBB73] tabular-nums">
                Saldo em {reconstructDate.split('-').reverse().join('/')}:{' '}
                {formatQuantity(reconstructedBalance.balance, reconstructedBalance.material.unit)}
              </p>
              <p className="text-[11px] text-[#8C95A6] mt-0.5">{reconstructedBalance.note}</p>
            </div>
          ) : (
            <p className="text-[#8C95A6] pb-2">Escolha um material e uma data para consultar o saldo histórico.</p>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#8C95A6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar material, código, responsável, motivo ou REQ…"
            className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-lg bg-[#12151B] border border-[#242934] text-sm text-[#F2F4F7]"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#12151B] border border-[#242934] rounded-lg overflow-x-auto">
          {['todos', 'entrada', 'saida', 'transferencia'].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer whitespace-nowrap ${
                typeFilter === t ? 'bg-[#C9A45C] text-[#090B0E]' : 'text-[#8C95A6] hover:text-[#F2F4F7]'
              }`}
            >
              {t === 'todos' ? 'Todos' : t === 'saida' ? 'Saída' : t === 'transferencia' ? 'Transferência' : 'Entrada'}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-[#12151B] border border-[#242934] rounded-xl p-12 text-center">
          <History className="w-8 h-8 text-[#C9A45C]/60 mx-auto mb-3" />
          <p className="text-sm text-[#8C95A6]">Nenhuma movimentação registrada ainda.</p>
        </div>
      ) : (
        <div className="bg-[#12151B] border border-[#242934] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#242934] bg-[#0D1015] text-[12px] font-medium text-[#8C95A6]">
                  <th className="py-3 px-4">Data / Hora</th>
                  <th className="py-3 px-4">Material</th>
                  <th className="py-3 px-4">Tipo</th>
                  <th className="py-3 px-4 text-right">Qtd.</th>
                  <th className="py-3 px-4 text-right">Saldo ant. → pós</th>
                  <th className="py-3 px-4">Motivo / Responsável</th>
                  <th className="py-3 px-4">Localização</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E232E] text-xs">
                {filtered.map((mv) => (
                  <tr key={mv.id} className="hover:bg-[#181C24]/50">
                    <td className="py-3 px-4 font-mono text-[#8C95A6] whitespace-nowrap tabular-nums">
                      {formatTimestamp(mv.createdAt)}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#F2F4F7]">{mv.materialName}</p>
                      <p className="font-mono text-[#DDBB73] text-[11px]">
                        {mv.materialCode}
                        {mv.requisitionNumber ? ` · ${mv.requisitionNumber}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 capitalize font-semibold whitespace-nowrap">
                      <span
                        className={
                          mv.type === 'entrada'
                            ? 'text-[#22C55E]'
                            : mv.type === 'saida'
                            ? 'text-[#E5A93C]'
                            : 'text-[#60A5FA]'
                        }
                      >
                        {mv.type === 'saida'
                          ? 'Saída'
                          : mv.type === 'transferencia'
                          ? 'Transferência'
                          : 'Entrada'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#F2F4F7] whitespace-nowrap">
                      {mv.type === 'transferencia' ? '—' : formatQuantity(mv.quantity, mv.unit)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#C3C9D4] whitespace-nowrap">
                      {mv.previousBalance} → <span className="text-[#F2F4F7]">{mv.newBalance}</span>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-[#F2F4F7]">{mv.reason}</p>
                      <p className="text-[#8C95A6]">{mv.responsibleName}</p>
                    </td>
                    <td className="py-3 px-4 text-[#8C95A6]">
                      {mv.type === 'transferencia'
                        ? `${mv.previousLocation || '—'} → ${mv.newLocation || '—'}`
                        : mv.newLocation || mv.previousLocation || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
};
