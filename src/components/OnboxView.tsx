import React, { useEffect, useMemo, useState } from 'react';
import { MobileFullscreenModal } from './MobileFullscreenModal';
import {
  Search,
  Send,
  CheckCircle2,
  AlertCircle,
  ShoppingCart,
  X,
  Plus,
  Pencil,
  CalendarClock,
  ArrowRight,
  Clock,
} from 'lucide-react';
import {
  Company,
  Material,
  OnboxRequest,
  REQUISITION_STATUSES,
  RequisitionStatus,
  RolePermissions,
  SUGGESTED_UNITS,
  formatLocation,
  formatQuantity,
  formatTimestamp,
  parseStockQuantityInput,
  toDateObject,
} from '../types/almox';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  cancelOwnOnboxRequest,
  createOnboxRequest,
  updateOnboxRequestDetails,
  updateOnboxRequestStatus,
} from '../lib/almoxService';
import { computeOnboxPeriod } from '../lib/onboxPeriod';

interface OnboxViewProps {
  company: Company;
  materials: Material[];
  onboxRequests: OnboxRequest[];
  permissions: RolePermissions;
  isAdmin: boolean;
  actorUid: string;
  actorName: string;
  onOpenPeriodsTab?: () => void;
}

const STATUS_STYLE: Record<RequisitionStatus, string> = {
  Pendente: 'text-[#E5A93C]',
  'Em análise': 'text-[#60A5FA]',
  Aprovada: 'text-[#22C55E]',
  'Separando material': 'text-[#DDBB73]',
  Atendida: 'text-[#4ADE80]',
  Recusada: 'text-[#EF4444]',
  Cancelada: 'text-[#8C95A6]',
};

