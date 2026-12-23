import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Search,
  CheckCircle2,
  Clock,
  Lock,
  AlertCircle,
  Download,
  RotateCcw,
  ClipboardCheck,
  X,
} from 'lucide-react';
import {
  Company,
  EffectiveWriteOffStatus,
  MaterialRequisition,
  RolePermissions,
  formatQuantity,
  formatTimestamp,
  getEffectiveWriteOffStatus,
  getWriteOffRemainingLabel,
  toDateObject,
} from '../types/almox';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import { updateRequisitionWriteOffStatus } from '../lib/almoxService';

interface WriteOffViewProps {
  company: Company;
  requisitions: MaterialRequisition[];
  permissions: RolePermissions;
  isAdmin: boolean;
  actorUid: string;
  actorName: string;
}

const WRITE_OFF_LABELS: Record<EffectiveWriteOffStatus, string> = {
  pendente: 'Pendente de baixa',
  inerte: 'Inerte',
  realizada: 'Baixa realizada',
};

const WRITE_OFF_STYLE: Record<EffectiveWriteOffStatus, string> = {
  pendente: 'text-[#DEC28A]',
  inerte: 'text-[#FCA5A5]',
  realizada: 'text-[#86EFAC]',
};

export const WriteOffView: React.FC<WriteOffViewProps> = ({
  company,
  requisitions,
  permissions,
  isAdmin,
  actorUid,
  actorName,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [filterText, setFilterText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todas' | EffectiveWriteOffStatus>('todas');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  // Modal for confirming Baixa realizada or reopening
  const [modalReq, setModalReq] = useState<MaterialRequisition | null>(null);
  const [modalMode, setModalMode] = useState<'realizada' | 'pendente'>('realizada');
  const [modalNote, setModalNote] = useState('');
  const [saving, setSaving] = useState(false);

  // Tick every 60s so 5-day expiration transitions live to "Inerte"
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const canWriteOffNormal = isAdmin || Boolean(permissions.canManageWriteOff);
  const canAlterInerte = isAdmin || Boolean(permissions.canManageInerte);

  const enriched = useMemo(
    () =>
      requisitions
        .filter((req) => req.status !== 'Cancelada' && req.status !== 'Recusada')
        .map((req) => ({
          req,
          effectiveStatus: getEffectiveWriteOffStatus(req, nowMs),
          remainingLabel: getWriteOffRemainingLabel(req, nowMs),
        })),
    [requisitions, nowMs]
  );

  const counts = useMemo(() => {
    let pendente = 0;
    let inerte = 0;
    let realizada = 0;
    for (const item of enriched) {
      if (item.effectiveStatus === 'pendente') pendente += 1;
      else if (item.effectiveStatus === 'inerte') inerte += 1;
      else realizada += 1;
    }
    return { total: enriched.length, pendente, inerte, realizada };
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const fromD = dateFrom ? new Date(`${dateFrom}T00:00:00`) : null;
    const toD = dateTo ? new Date(`${dateTo}T23:59:59`) : null;

    return enriched.filter(({ req, effectiveStatus }) => {
      if (statusFilter !== 'todas' && effectiveStatus !== statusFilter) return false;
      if (q) {
        const hit =
          req.materialName.toLowerCase().includes(q) ||
          (req.materialCode || '').toLowerCase().includes(q) ||
          req.number.toLowerCase().includes(q) ||
          req.requesterName.toLowerCase().includes(q) ||
          req.usageLocation.toLowerCase().includes(q) ||
          (req.writeOffNote || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (fromD || toD) {
        const created = toDateObject(req.createdAt);
        if (!created) return false;
        if (fromD && created < fromD) return false;
        if (toD && created > toD) return false;
      }
      return true;
    });
  }, [enriched, filterText, statusFilter, dateFrom, dateTo]);

  const handleOpenModal = (req: MaterialRequisition, mode: 'realizada' | 'pendente') => {
    setModalReq(req);
    setModalMode(mode);
    setModalNote(mode === 'realizada' ? req.writeOffNote || '' : '');
    setActionError('');
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalReq) return;
    setSaving(true);
    setActionError('');
    setActionSuccess('');
    try {
      await updateRequisitionWriteOffStatus({
        companyId: company.id,
        requisitionId: modalReq.id,
        requisitionNumber: modalReq.number,
        actorUid,
        actorName,
        writeOffStatus: modalMode,
        writeOffNote: modalNote.trim(),
      });
      setActionSuccess(
        modalMode === 'realizada'
          ? `Requisição ${modalReq.number} marcada como "Baixa realizada".`
          : `Requisição ${modalReq.number} reaberta para pendência de baixa.`
      );
      setModalReq(null);
      setModalNote('');
      setTimeout(() => setActionSuccess(''), 4000);
    } catch (err) {
      setActionError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para alterar o status de baixa deste item.',
          fallbackMessage: 'Não foi possível alterar o status de baixa deste item.',
        })
      );
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    const rows = filtered.map(({ req, effectiveStatus, remainingLabel }) => ({
      Protocolo: req.number,
      'Data da Requisição': formatTimestamp(req.createdAt),
      'Status na Baixa': WRITE_OFF_LABELS[effectiveStatus],
      Prazo: remainingLabel,
      Código: req.isNewMaterial || !req.materialCode ? 'Sem código (novo)' : req.materialCode,
      Material: req.materialName,
      Quantidade: req.quantity,
      Unidade: req.unit,
      'Local de Uso': req.usageLocation,
      Solicitante: req.requesterName,
      'Status da Requisição': req.status,
      Observações: req.notes || '',
      'Baixa realizada por': req.writeOffByName || '',
      'Data da Baixa': req.writeOffAt ? formatTimestamp(req.writeOffAt) : '',
      'Obs. da Baixa / Sistema Externo': req.writeOffNote || '',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 20 },
      { wch: 18 },
      { wch: 18 },
      { wch: 26 },
      { wch: 18 },
      { wch: 34 },
      { wch: 12 },
      { wch: 10 },
      { wch: 28 },
      { wch: 22 },
      { wch: 18 },
      { wch: 30 },
      { wch: 22 },
      { wch: 18 },
      { wch: 30 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Baixa');
    const today = new Date();
    const stamp = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    XLSX.writeFile(wb, `baixa_requisicoes_${stamp}.xlsx`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F2F4F7]">Baixa de Requisições</h2>
          <p className="text-xs text-[#8C95A6] mt-0.5">
            Requisições ativas chegam aqui automaticamente para baixa no sistema externo (canceladas e recusadas são omitidas).
            Após 5 dias sem baixa realizada, o item passa automaticamente para <strong className="text-[#FCA5A5]">Inerte</strong>.
          </p>
        </div>

        {permissions.canExportReports && (
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#12151B] border border-[#C9A45C]/45 text-xs font-semibold text-[#DDBB73] hover:bg-[#C9A45C]/10 disabled:opacity-40 cursor-pointer self-start shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Exportar Excel</span>
          </button>
        )}
      </div>

      {/* Summary counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter('todas')}
          className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
            statusFilter === 'todas'
              ? 'bg-[#181C24] border-[#C9A45C]/50'
              : 'bg-[#12151B] border-[#242934] hover:border-[#3A4150]'
          }`}
        >
          <p className="text-[11px] uppercase tracking-wider text-[#8C95A6]">Total requisitado</p>
          <p className="text-2xl font-mono font-semibold text-[#F2F4F7] tabular-nums mt-1">
            {counts.total}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('pendente')}
          className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
            statusFilter === 'pendente'
              ? 'bg-[#E5A93C]/10 border-[#E5A93C]/50'
              : 'bg-[#12151B] border-[#242934] hover:border-[#3A4150]'
          }`}
        >
          <p className="text-[11px] uppercase tracking-wider text-[#FCD34D]">Pendente de baixa</p>
          <p className="text-2xl font-mono font-semibold text-[#FCD34D] tabular-nums mt-1">
            {counts.pendente}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('inerte')}
          className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
            statusFilter === 'inerte'
              ? 'bg-[#EF4444]/10 border-[#EF4444]/50'
              : 'bg-[#12151B] border-[#242934] hover:border-[#3A4150]'
          }`}
        >
          <p className="text-[11px] uppercase tracking-wider text-[#FCA5A5]">Inerte (&ge; 5 dias)</p>
          <p className="text-2xl font-mono font-semibold text-[#FCA5A5] tabular-nums mt-1">
            {counts.inerte}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('realizada')}
          className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
            statusFilter === 'realizada'
              ? 'bg-[#22C55E]/10 border-[#22C55E]/50'
              : 'bg-[#12151B] border-[#242934] hover:border-[#3A4150]'
          }`}
        >
          <p className="text-[11px] uppercase tracking-wider text-[#86EFAC]">Baixa realizada</p>
          <p className="text-2xl font-mono font-semibold text-[#86EFAC] tabular-nums mt-1">
            {counts.realizada}
          </p>
        </button>
      </div>

      {actionSuccess && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs text-[#86EFAC]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      )}
      {actionError && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#12151B] border border-[#242934] rounded-xl p-3.5">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-[#8C95A6] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Buscar por protocolo, material, código, solicitante ou setor…"
            className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-xs text-[#F2F4F7]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'todas' | EffectiveWriteOffStatus)}
          className="min-h-[40px] px-3 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-xs text-[#F2F4F7]"
        >
          <option value="todas">Todos os status de baixa</option>
          <option value="pendente">Pendente de baixa</option>
          <option value="inerte">Inerte (5+ dias)</option>
          <option value="realizada">Baixa realizada</option>
        </select>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="min-h-[40px] px-2 py-1.5 rounded-lg bg-[#090B0E] border border-[#242934] text-[11px] text-[#F2F4F7]"
            title="Data inicial"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="min-h-[40px] px-2 py-1.5 rounded-lg bg-[#090B0E] border border-[#242934] text-[11px] text-[#F2F4F7]"
            title="Data final"
          />
        </div>
      </div>

      {/* Requisitions list for external system write-off */}
      {filtered.length === 0 ? (
        <div className="bg-[#12151B] border border-[#242934] rounded-xl p-10 text-center">
          <ClipboardCheck className="w-8 h-8 text-[#C9A45C]/60 mx-auto mb-3" />
          <p className="text-sm font-medium text-[#F2F4F7]">Nenhum registro encontrado na Baixa</p>
          <p className="text-xs text-[#8C95A6] mt-1">
            Assim que uma requisição for enviada, ela aparecerá automaticamente aqui para controle de baixa no sistema externo.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(({ req, effectiveStatus, remainingLabel }) => {
            const isInerte = effectiveStatus === 'inerte';
            const isRealizada = effectiveStatus === 'realizada';
            const canMarkRealizada = isInerte ? canAlterInerte : canWriteOffNormal;

            return (
              <div
                key={req.id}
                className={`bg-[#12151B] border rounded-xl p-4 sm:p-5 space-y-3 ${
                  isInerte
                    ? 'border-[#EF4444]/40'
                    : isRealizada
                    ? 'border-[#22C55E]/30'
                    : 'border-[#242934]'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span className="font-mono text-[#DEC28A] font-semibold">{req.number}</span>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-medium ${WRITE_OFF_STYLE[effectiveStatus]}`}
                      >
                        {isInerte && <Lock className="w-3 h-3" />}
                        {effectiveStatus === 'pendente' && <Clock className="w-3 h-3" />}
                        {isRealizada && <CheckCircle2 className="w-3 h-3" />}
                        <span>{WRITE_OFF_LABELS[effectiveStatus]}</span>
                      </span>
                      <span className="text-[11px] text-[#8E97A8]">
                        Req.: <strong className="text-[#C6CDD8]">{req.status}</strong>
                      </span>
                    </div>

                    <h3 className="text-base font-semibold text-[#F2F4F7]">{req.materialName}</h3>

                    <p className="text-xs text-[#8C95A6]">
                      {req.isNewMaterial || !req.materialCode ? (
                        <span className="text-[#DDBB73] font-medium">
                          Novo material (sem código)
                        </span>
                      ) : (
                        <span className="font-mono text-[#C3C9D4]">{req.materialCode}</span>
                      )}{' '}
                      · Local de uso:{' '}
                      <strong className="text-[#F2F4F7]">{req.usageLocation}</strong>
                    </p>

                    <p className="text-xs text-[#8C95A6]">
                      Solicitante: <strong className="text-[#C3C9D4]">{req.requesterName}</strong> · Enviado em{' '}
                      <span className="font-mono">{formatTimestamp(req.createdAt)}</span>
                    </p>

                    {req.notes && (
                      <p className="text-xs text-[#A8B0BF]">Obs. da requisição: {req.notes}</p>
                    )}

                    {isRealizada && (
                      <p className="text-xs text-[#86EFAC]/90 pt-1">
                        Baixa realizada por <strong>{req.writeOffByName || '—'}</strong>
                        {req.writeOffAt ? ` em ${formatTimestamp(req.writeOffAt)}` : ''}
                        {req.writeOffNote ? ` · Ref.: ${req.writeOffNote}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="text-left sm:text-right shrink-0 space-y-1">
                    <p className="text-lg font-mono font-semibold text-[#F2F4F7] tabular-nums">
                      {formatQuantity(req.quantity, req.unit)}
                    </p>
                    <p
                      className={`text-[11px] font-medium ${
                        isInerte
                          ? 'text-[#FCA5A5]'
                          : isRealizada
                          ? 'text-[#86EFAC]'
                          : 'text-[#FCD34D]'
                      }`}
                    >
                      {remainingLabel}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#1E232E]">
                  <div className="text-[11px] text-[#8C95A6]">
                    {isInerte && !canAlterInerte ? (
                      <span className="inline-flex items-center gap-1.5 text-[#FCA5A5]">
                        <Lock className="w-3.5 h-3.5" />
                        Item inerte há mais de 5 dias — apenas pessoas permitidas podem alterar.
                      </span>
                    ) : isInerte && canAlterInerte ? (
                      <span className="inline-flex items-center gap-1.5 text-[#DDBB73]">
                        <Lock className="w-3.5 h-3.5" />
                        Item inerte — você tem permissão para registrar a baixa.
                      </span>
                    ) : isRealizada ? (
                      <span>Concluído para conferência no sistema externo.</span>
                    ) : (
                      <span>Aguardando lançamento de baixa no sistema externo.</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {!isRealizada && canMarkRealizada && (
                      <button
                        type="button"
                        onClick={() => handleOpenModal(req, 'realizada')}
                        className="min-h-[38px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#22C55E]/15 border border-[#22C55E]/50 text-xs font-semibold text-[#86EFAC] hover:bg-[#22C55E]/25 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Baixa realizada</span>
                      </button>
                    )}

                    {!isRealizada && !canMarkRealizada && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#181C24] border border-[#242934] text-[11px] text-[#8C95A6]">
                        <Lock className="w-3.5 h-3.5" />
                        Bloqueado
                      </span>
                    )}

                    {isRealizada && canAlterInerte && (
                      <button
                        type="button"
                        onClick={() => handleOpenModal(req, 'pendente')}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#090B0E] border border-[#242934] text-xs text-[#C3C9D4] hover:border-[#C9A45C]/50 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reabrir</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirm modal */}
      {modalReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleConfirm}
            className="w-full max-w-md bg-[#12151B] border border-[#242934] rounded-xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#F2F4F7]">
                  {modalMode === 'realizada' ? 'Confirmar baixa realizada' : 'Reabrir pendência de baixa'}
                </h3>
                <p className="text-xs text-[#8C95A6] mt-0.5 font-mono">{modalReq.number}</p>
              </div>
              <button
                type="button"
                onClick={() => setModalReq(null)}
                className="p-1 text-[#8C95A6] hover:text-[#F2F4F7] cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-[#090B0E] border border-[#242934] text-xs space-y-1">
              <p className="font-semibold text-[#F2F4F7]">{modalReq.materialName}</p>
              <p className="font-mono text-[#DDBB73]">
                {formatQuantity(modalReq.quantity, modalReq.unit)}
                {modalReq.materialCode ? ` · ${modalReq.materialCode}` : ' · Novo sem código'}
              </p>
              <p className="text-[#8C95A6]">Solicitante: {modalReq.requesterName}</p>
              <p className="text-[#8C95A6]">Local de uso: {modalReq.usageLocation}</p>
            </div>

            <div>
              <label className="block text-xs text-[#C3C9D4] mb-1">
                {modalMode === 'realizada'
                  ? 'Observação / Nº do lançamento no sistema externo (opcional)'
                  : 'Motivo da reabertura (opcional)'}
              </label>
              <input
                type="text"
                maxLength={300}
                value={modalNote}
                onChange={(e) => setModalNote(e.target.value)}
                placeholder={
                  modalMode === 'realizada'
                    ? 'Ex.: Baixado no ERP sob doc. 45812'
                    : 'Ex.: Lançamento estornado no sistema externo'
                }
                className="w-full px-3 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7]"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setModalReq(null)}
                className="px-4 py-2 rounded-lg bg-[#181C24] border border-[#242934] text-xs text-[#F2F4F7] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className={`px-5 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                  modalMode === 'realizada'
                    ? 'bg-[#22C55E] text-[#090B0E] hover:bg-[#4ADE80]'
                    : 'bg-[#C9A45C] text-[#090B0E] hover:bg-[#DDBB73]'
                }`}
              >
                {saving
                  ? 'Salvando…'
                  : modalMode === 'realizada'
                  ? 'Confirmar baixa realizada'
                  : 'Reabrir item'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
