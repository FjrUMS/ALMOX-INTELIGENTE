import React, { useMemo, useState } from 'react';
import { MobileFullscreenModal } from './MobileFullscreenModal';
import {
  Search,
  Send,
  CheckCircle2,
  AlertCircle,
  ClipboardList,
  PackageCheck,
  X,
  Pencil,
  ShoppingCart,
  ArrowRight,
} from 'lucide-react';
import {
  Company,
  Material,
  MaterialRequisition,
  REQUISITION_STATUSES,
  RequisitionStatus,
  RolePermissions,
  formatLocation,
  formatQuantity,
  formatTimestamp,
  parseStockQuantityInput,
  toDateObject,
} from '../types/almox';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  cancelOwnRequisition,
  createMaterialRequisition,
  executeStockMovement,
  updateRequisitionDetails,
  updateRequisitionStatus,
} from '../lib/almoxService';

interface RequisitionsViewProps {
  company: Company;
  materials: Material[];
  requisitions: MaterialRequisition[];
  permissions: RolePermissions;
  isAdmin: boolean;
  actorUid: string;
  actorName: string;
  onOpenOnboxTab?: () => void;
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

export const RequisitionsView: React.FC<RequisitionsViewProps> = ({
  company,
  materials,
  requisitions,
  permissions,
  isAdmin,
  actorUid,
  actorName,
  onOpenOnboxTab,
}) => {
  const [subTab, setSubTab] = useState<'nova' | 'painel'>(
    permissions.canCreateRequisition ? 'nova' : 'painel'
  );

  // New requisition form state (catalog materials only — new items belong exclusively to ONBOX)
  const [materialQuery, setMaterialQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedMaterial, setSelectedMaterial] = useState<Material | null>(null);
  const [quantity, setQuantity] = useState('');
  const [usageLocation, setUsageLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [createdNotice, setCreatedNotice] = useState<{
    number: string;
    name: string;
  } | null>(null);

  // Management panel filters
  const [filterText, setFilterText] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('Todas');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  // Modal for attending requisition (deducts stock with explicit confirmation)
  const [attendReq, setAttendReq] = useState<MaterialRequisition | null>(null);
  const [attendNote, setAttendNote] = useState('');
  const [attending, setAttending] = useState(false);

  // Modal for admin editing an existing requisition
  const [editReq, setEditReq] = useState<MaterialRequisition | null>(null);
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

  const visibleRequisitions = useMemo(() => {
    const base = permissions.canViewAllRequisitions
      ? requisitions
      : requisitions.filter((r) => r.requesterUid === actorUid);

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
          r.number.toLowerCase().includes(q);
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
  }, [requisitions, permissions.canViewAllRequisitions, actorUid, filterText, statusFilter, dateFrom, dateTo]);

  const handleSubmitRequisition = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setCreatedNotice(null);

    if (!selectedMaterial) {
      setFormError(
        'Selecione um material cadastrado na lista. Para itens não cadastrados, utilize a aba ONBOX.'
      );
      return;
    }

    const qtyCheck = parseStockQuantityInput(quantity, {
      allowZero: false,
      allowDecimal: selectedMaterial.allowDecimal,
      label: 'A quantidade solicitada',
    });
    if (!qtyCheck.ok) {
      setFormError(
        !selectedMaterial.allowDecimal && qtyCheck.error.includes('inteir')
          ? `O material "${selectedMaterial.name}" (${selectedMaterial.unit}) aceita apenas quantidades inteiras.`
          : qtyCheck.error
      );
      return;
    }
    const parsedQty = qtyCheck.value;
    if (usageLocation.trim().length < 2) {
      setFormError('Preencha o campo obrigatório "Onde será utilizado este material?".');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createMaterialRequisition({
        companyId: company.id,
        requesterUid: actorUid,
        requesterName: actorName,
        material: selectedMaterial,
        quantity: parsedQty,
        usageLocation: usageLocation.trim(),
        notes: notes.trim(),
      });
      setCreatedNotice({
        number: res.number,
        name: selectedMaterial.name,
      });
      setSelectedMaterial(null);
      setMaterialQuery('');
      setQuantity('');
      setUsageLocation('');
      setNotes('');
    } catch (err) {
      setFormError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para enviar requisições.',
          fallbackMessage: 'Erro ao enviar requisição.',
        })
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openEditRequisition = (req: MaterialRequisition) => {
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

  const handleSaveEditRequisition = async (e: React.FormEvent) => {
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
      await updateRequisitionDetails({
        companyId: company.id,
        requisitionId: editReq.id,
        requisitionNumber: editReq.number,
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
      setActionSuccess(`Requisição ${editReq.number} atualizada com sucesso.`);
      setEditReq(null);
      setTimeout(() => setActionSuccess(''), 4000);
    } catch (err) {
      setActionError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para editar esta requisição.',
          fallbackMessage: 'Erro ao editar requisição.',
        })
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleStatusChange = async (req: MaterialRequisition, nextStatus: RequisitionStatus) => {
    setActionError('');
    setActionSuccess('');
    try {
      await updateRequisitionStatus({
        companyId: company.id,
        requisitionId: req.id,
        requisitionNumber: req.number,
        actorUid,
        actorName,
        status: nextStatus,
      });
      setActionSuccess(`Requisição ${req.number} atualizada para "${nextStatus}".`);
      setTimeout(() => setActionSuccess(''), 3500);
    } catch (err) {
      setActionError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para alterar o status desta requisição.',
          fallbackMessage: 'Erro ao alterar status.',
        })
      );
    }
  };