export const OnboxView: React.FC<OnboxViewProps> = ({
  company,
  materials,
  onboxRequests,
  permissions,
  isAdmin,
  actorUid,
  actorName,
  onOpenPeriodsTab,
}) => {
  const [subTab, setSubTab] = useState<'nova' | 'painel'>('nova');
  const [nowDate, setNowDate] = useState(() => new Date());

  // Update clock every minute so Monday 12:00 cutoff updates live
  useEffect(() => {
    const t = window.setInterval(() => setNowDate(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const currentPeriod = useMemo(() => computeOnboxPeriod(nowDate), [nowDate]);

  // New ONBOX item form state
  const [materialQuery, setMaterialQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedMaterial, setSelectedMaterial] = useState<Material | null>(null);
  const [isNewMaterialMode, setIsNewMaterialMode] = useState(false);
  const [newMaterialName, setNewMaterialName] = useState('');
  const [newMaterialUnit, setNewMaterialUnit] = useState('un');
  const [quantity, setQuantity] = useState('');
  const [usageLocation, setUsageLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [createdNotice, setCreatedNotice] = useState<{
    number: string;
    name: string;
    isNew: boolean;
    periodLabel: string;
    deferredAfterCutoff: boolean;
  } | null>(null);

  // Panel filters
  const [filterText, setFilterText] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('Todas');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  // Admin edit modal
  const [editReq, setEditReq] = useState<OnboxRequest | null>(null);
  const [editMatId, setEditMatId] = useState('');
  const [editMatName, setEditMatName] = useState('');
  const [editMatCode, setEditMatCode] = useState('');
  const [editUnit, setEditUnit] = useState('un');
  const [editQty, setEditQty] = useState('');
  const [editUsageLocation, setEditUsageLocation] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editStatus, setEditStatus] = useState<RequisitionStatus>('Pendente');
  const [editStatusNote, setEditStatusNote] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const canManageOnbox = isAdmin || Boolean(permissions.canManageOnbox);
  const canViewAll = isAdmin || permissions.canViewAllRequisitions || Boolean(permissions.canManageOnbox);

  const suggestions = useMemo(() => {
    const q = materialQuery.trim().toLowerCase();
    if (!q) return materials.slice(0, 8);
    return materials
      .filter(
        (m) =>
          m.name.toLowerCase().includes(q) || (m.code || '').toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [materials, materialQuery]);

  const visibleRequests = useMemo(() => {
    const base = canViewAll
      ? onboxRequests
      : onboxRequests.filter((r) => r.requesterUid === actorUid);

    const q = filterText.trim().toLowerCase();
    const fromD = dateFrom ? new Date(`${dateFrom}T00:00:00`) : null;
    const toD = dateTo ? new Date(`${dateTo}T23:59:59`) : null;

    return base.filter((r) => {
      if (statusFilter !== 'Todas' && r.status !== statusFilter) return false;
      if (q) {
        const hit =
          r.materialName.toLowerCase().includes(q) ||
          (r.materialCode || '').toLowerCase().includes(q) ||
          r.requesterName.toLowerCase().includes(q) ||
          r.usageLocation.toLowerCase().includes(q) ||
          r.number.toLowerCase().includes(q) ||
          r.periodShortLabel.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (fromD || toD) {
        const created = toDateObject(r.createdAt);
        if (!created) return false;
        if (fromD && created < fromD) return false;
        if (toD && created > toD) return false;
      }
      return true;
    });
  }, [onboxRequests, canViewAll, actorUid, filterText, statusFilter, dateFrom, dateTo]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setCreatedNotice(null);

    if (!selectedMaterial && !isNewMaterialMode) {
      setFormError(
        'Selecione um material da lista ou, se não for encontrado, escolha "Solicitar novo item".'
      );
      return;
    }

    if (isNewMaterialMode && newMaterialName.trim().length < 2) {
      setFormError('Informe o nome do novo item para compra.');
      return;
    }

    const qtyCheck = parseStockQuantityInput(quantity, {
      allowZero: false,
      allowDecimal: selectedMaterial ? selectedMaterial.allowDecimal : true,
      label: 'A quantidade solicitada',
    });
    if (!qtyCheck.ok) {
      setFormError(
        selectedMaterial && !selectedMaterial.allowDecimal && qtyCheck.error.includes('inteir')
          ? `O material "${selectedMaterial.name}" (${selectedMaterial.unit}) aceita apenas quantidades inteiras.`
          : qtyCheck.error
      );
      return;
    }
    const parsedQty = qtyCheck.value;
    if (usageLocation.trim().length < 2) {
      setFormError('Preencha o campo obrigatório "Onde será utilizado / justificativa da compra?".');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createOnboxRequest({
        companyId: company.id,
        requesterUid: actorUid,
        requesterName: actorName,
        material: selectedMaterial || undefined,
        newMaterial: isNewMaterialMode
          ? { name: newMaterialName.trim(), unit: newMaterialUnit.trim() || 'un' }
          : undefined,
        quantity: parsedQty,
        usageLocation: usageLocation.trim(),
        notes: notes.trim(),
      });
      setCreatedNotice({
        number: res.number,
        name: selectedMaterial ? selectedMaterial.name : newMaterialName.trim(),
        isNew: isNewMaterialMode,
        periodLabel: res.periodLabel,
        deferredAfterCutoff: res.deferredAfterCutoff,
      });
      setSelectedMaterial(null);
      setIsNewMaterialMode(false);
      setNewMaterialName('');
      setNewMaterialUnit('un');
      setMaterialQuery('');
      setQuantity('');
      setUsageLocation('');
      setNotes('');
    } catch (err) {
      setFormError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para enviar solicitações ONBOX.',
          fallbackMessage: 'Erro ao enviar solicitação ONBOX.',
        })
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openEdit = (req: OnboxRequest) => {
    setEditReq(req);
    setEditMatId(req.materialId || '');
    setEditMatName(req.materialName);
    setEditMatCode(req.materialCode || '');
    setEditUnit(req.unit || 'un');
    setEditQty(String(req.quantity));
    setEditUsageLocation(req.usageLocation);
    setEditNotes(req.notes || '');
    setEditStatus(req.status);
    setEditStatusNote(req.statusNote || '');
    setActionError('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editReq) return;
    const linkedMat = editMatId ? materials.find((m) => m.id === editMatId) : undefined;
    const qtyCheck = parseStockQuantityInput(editQty, {
      allowZero: false,
      allowDecimal: linkedMat?.allowDecimal ?? true,
      label: 'A quantidade',
    });
    if (!qtyCheck.ok) {
      setActionError(qtyCheck.error);
      return;
    }
    const parsedQty = qtyCheck.value;
    setSavingEdit(true);
    setActionError('');
    try {
      await updateOnboxRequestDetails({
        companyId: company.id,
        requestId: editReq.id,
        requestNumber: editReq.number,
        actorUid,
        actorName,
        materialId: linkedMat ? linkedMat.id : editMatId.trim(),
        materialName: editMatName.trim(),
        materialCode: linkedMat ? linkedMat.code : editMatCode.trim(),
        isNewMaterial: !linkedMat && (!editMatId.trim() || !editMatCode.trim()),
        unit: editUnit.trim() || 'un',
        quantity: parsedQty,
        usageLocation: editUsageLocation.trim(),
        notes: editNotes.trim(),
        status: editStatus,
        statusNote: editStatusNote.trim(),
      });
      setActionSuccess(`Solicitação ONBOX ${editReq.number} atualizada com sucesso.`);
      setEditReq(null);
      setTimeout(() => setActionSuccess(''), 4000);
    } catch (err) {
      setActionError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para editar solicitações ONBOX.',
          fallbackMessage: 'Erro ao editar solicitação ONBOX.',
        })
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleStatusChange = async (req: OnboxRequest, nextStatus: RequisitionStatus) => {
    setActionError('');
    setActionSuccess('');
    try {
      await updateOnboxRequestStatus({
        companyId: company.id,
        requestId: req.id,
        requestNumber: req.number,
        actorUid,
        actorName,
        status: nextStatus,
      });
      setActionSuccess(`ONBOX ${req.number} atualizado para "${nextStatus}".`);
      setTimeout(() => setActionSuccess(''), 3500);
    } catch (err) {
      setActionError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para alterar o status desta solicitação ONBOX.',
          fallbackMessage: 'Erro ao alterar status.',
        })
      );
    }
  };

  const handleCancelOwn = async (req: OnboxRequest) => {
    setActionError('');
    setActionSuccess('');
    try {
      await cancelOwnOnboxRequest({
        companyId: company.id,
        requestId: req.id,
        requestNumber: req.number,
        actorUid,
        actorName,
      });
      setActionSuccess(`Solicitação ONBOX ${req.number} cancelada.`);
      setTimeout(() => setActionSuccess(''), 3500);
    } catch (err) {
      setActionError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para cancelar esta solicitação ONBOX.',
          fallbackMessage: 'Erro ao cancelar solicitação ONBOX.',
        })
      );
    }
  };

  const pendingCount = (
    canViewAll ? onboxRequests : onboxRequests.filter((r) => r.requesterUid === actorUid)
  ).filter((r) => r.status === 'Pendente').length;

  return (
    <div className="space-y-5">
      {/* Mandatory cutoff notice banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-[#C9A45C]/12 border border-[#C9A45C]/45">
        <div className="flex items-start gap-3">
          <CalendarClock className="w-5 h-5 text-[#DDBB73] shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-[#F2F4F7]">
              Enviado toda segunda para o suprimentos, qualquer item adicional após 12h será enviado na próxima segunda.
            </p>
            <p className="text-xs text-[#DDBB73] mt-0.5">
              Ciclo atual de destino: <strong>{currentPeriod.periodLabel}</strong>
              {currentPeriod.deferredAfterCutoff && (
                <span className="ml-2 text-[#FCD34D]">
                  (Segunda após 12h — alocado automaticamente para a próxima segunda!)
                </span>
              )}
            </p>
          </div>
        </div>
        {onOpenPeriodsTab && (
          <button
            type="button"
            onClick={onOpenPeriodsTab}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#090B0E] border border-[#C9A45C]/45 text-xs font-semibold text-[#DDBB73] hover:bg-[#C9A45C]/15 whitespace-nowrap cursor-pointer self-start sm:self-center shrink-0"
          >
            <span>Ver Solicitação ONBOX</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Header & sub-tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F2F4F7]">ONBOX — Solicitação de Compras</h2>
          <p className="text-xs text-[#8C95A6] mt-0.5 tabular-nums">
            {pendingCount} pendentes · Solicite itens cadastrados ou novos itens para compra (sem código)
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#12151B] border border-[#242934] rounded-lg self-start">
          <button
            type="button"
            onClick={() => setSubTab('nova')}
            className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'nova' ? 'bg-[#C9A45C] text-[#090B0E]' : 'text-[#8C95A6] hover:text-[#F2F4F7]'
            }`}
          >
            Nova solicitação
          </button>
          <button
            type="button"
            onClick={() => setSubTab('painel')}
            className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'painel' ? 'bg-[#C9A45C] text-[#090B0E]' : 'text-[#8C95A6] hover:text-[#F2F4F7]'
            }`}
          >
            {canViewAll ? 'Painel ONBOX' : 'Minhas solicitações'}
          </button>
        </div>
      </div>

      {subTab === 'nova' ? (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-8 bg-[#12151B] border border-[#242934] rounded-xl p-6 space-y-5"
          >
            {createdNotice && (
              <div className="flex items-start gap-3 p-4 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-sm text-[#86EFAC]">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    Item ONBOX <span className="font-mono">{createdNotice.number}</span> registrado com sucesso
                  </p>
                  <p className="text-xs text-[#BBF7D0]/90 mt-0.5">
                    {createdNotice.isNew
                      ? `Novo item "${createdNotice.name}" solicitado sem código para compras.`
                      : `Item "${createdNotice.name}" adicionado à lista de compras.`}{' '}
                    Organizado automaticamente em <strong>Solicitação ONBOX</strong> ({createdNotice.periodLabel})
                    {createdNotice.deferredAfterCutoff
                      ? ' — enviado após 12h de segunda-feira, programado para a próxima segunda.'
                      : ''}
                  </p>
                </div>
              </div>
            )}

            {formError && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {/* 1. Material search or new uncoded item */}
            <div className="relative">
              <label className="block text-xs font-medium text-[#C3C9D4] mb-1.5">
                1. Selecionar item cadastrado ou solicitar novo para compra *
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-[#8C95A6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={materialQuery}
                  onFocus={() => setShowSuggestions(true)}
                  onChange={(e) => {
                    setMaterialQuery(e.target.value);
                    setSelectedMaterial(null);
                    setIsNewMaterialMode(false);
                    setShowSuggestions(true);
                  }}
                  placeholder="Digite o nome ou código do item…"
                  className="w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7] placeholder:text-[#5C6475] focus:border-[#C9A45C] focus:outline-none"
                />
                {(selectedMaterial || isNewMaterialMode) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMaterial(null);
                      setIsNewMaterialMode(false);
                      setNewMaterialName('');
                      setMaterialQuery('');
                    }}
                    className="p-1.5 text-[#8C95A6] hover:text-[#F2F4F7] absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                    aria-label="Limpar seleção"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {showSuggestions && !selectedMaterial && !isNewMaterialMode && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-[#181C24] border border-[#242934] rounded-lg shadow-2xl max-h-72 overflow-y-auto divide-y divide-[#242934]">
                  {suggestions.length === 0 ? (
                    <div className="p-4 space-y-3">
                      <p className="text-xs text-[#8C95A6]">
                        Nenhum material cadastrado corresponde a "{materialQuery.trim()}".
                      </p>
                      {materialQuery.trim().length >= 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsNewMaterialMode(true);
                            setNewMaterialName(materialQuery.trim());
                            setSelectedMaterial(null);
                            setShowSuggestions(false);
                          }}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#C9A45C]/15 border border-[#C9A45C]/50 text-xs font-semibold text-[#DDBB73] hover:bg-[#C9A45C]/25 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>
                            Solicitar novo item para compra: &quot;{materialQuery.trim()}&quot; (sem código)
                          </span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      {suggestions.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setSelectedMaterial(m);
                            setIsNewMaterialMode(false);
                            setMaterialQuery(`${m.code} — ${m.name}`);
                            setShowSuggestions(false);
                          }}
                          className="w-full px-4 py-3 text-left hover:bg-[#242934]/60 flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#F2F4F7] truncate">{m.name}</p>
                            <p className="text-xs font-mono text-[#8C95A6]">
                              {m.code} · {m.unit} · {formatLocation(m)}
                            </p>
                          </div>
                          <span className="text-xs font-mono text-[#DDBB73] tabular-nums shrink-0">
                            {formatQuantity(m.quantity, m.unit)}
                          </span>
                        </button>
                      ))}
                      {materialQuery.trim().length >= 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsNewMaterialMode(true);
                            setNewMaterialName(materialQuery.trim());
                            setSelectedMaterial(null);
                            setShowSuggestions(false);
                          }}
                          className="w-full px-4 py-3 text-left text-xs font-semibold text-[#DDBB73] hover:bg-[#C9A45C]/10 flex items-center gap-2 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Solicitar &quot;{materialQuery.trim()}&quot; como novo item sem código</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}

              {selectedMaterial && (
                <div className="mt-2.5 p-3.5 rounded-lg bg-[#090B0E] border border-[#C9A45C]/35 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#F2F4F7]">{selectedMaterial.name}</p>
                    <p className="text-[#8C95A6] font-mono mt-0.5">
                      Código: {selectedMaterial.code} · Unidade: {selectedMaterial.unit}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[#8C95A6]">Saldo atual em estoque</p>
                    <p className="font-mono text-[#DDBB73] font-semibold tabular-nums">
                      {formatQuantity(selectedMaterial.quantity, selectedMaterial.unit)}
                    </p>
                  </div>
                </div>
              )}

              {isNewMaterialMode && (
                <div className="mt-2.5 p-4 rounded-lg bg-[#090B0E] border border-[#C9A45C]/50 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#DDBB73]">
                      Novo item para compra (sem código)
                    </p>
                    <span className="text-[11px] text-[#8C95A6]">
                      O admin poderá editar posteriormente
                    </span>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-[#8C95A6] mb-1">
                        Nome do item *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={140}
                        value={newMaterialName}
                        onChange={(e) => setNewMaterialName(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#12151B] border border-[#242934] text-sm text-[#F2F4F7]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#8C95A6] mb-1">Unidade</label>
                      <select
                        value={newMaterialUnit}
                        onChange={(e) => setNewMaterialUnit(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#12151B] border border-[#242934] text-sm text-[#F2F4F7]"
                      >
                        {SUGGESTED_UNITS.map((u) => (
                          <option key={u.label} value={u.label}>
                            {u.label} ({u.full})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 2. Quantity */}
            <div>
              <label className="block text-xs font-medium text-[#C3C9D4] mb-1.5">
                2. Quantidade para compra *
              </label>
              <div className="flex items-stretch gap-2 max-w-xs">
                <input
                  type="number"
                  required
                  min={selectedMaterial && !selectedMaterial.allowDecimal ? '1' : '0.001'}
                  step={selectedMaterial && !selectedMaterial.allowDecimal ? '1' : '0.001'}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder={
                    selectedMaterial && !selectedMaterial.allowDecimal ? 'Ex.: 10' : 'Ex.: 2.5 ou 10'
                  }
                  className="flex-1 min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-sm font-mono text-[#F2F4F7] tabular-nums focus:border-[#C9A45C] focus:outline-none"
                />
                <div className="min-w-[82px] px-3.5 flex items-center justify-center rounded-lg bg-[#181C24] border border-[#242934] text-xs font-mono font-semibold text-[#DDBB73]">
                  {selectedMaterial ? selectedMaterial.unit : isNewMaterialMode ? newMaterialUnit : 'un'}
                </div>
              </div>
            </div>

            {/* 3. Mandatory Usage Location / Justification */}
            <div>
              <label className="block text-xs font-medium text-[#C3C9D4] mb-1.5">
                3. Onde será utilizado / justificativa da compra? *
              </label>
              <input
                type="text"
                required
                maxLength={240}
                value={usageLocation}
                onChange={(e) => setUsageLocation(e.target.value)}
                placeholder="Ex.: Reposição de estoque de manutenção, obra setor B, EPIs equipe…"
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7] placeholder:text-[#5C6475] focus:border-[#C9A45C] focus:outline-none"
              />
            </div>

            {/* 4. Optional Notes */}
            <div>
              <label className="block text-xs font-medium text-[#C3C9D4] mb-1.5">
                4. Especificação / observações (opcional)
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Marca sugerida, link de referência, modelo, urgência ou detalhes para Suprimentos."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7] placeholder:text-[#5C6475] focus:border-[#C9A45C] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || (!selectedMaterial && !isNewMaterialMode)}
              className="min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3 rounded-lg bg-[#C9A45C] text-[#090B0E] text-sm font-semibold hover:bg-[#DDBB73] transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? 'Enviando…' : 'Enviar para ONBOX'}</span>
            </button>
          </form>

          {/* Info aside */}
          <aside className="lg:col-span-4 bg-[#12151B] border border-[#242934] rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-[#F2F4F7]">Regra de envio ONBOX</h3>
            <div className="p-3.5 rounded-lg bg-[#090B0E] border border-[#C9A45C]/35 text-xs space-y-2">
              <div className="flex items-center gap-2 text-[#DDBB73] font-semibold">
                <Clock className="w-4 h-4 shrink-0" />
                <span>Corte semanal: Segunda, 12h</span>
              </div>
              <p className="text-[#C3C9D4] leading-relaxed">
                Enviado toda segunda para o suprimentos, qualquer item adicional após 12h será enviado na próxima segunda.
              </p>
            </div>
            <dl className="space-y-3 text-xs border-t border-[#242934] pt-4">
              <div>
                <dt className="text-[#8C95A6]">Solicitante</dt>
                <dd className="text-[#F2F4F7] font-medium mt-0.5">{actorName}</dd>
              </div>
              <div>
                <dt className="text-[#8C95A6]">Período de destino</dt>
                <dd className="text-[#DDBB73] font-medium mt-0.5">{currentPeriod.periodLabel}</dd>
              </div>
              <div>
                <dt className="text-[#8C95A6]">Data e hora</dt>
                <dd className="text-[#F2F4F7] font-mono tabular-nums mt-0.5">
                  {nowDate.toLocaleString('pt-BR')}
                </dd>
              </div>
            </dl>
            <p className="text-xs text-[#8C95A6] leading-relaxed pt-3 border-t border-[#242934]">
              Todos os itens enviados ficam reunidos automaticamente por dia dentro da aba{' '}
              <strong className="text-[#C3C9D4]">Solicitação ONBOX</strong>, organizados de terça-feira até a segunda-feira seguinte.
            </p>
          </aside>
        </div>
      ) : (
        <div className="space-y-4">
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

          {/* Filters */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#12151B] border border-[#242934] rounded-xl p-3.5">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-[#8C95A6] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filtrar por item, código, protocolo, período ou solicitante…"
                className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-xs text-[#F2F4F7]"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[40px] px-3 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-xs text-[#F2F4F7]"
            >
              <option value="Todas">Todas as situações</option>
              {REQUISITION_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="min-h-[40px] px-2 py-1.5 rounded-lg bg-[#090B0E] border border-[#242934] text-[11px] text-[#F2F4F7]"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="min-h-[40px] px-2 py-1.5 rounded-lg bg-[#090B0E] border border-[#242934] text-[11px] text-[#F2F4F7]"
              />
            </div>
          </div>

          {visibleRequests.length === 0 ? (
            <div className="bg-[#12151B] border border-[#242934] rounded-xl p-10 text-center">
              <ShoppingCart className="w-8 h-8 text-[#C9A45C]/60 mx-auto mb-3" />
              <p className="text-sm font-medium text-[#F2F4F7]">Nenhuma solicitação ONBOX encontrada</p>
              <p className="text-xs text-[#8C95A6] mt-1">
                Os itens enviados para compras aparecem aqui e na aba Solicitação ONBOX.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleRequests.map((req) => {
                const canCancelOwn =
                  Boolean(permissions.canCancelRequisition) &&
                  req.requesterUid === actorUid &&
                  req.status === 'Pendente';

                return (
                  <div
                    key={req.id}
                    className="bg-[#12151B] border border-[#242934] rounded-xl p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                          <span className="text-[#DDBB73] font-semibold">{req.number}</span>
                          <span className="text-[#5C6475]">·</span>
                          <span className={`font-sans font-semibold ${STATUS_STYLE[req.status]}`}>
                            {req.status}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#181C24] border border-[#242934] text-[11px] text-[#C3C9D4] font-sans">
                            {req.periodShortLabel}
                          </span>
                          {req.deferredAfterCutoff && (
                            <span className="text-[11px] text-[#FCD34D] font-sans">
                              Enviado após 12h de seg. (próxima segunda)
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-semibold text-[#F2F4F7]">
                          {req.materialName}
                        </h3>
                        <p className="text-xs text-[#8C95A6]">
                          {req.isNewMaterial || !req.materialCode ? (
                            <span className="font-medium text-[#DDBB73]">
                              Novo item para compra (sem código)
                            </span>
                          ) : (
                            <span className="font-mono text-[#C3C9D4]">{req.materialCode}</span>
                          )}{' '}
                          · Destino/justificativa:{' '}
                          <strong className="text-[#F2F4F7]">{req.usageLocation}</strong>
                        </p>
                        <p className="text-xs text-[#8C95A6]">
                          Solicitante: {req.requesterName} · {formatTimestamp(req.createdAt)}
                        </p>
                        {req.notes && (
                          <p className="text-xs text-[#A8B0BF] pt-1">Observações: {req.notes}</p>
                        )}
                        {req.statusNote && (
                          <p className="text-xs text-[#C9A45C] pt-0.5">Retorno: {req.statusNote}</p>
                        )}
                      </div>

                      <div className="text-left sm:text-right shrink-0">
                        <p className="text-lg font-mono font-semibold text-[#F2F4F7] tabular-nums">
                          {formatQuantity(req.quantity, req.unit)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#1E232E]">
                      {canManageOnbox &&
                        req.status !== 'Atendida' &&
                        req.status !== 'Recusada' &&
                        req.status !== 'Cancelada' && (
                        <select
                          value={req.status}
                          onChange={(e) =>
                            handleStatusChange(req, e.target.value as RequisitionStatus)
                          }
                          className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#090B0E] border border-[#242934] text-xs text-[#F2F4F7]"
                        >
                          {REQUISITION_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      )}

                      {isAdmin && req.status !== 'Atendida' && req.status !== 'Cancelada' && (
                        <button
                          type="button"
                          onClick={() => openEdit(req)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#090B0E] border border-[#C9A45C]/40 text-xs font-medium text-[#DDBB73] hover:bg-[#C9A45C]/10 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Editar solicitação</span>
                        </button>
                      )}

                      {canCancelOwn && (
                        <button
                          type="button"
                          onClick={() => handleCancelOwn(req)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#181C24] border border-[#242934] text-xs text-[#FCA5A5] hover:border-[#EF4444]/50 cursor-pointer"
                        >
                          Cancelar solicitação
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Admin edit modal */}
      <MobileFullscreenModal
        open={Boolean(editReq)}
        onClose={() => setEditReq(null)}
        title={
          editReq ? (
            <>
              Editar item ONBOX <span className="font-mono text-[#DDBB73]">{editReq.number}</span>
            </>
          ) : (
            'Editar item ONBOX'
          )
        }
        subtitle={editReq?.periodLabel}
        formId="edit-onbox-form"
        onSubmit={handleSaveEdit}
        maxWidthClass="sm:max-w-xl"
        maxHeightClass="sm:max-h-[92vh]"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditReq(null)}
              className="flex-1 sm:flex-none min-h-[46px] sm:min-h-0 px-4 py-2.5 sm:py-2 rounded-lg bg-[#181C24] border border-[#242934] text-sm sm:text-xs font-medium text-[#F2F4F7] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="edit-onbox-form"
              disabled={savingEdit}
              className="flex-1 sm:flex-none min-h-[46px] sm:min-h-0 px-5 py-2.5 sm:py-2 rounded-lg bg-[#C9A45C] text-[#090B0E] text-sm sm:text-xs font-semibold hover:bg-[#DDBB73] disabled:opacity-60 cursor-pointer"
            >
              {savingEdit ? 'Salvando…' : 'Salvar alterações'}
            </button>
          </>
        }
      >
        <div>
          <label className="block text-xs font-medium text-[#8C95A6] mb-1.5 sm:mb-1">
            Vincular a um material cadastrado (opcional)
          </label>
          <select
            value={editMatId}
            onChange={(e) => {
              const id = e.target.value;
              setEditMatId(id);
              const found = materials.find((m) => m.id === id);
              if (found) {
                setEditMatName(found.name);
                setEditMatCode(found.code);
                setEditUnit(found.unit);
              }
            }}
            className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
          >
            <option value="">Manter como novo item / sem vínculo</option>
            {materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.code} — {m.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5 sm:mb-1">Nome *</label>
            <input
              type="text"
              required
              maxLength={140}
              value={editMatName}
              onChange={(e) => setEditMatName(e.target.value)}
              className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5 sm:mb-1">Código</label>
            <input
              type="text"
              maxLength={48}
              value={editMatCode}
              onChange={(e) => setEditMatCode(e.target.value)}
              placeholder="Sem código"
              className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm font-mono text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-3">
          <div>
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5 sm:mb-1">Quantidade *</label>
            <input
              type="number"
              required
              min="0.001"
              step="0.001"
              value={editQty}
              onChange={(e) => setEditQty(e.target.value)}
              className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm font-mono text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5 sm:mb-1">Unidade</label>
            <input
              type="text"
              required
              maxLength={32}
              value={editUnit}
              onChange={(e) => setEditUnit(e.target.value)}
              className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm font-mono text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5 sm:mb-1">Status</label>
            <select
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as RequisitionStatus)}
              className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
            >
              {REQUISITION_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#8C95A6] mb-1.5 sm:mb-1">
            Onde será utilizado / justificativa *
          </label>
          <input
            type="text"
            required
            maxLength={240}
            value={editUsageLocation}
            onChange={(e) => setEditUsageLocation(e.target.value)}
            className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#8C95A6] mb-1.5 sm:mb-1">Observações</label>
          <textarea
            rows={2}
            maxLength={500}
            value={editNotes}
            onChange={(e) => setEditNotes(e.target.value)}
            className="w-full px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#8C95A6] mb-1.5 sm:mb-1">Retorno ao solicitante</label>
          <input
            type="text"
            maxLength={300}
            value={editStatusNote}
            onChange={(e) => setEditStatusNote(e.target.value)}
            className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
          />
        </div>
      </MobileFullscreenModal>
    </div>
  );
};