  const handleConfirmAttend = async () => {
    if (!attendReq) return;
    const mat = materials.find((m) => m.id === attendReq.materialId);
    if (mat && !mat.allowDecimal && !Number.isInteger(attendReq.quantity)) {
      setActionError(
        `O material "${mat.name}" (${mat.unit}) aceita apenas quantidades inteiras. Ajuste a quantidade antes de atender.`
      );
      return;
    }
    setAttending(true);
    setActionError('');
    try {
      await executeStockMovement({
        companyId: company.id,
        actorUid,
        actorName,
        materialId: attendReq.materialId,
        type: 'saida',
        quantity: attendReq.quantity,
        reason: 'Atendimento de Requisição',
        responsibleName: actorName,
        requisitionId: attendReq.id,
        requisitionNumber: attendReq.number,
        notes: attendNote.trim() || `Entrega referente a ${attendReq.number} (${attendReq.usageLocation})`,
      });
      setActionSuccess(
        `Requisição ${attendReq.number} atendida com baixa registrada no estoque e vinculada ao histórico.`
      );
      setAttendReq(null);
      setAttendNote('');
      setTimeout(() => setActionSuccess(''), 5000);
    } catch (err) {
      setActionError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para atender esta requisição.',
          fallbackMessage: 'Erro ao atender requisição.',
        })
      );
    } finally {
      setAttending(false);
    }
  };

  const handleCancelOwn = async (req: MaterialRequisition) => {
    setActionError('');
    setActionSuccess('');
    try {
      await cancelOwnRequisition({
        companyId: company.id,
        requisitionId: req.id,
        requisitionNumber: req.number,
        actorUid,
        actorName,
      });
      setActionSuccess(`Requisição ${req.number} cancelada.`);
      setTimeout(() => setActionSuccess(''), 3500);
    } catch (err) {
      setActionError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para cancelar esta requisição.',
          fallbackMessage: 'Erro ao cancelar requisição.',
        })
      );
    }
  };

  const pendingCount = (
    permissions.canViewAllRequisitions
      ? requisitions
      : requisitions.filter((r) => r.requesterUid === actorUid)
  ).filter((r) => r.status === 'Pendente').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F2F4F7]">Requisição de Materiais</h2>
          <p className="text-xs text-[#8E97A8] mt-0.5 tabular-nums">
            {pendingCount} pendentes · Solicitação vinculada exclusivamente a materiais cadastrados (novos itens via ONBOX)
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#12151B] border border-[#242934] rounded-lg self-start">
          {permissions.canCreateRequisition && (
            <button
              type="button"
              onClick={() => setSubTab('nova')}
              className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'nova' ? 'bg-[#C9A45C] text-[#090B0E]' : 'text-[#8C95A6] hover:text-[#F2F4F7]'
              }`}
            >
              Nova requisição
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubTab('painel')}
            className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'painel' ? 'bg-[#C9A45C] text-[#090B0E]' : 'text-[#8C95A6] hover:text-[#F2F4F7]'
            }`}
          >
            {permissions.canViewAllRequisitions ? 'Painel de requisições' : 'Minhas requisições'}
          </button>
        </div>
      </div>

      {subTab === 'nova' ? (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSubmitRequisition}
            className="lg:col-span-8 bg-[#12151B] border border-[#242934] rounded-xl p-6 space-y-5"
          >
            {createdNotice && (
              <div className="flex items-start gap-3 p-4 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-sm text-[#86EFAC]">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    Requisição <span className="font-mono">{createdNotice.number}</span> registrada com sucesso
                  </p>
                  <p className="text-xs text-[#BBF7D0]/80 mt-0.5">
                    O material &quot;{createdNotice.name}&quot; foi enviado automaticamente para a aba Baixa para lançamento no sistema externo (prazo de 5 dias antes de ficar inerte).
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

            {/* 1. Material Autocomplete linked strictly to registered catalog */}
            <div className="relative">
              <label className="block text-xs font-medium text-[#C6CDD8] mb-1.5">
                1. Selecionar material cadastrado *
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-[#8E97A8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={materialQuery}
                  onFocus={() => setShowSuggestions(true)}
                  onChange={(e) => {
                    setMaterialQuery(e.target.value);
                    setSelectedMaterial(null);
                    setShowSuggestions(true);
                  }}
                  placeholder="Digite o nome ou código do material…"
                  className="w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-lg bg-[#0A0C10] border border-[#232A36] text-sm text-[#F1F3F6] placeholder:text-[#5E6778] focus:border-[#C8A86B] focus:outline-none"
                />
                {selectedMaterial && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMaterial(null);
                      setMaterialQuery('');
                    }}
                    className="p-1.5 text-[#8E97A8] hover:text-[#F1F3F6] absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                    aria-label="Limpar seleção"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {showSuggestions && !selectedMaterial && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-[#161A22] border border-[#262D3A] rounded-lg shadow-2xl max-h-72 overflow-y-auto divide-y divide-[#232A36]">
                  {suggestions.length === 0 ? (
                    <div className="p-4 space-y-3">
                      <p className="text-xs text-[#8E97A8]">
                        Nenhum material cadastrado corresponde a &quot;{materialQuery.trim()}&quot;.
                        A solicitação de novos itens sem código é exclusiva da aba <strong className="text-[#C6CDD8]">ONBOX</strong>.
                      </p>
                      {onOpenOnboxTab && (
                        <button
                          type="button"
                          onClick={onOpenOnboxTab}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#C8A86B]/12 border border-[#C8A86B]/40 text-xs font-semibold text-[#DEC28A] hover:bg-[#C8A86B]/20 transition-colors cursor-pointer"
                        >
                          <ShoppingCart className="w-3.5 h-3.5" />
                          <span>Solicitar novo item no ONBOX</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ) : (
                    suggestions.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSelectedMaterial(m);
                          setMaterialQuery(`${m.code} — ${m.name}`);
                          setShowSuggestions(false);
                        }}
                        className="w-full px-4 py-3 text-left hover:bg-[#232A36]/60 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#F1F3F6] truncate">{m.name}</p>
                          <p className="text-xs font-mono text-[#8E97A8]">
                            {m.code} · {m.unit} · {formatLocation(m)}
                          </p>
                        </div>
                        <span className="text-xs font-mono text-[#DEC28A] tabular-nums shrink-0">
                          {formatQuantity(m.quantity, m.unit)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}

              {selectedMaterial && (
                <div className="mt-2.5 p-3.5 rounded-lg bg-[#0A0C10] border border-[#C8A86B]/30 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#F1F3F6]">{selectedMaterial.name}</p>
                    <p className="text-[#8E97A8] font-mono mt-0.5">
                      Código: {selectedMaterial.code} · Unidade: {selectedMaterial.unit}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[#8E97A8]">Saldo disponível</p>
                    <p className="font-mono text-[#DEC28A] font-semibold tabular-nums">
                      {formatQuantity(selectedMaterial.quantity, selectedMaterial.unit)}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* 2. Quantity with automatic registered unit */}
            <div>
              <label className="block text-xs font-medium text-[#C6CDD8] mb-1.5">
                2. Quantidade solicitada *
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
                    selectedMaterial && !selectedMaterial.allowDecimal ? 'Ex.: 5' : 'Ex.: 2.5 ou 5'
                  }
                  className="flex-1 min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#0A0C10] border border-[#232A36] text-sm font-mono text-[#F1F3F6] tabular-nums focus:border-[#C8A86B] focus:outline-none"
                />
                <div className="min-w-[82px] px-3.5 flex items-center justify-center rounded-lg bg-[#161A22] border border-[#232A36] text-xs font-mono font-semibold text-[#DEC28A]">
                  {selectedMaterial ? selectedMaterial.unit : 'un'}
                </div>
              </div>
              {selectedMaterial && (
                <p className="text-[11px] text-[#8C95A6] mt-1.5">
                  {selectedMaterial.allowDecimal
                    ? `Este material aceita quantidades decimais ou inteiras em ${selectedMaterial.unit}.`
                    : `Este material aceita apenas quantidades inteiras em ${selectedMaterial.unit}.`}
                </p>
              )}
            </div>

            {/* 3. Mandatory Usage Location */}
            <div>
              <label className="block text-xs font-medium text-[#C3C9D4] mb-1.5">
                3. Onde será utilizado este material? *
              </label>
              <input
                type="text"
                required
                maxLength={240}
                value={usageLocation}
                onChange={(e) => setUsageLocation(e.target.value)}
                placeholder="Ex.: Manutenção da máquina 03, setor de produção, oficina mecânica…"
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7] placeholder:text-[#5C6475] focus:border-[#C9A45C] focus:outline-none"
              />
            </div>

            {/* 4. Optional Notes */}
            <div>
              <label className="block text-xs font-medium text-[#C3C9D4] mb-1.5">
                4. Observações adicionais (opcional)
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Detalhes técnicos, urgência ou justificativa da solicitação."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7] placeholder:text-[#5C6475] focus:border-[#C9A45C] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !selectedMaterial}
              className="min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3 rounded-lg bg-[#C8A86B] text-[#0A0C10] text-sm font-semibold hover:bg-[#DEC28A] transition-colors disabled:opacity-45 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? 'Registrando…' : 'Enviar Requisição'}</span>
            </button>
          </form>

          {/* Read-only requester metadata card */}
          <aside className="lg:col-span-4 bg-[#12151B] border border-[#242934] rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-[#F2F4F7]">Identificação automática</h3>
            <dl className="space-y-3 text-xs border-t border-[#242934] pt-4">
              <div>
                <dt className="text-[#8C95A6]">Solicitante</dt>
                <dd className="text-[#F2F4F7] font-medium mt-0.5">{actorName}</dd>
              </div>
              <div>
                <dt className="text-[#8C95A6]">Empresa</dt>
                <dd className="text-[#F2F4F7] font-medium mt-0.5">{company.name}</dd>
              </div>
              <div>
                <dt className="text-[#8C95A6]">Data e hora</dt>
                <dd className="text-[#F2F4F7] font-mono tabular-nums mt-0.5">
                  {new Date().toLocaleString('pt-BR')}
                </dd>
              </div>
              <div>
                <dt className="text-[#8C95A6]">Protocolo</dt>
                <dd className="text-[#DDBB73] font-mono mt-0.5">Gerado automaticamente ao enviar</dd>
              </div>
            </dl>
            <p className="text-xs text-[#8C95A6] leading-relaxed pt-3 border-t border-[#242934]">
              A requisição não altera o saldo de estoque imediatamente. A baixa acontece somente
              após aprovação e entrega efetiva pelo almoxarifado.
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

          {/* Filters Bar */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#12151B] border border-[#242934] rounded-xl p-3.5">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-[#8C95A6] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filtrar por material, código, protocolo, solicitante ou setor…"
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

          {visibleRequisitions.length === 0 ? (
            <div className="bg-[#12151B] border border-[#242934] rounded-xl p-10 text-center">
              <ClipboardList className="w-8 h-8 text-[#C9A45C]/60 mx-auto mb-3" />
              <p className="text-sm font-medium text-[#F2F4F7]">Nenhuma requisição encontrada</p>
              <p className="text-xs text-[#8C95A6] mt-1">
                As solicitações enviadas aparecem aqui em tempo real para acompanhamento.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleRequisitions.map((req) => {
                const mat = req.materialId ? materials.find((m) => m.id === req.materialId) : undefined;
                const isLinkedToCatalog = Boolean(mat && req.materialId && !req.isNewMaterial);
                const canAttend =
                  permissions.canChangeRequisitionStatus &&
                  permissions.canMoveStock &&
                  isLinkedToCatalog &&
                  req.status !== 'Atendida' &&
                  req.status !== 'Recusada' &&
                  req.status !== 'Cancelada';
                const canCancelOwn =
                  permissions.canCancelRequisition &&
                  req.requesterUid === actorUid &&
                  req.status === 'Pendente';
                const canAdminEdit = isAdmin && req.status !== 'Atendida';

                return (
                  <div
                    key={req.id}
                    className="bg-[#12151B] border border-[#242934] rounded-xl p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs font-mono">
                          <span className="text-[#DDBB73] font-semibold">{req.number}</span>
                          <span className="text-[#5C6475]">·</span>
                          <span className={`font-sans font-semibold ${STATUS_STYLE[req.status]}`}>
                            {req.status}
                          </span>
                        </div>
                        <h3 className="text-base font-semibold text-[#F2F4F7]">
                          {req.materialName}
                        </h3>
                        <p className="text-xs text-[#8C95A6]">
                          {req.isNewMaterial || !req.materialCode ? (
                            <span className="font-medium text-[#DDBB73]">
                              Novo material (sem código)
                            </span>
                          ) : (
                            <span className="font-mono text-[#C3C9D4]">{req.materialCode}</span>
                          )}{' '}
                          · Local de uso:{' '}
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
                        {mat ? (
                          <p className="text-[11px] font-mono text-[#8C95A6] tabular-nums">
                            Saldo atual: {formatQuantity(mat.quantity, mat.unit)}
                          </p>
                        ) : (
                          <p className="text-[11px] text-[#DDBB73]">Aguardando vínculo/cadastro</p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#1E232E]">
                      <div className="flex flex-wrap items-center gap-2">
                        {(permissions.canApproveRequisition || permissions.canChangeRequisitionStatus) &&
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
                              {REQUISITION_STATUSES.filter((s) => s !== 'Atendida').map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          )}

                        {canAdminEdit && (
                          <button
                            type="button"
                            onClick={() => openEditRequisition(req)}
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
                            Cancelar requisição
                          </button>
                        )}
                      </div>

                      {canAttend ? (
                        <button
                          type="button"
                          onClick={() => {
                            setAttendReq(req);
                            setAttendNote('');
                          }}
                          className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9A45C] text-[#090B0E] text-xs font-semibold hover:bg-[#DDBB73] transition-colors cursor-pointer"
                        >
                          <PackageCheck className="w-4 h-4" />
                          Dar baixa e atender
                        </button>
                      ) : (
                        !isLinkedToCatalog &&
                        (isAdmin || permissions.canApproveRequisition || permissions.canMoveStock) &&
                        req.status !== 'Atendida' &&
                        req.status !== 'Recusada' &&
                        req.status !== 'Cancelada' && (
                          <span className="text-[11px] text-[#8C95A6]">
                            {isAdmin
                              ? 'Vincule a um material cadastrado em Editar para dar baixa'
                              : 'Solicite a um Nível 1 ou 2 vincular este item ao catálogo em Editar para dar baixa'}
                          </span>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Confirmation modal for fulfilling requisition and deducting stock */}
      {attendReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md bg-[#12151B] border border-[#242934] rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#F2F4F7]">
              Confirmar entrega e baixa em estoque
            </h3>
            <p className="text-xs text-[#8C95A6] leading-relaxed">
              Esta ação registrará uma movimentação oficial de saída vinculada à requisição{' '}
              <span className="font-mono text-[#DDBB73]">{attendReq.number}</span>:
            </p>
            <div className="p-3.5 rounded-lg bg-[#090B0E] border border-[#242934] text-xs space-y-1">
              <p className="font-semibold text-[#F2F4F7]">{attendReq.materialName}</p>
              <p className="font-mono text-[#DDBB73]">
                Retirada: {formatQuantity(attendReq.quantity, attendReq.unit)}
              </p>
              <p className="text-[#8C95A6]">Destino: {attendReq.usageLocation}</p>
              <p className="text-[#8C95A6]">Solicitante: {attendReq.requesterName}</p>
            </div>
            <div>
              <label className="block text-xs text-[#8C95A6] mb-1">Observação da entrega</label>
              <input
                type="text"
                maxLength={250}
                value={attendNote}
                onChange={(e) => setAttendNote(e.target.value)}
                placeholder="Ex.: Entregue diretamente ao técnico"
                className="w-full px-3 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7]"
              />
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setAttendReq(null)}
                className="px-4 py-2 rounded-lg bg-[#181C24] border border-[#242934] text-xs text-[#F2F4F7] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={attending}
                onClick={handleConfirmAttend}
                className="px-5 py-2 rounded-lg bg-[#C9A45C] text-[#090B0E] text-xs font-semibold hover:bg-[#DDBB73] disabled:opacity-60 cursor-pointer"
              >
                {attending ? 'Registrando baixa…' : 'Confirmar baixa'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Admin Edit Requisition */}
      <MobileFullscreenModal
        open={Boolean(editReq)}
        onClose={() => setEditReq(null)}
        title={
          editReq ? (
            <>
              Editar solicitação <span className="font-mono text-[#DDBB73]">{editReq.number}</span>
            </>
          ) : (
            'Editar solicitação'
          )
        }
        subtitle={editReq ? `Solicitante: ${editReq.requesterName}` : undefined}
        formId="edit-requisition-form"
        onSubmit={handleSaveEditRequisition}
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
              form="edit-requisition-form"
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
            <option value="">Manter como novo material / não vinculado</option>
            {materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.code} — {m.name} ({formatQuantity(m.quantity, m.unit)})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5 sm:mb-1">
              Nome do material *
            </label>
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
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5 sm:mb-1">
              Código (opcional)
            </label>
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
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5 sm:mb-1">
              Quantidade *
            </label>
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
              {REQUISITION_STATUSES.filter((s) => s !== 'Atendida').map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#8C95A6] mb-1.5 sm:mb-1">
            Onde será utilizado *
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
          <label className="block text-xs font-medium text-[#8C95A6] mb-1.5 sm:mb-1">
            Observações da solicitação
          </label>
          <textarea
            rows={2}
            maxLength={500}
            value={editNotes}
            onChange={(e) => setEditNotes(e.target.value)}
            className="w-full px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#8C95A6] mb-1.5 sm:mb-1">
            Retorno ao solicitante
          </label>
          <input
            type="text"
            maxLength={300}
            value={editStatusNote}
            onChange={(e) => setEditStatusNote(e.target.value)}
            placeholder="Ex.: Código atualizado e aprovado para compra"
            className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
          />
        </div>
      </MobileFullscreenModal>
    </div>
  );
};
