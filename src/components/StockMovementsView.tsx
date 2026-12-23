import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, ArrowRightLeft, Search, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  Company,
  MOVEMENT_REASONS,
  MapElement,
  Material,
  MovementType,
  RolePermissions,
  formatLocation,
  formatQuantity,
  parseStockQuantityInput,
} from '../types/almox';
import { executeStockMovement } from '../lib/almoxService';
import { formatFirestoreErrorMessage } from '../lib/firebase';

interface StockMovementsViewProps {
  company: Company;
  materials: Material[];
  mapElements: MapElement[];
  permissions: RolePermissions;
  actorUid: string;
  actorName: string;
  preselectedMaterial?: Material | null;
  onClearPreselected?: () => void;
}

export const StockMovementsView: React.FC<StockMovementsViewProps> = ({
  company,
  materials,
  mapElements,
  permissions,
  actorUid,
  actorName,
  preselectedMaterial,
  onClearPreselected,
}) => {
  const canDoFullMove = Boolean(permissions.canMoveStock);
  const canDoExit = Boolean(permissions.canDirectWithdraw || permissions.canMoveStock);
  const [type, setType] = useState<MovementType>(
    canDoExit && !canDoFullMove ? 'saida' : canDoFullMove ? 'entrada' : 'saida'
  );
  const [query, setQuery] = useState(
    preselectedMaterial ? `${preselectedMaterial.code} — ${preselectedMaterial.name}` : ''
  );
  const [selectedMaterial, setSelectedMaterial] = useState<Material | null>(
    preselectedMaterial || null
  );
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState<string>(MOVEMENT_REASONS[0]);
  const [responsibleName, setResponsibleName] = useState(actorName);
  const [notes, setNotes] = useState('');

  // Transfer fields
  const [aisle, setAisle] = useState(preselectedMaterial?.aisle || '');
  const [rack, setRack] = useState(preselectedMaterial?.rack || '');
  const [shelf, setShelf] = useState(preselectedMaterial?.shelf || '');
  const [position, setPosition] = useState(preselectedMaterial?.position || '');
  const [mapElementId, setMapElementId] = useState(preselectedMaterial?.mapElementId || '');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  React.useEffect(() => {
    if (preselectedMaterial) {
      setSelectedMaterial(preselectedMaterial);
      setQuery(`${preselectedMaterial.code} — ${preselectedMaterial.name}`);
      setAisle(preselectedMaterial.aisle || '');
      setRack(preselectedMaterial.rack || '');
      setShelf(preselectedMaterial.shelf || '');
      setPosition(preselectedMaterial.position || '');
      setMapElementId(preselectedMaterial.mapElementId || '');
    }
  }, [preselectedMaterial]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || selectedMaterial) return [];
    return materials
      .filter((m) => m.name.toLowerCase().includes(q) || m.code.toLowerCase().includes(q))
      .slice(0, 8);
  }, [materials, query, selectedMaterial]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!selectedMaterial) {
      setErrorMsg('Selecione um material cadastrado.');
      return;
    }

    if (type === 'saida' && !canDoExit) {
      setErrorMsg('Seu nível não possui permissão para registrar saídas ou baixa direta.');
      return;
    }
    if (type !== 'saida' && !canDoFullMove) {
      setErrorMsg('Seu nível permite apenas registrar saídas de estoque.');
      return;
    }

    let parsedQty = 0;
    if (type !== 'transferencia') {
      const qtyCheck = parseStockQuantityInput(quantity, {
        allowZero: false,
        allowDecimal: selectedMaterial.allowDecimal,
        label: 'A quantidade movimentada',
      });
      if (!qtyCheck.ok) {
        setErrorMsg(qtyCheck.error);
        return;
      }
      parsedQty = qtyCheck.value;
    }

    setSubmitting(true);
    try {
      const res = await executeStockMovement({
        companyId: company.id,
        actorUid,
        actorName,
        materialId: selectedMaterial.id,
        type,
        quantity: parsedQty,
        reason,
        responsibleName: responsibleName.trim() || actorName,
        newLocation:
          type === 'transferencia'
            ? { aisle, rack, shelf, position, mapElementId }
            : undefined,
        notes: notes.trim(),
      });
      setSuccessMsg(
        type === 'transferencia'
          ? `Transferência de ${selectedMaterial.code} registrada com sucesso.`
          : `Operação concluída em ${selectedMaterial.code}: saldo atualizado de ${res.previousBalance} para ${res.newBalance} ${selectedMaterial.unit}.`
      );
      setQuantity('');
      setNotes('');
      onClearPreselected?.();
    } catch (err) {
      setErrorMsg(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para registrar esta movimentação.',
          fallbackMessage: 'Não foi possível registrar a movimentação. Tente novamente.',
        })
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-[#F2F4F7]">Entradas, Saídas e Transferências</h2>
        <p className="text-xs text-[#8C95A6] mt-0.5">
          Transações atômicas com bloqueio automático de estoque negativo e sincronização em tempo real
        </p>
      </div>

      {/* Operation Selector */}
      <div className="grid grid-cols-3 gap-2 p-1 bg-[#12151B] border border-[#242934] rounded-xl">
        <button
          type="button"
          disabled={!canDoFullMove}
          onClick={() => {
            if (!canDoFullMove) return;
            setType('entrada');
            setReason('Recebimento');
          }}
          className={`min-h-[46px] flex items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors ${
            !canDoFullMove
              ? 'opacity-40 cursor-not-allowed text-[#667085]'
              : type === 'entrada'
              ? 'bg-[#22C55E]/20 text-[#86EFAC] border border-[#22C55E]/40 cursor-pointer'
              : 'text-[#8C95A6] hover:text-[#F2F4F7] cursor-pointer'
          }`}
        >
          <ArrowDownLeft className="w-4 h-4" />
          Entrada
        </button>
        <button
          type="button"
          disabled={!canDoExit}
          onClick={() => {
            if (!canDoExit) return;
            setType('saida');
            setReason('Utilização');
          }}
          className={`min-h-[46px] flex items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors ${
            !canDoExit
              ? 'opacity-40 cursor-not-allowed text-[#667085]'
              : type === 'saida'
              ? 'bg-[#C9A45C]/20 text-[#DDBB73] border border-[#C9A45C]/50 cursor-pointer'
              : 'text-[#8C95A6] hover:text-[#F2F4F7] cursor-pointer'
          }`}
        >
          <ArrowUpRight className="w-4 h-4" />
          Saída
        </button>
        <button
          type="button"
          disabled={!canDoFullMove}
          onClick={() => {
            if (!canDoFullMove) return;
            setType('transferencia');
            setReason('Transferência');
          }}
          className={`min-h-[46px] flex items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors ${
            !canDoFullMove
              ? 'opacity-40 cursor-not-allowed text-[#667085]'
              : type === 'transferencia'
              ? 'bg-[#60A5FA]/20 text-[#93C5FD] border border-[#60A5FA]/40 cursor-pointer'
              : 'text-[#8C95A6] hover:text-[#F2F4F7] cursor-pointer'
          }`}
        >
          <ArrowRightLeft className="w-4 h-4" />
          Transferência
        </button>
      </div>
      {!canDoFullMove && canDoExit && (
        <p className="text-[11px] text-[#C8A86B]">
          Seu nível permite registrar apenas saídas (baixa direta) de estoque.
        </p>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-[#12151B] border border-[#242934] rounded-xl p-6 space-y-5"
      >
        {successMsg && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs text-[#86EFAC]">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="relative">
          <label className="block text-xs font-medium text-[#C3C9D4] mb-1.5">
            Material (nome ou código) *
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-[#8C95A6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedMaterial(null);
              }}
              placeholder="Digite para localizar o item…"
              className="w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
            />
          </div>
          {matches.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-[#181C24] border border-[#242934] rounded-lg shadow-2xl divide-y divide-[#242934] max-h-60 overflow-y-auto">
              {matches.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setSelectedMaterial(m);
                    setQuery(`${m.code} — ${m.name}`);
                    setAisle(m.aisle || '');
                    setRack(m.rack || '');
                    setShelf(m.shelf || '');
                    setPosition(m.position || '');
                    setMapElementId(m.mapElementId || '');
                  }}
                  className="w-full px-4 py-3 text-left hover:bg-[#242934]/60 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div>
                    <p className="text-sm font-medium text-[#F2F4F7]">{m.name}</p>
                    <p className="text-xs font-mono text-[#8C95A6]">
                      {m.code} · {formatLocation(m)}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-[#DDBB73] tabular-nums">
                    {formatQuantity(m.quantity, m.unit)}
                  </span>
                </button>
              ))}
            </div>
          )}
          {selectedMaterial && (
            <div className="mt-2.5 p-3.5 rounded-lg bg-[#090B0E] border border-[#242934] flex items-center justify-between text-xs">
              <div>
                <p className="font-semibold text-[#F2F4F7]">{selectedMaterial.name}</p>
                <p className="text-[#8C95A6] font-mono">{formatLocation(selectedMaterial)}</p>
              </div>
              <p className="font-mono text-sm font-semibold text-[#DDBB73] tabular-nums">
                {formatQuantity(selectedMaterial.quantity, selectedMaterial.unit)}
              </p>
            </div>
          )}
        </div>

        {type !== 'transferencia' ? (
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#C3C9D4] mb-1.5">
                Quantidade ({selectedMaterial?.unit || 'un'}) *
              </label>
              <input
                type="number"
                required
                min={selectedMaterial?.allowDecimal ? '0.001' : '1'}
                step={selectedMaterial?.allowDecimal ? '0.001' : '1'}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-sm font-mono text-[#F2F4F7] tabular-nums focus:border-[#C9A45C] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#C3C9D4] mb-1.5">Motivo *</label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full min-h-[46px] px-3 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7]"
              >
                {MOVEMENT_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="space-y-3 pt-1">
            <p className="text-xs font-semibold text-[#C9A45C]">Nova localização no almoxarifado</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <input
                type="text"
                value={aisle}
                onChange={(e) => setAisle(e.target.value)}
                placeholder="Corredor"
                className="px-3 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7]"
              />
              <input
                type="text"
                value={rack}
                onChange={(e) => setRack(e.target.value)}
                placeholder="Estante"
                className="px-3 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7]"
              />
              <input
                type="text"
                value={shelf}
                onChange={(e) => setShelf(e.target.value)}
                placeholder="Prateleira"
                className="px-3 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7]"
              />
              <input
                type="text"
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder="Posição"
                className="px-3 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7]"
              />
            </div>
            <select
              value={mapElementId}
              onChange={(e) => setMapElementId(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7]"
            >
              <option value="">Bloco no mapa (opcional)</option>
              {mapElements
                .filter((el) => el.type !== 'obstacle')
                .map((el) => (
                  <option key={el.id} value={el.id}>
                    {el.label}
                  </option>
                ))}
            </select>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#C3C9D4] mb-1.5">
              Responsável *
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={responsibleName}
              onChange={(e) => setResponsibleName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#C3C9D4] mb-1.5">
              Observações (opcional)
            </label>
            <input
              type="text"
              maxLength={400}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Nota fiscal, ordem de serviço…"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting || !selectedMaterial || (type === 'saida' ? !canDoExit : !canDoFullMove)}
          className="min-h-[48px] w-full sm:w-auto px-7 py-3 rounded-lg bg-[#C9A45C] text-[#090B0E] text-sm font-semibold hover:bg-[#DDBB73] transition-colors disabled:opacity-50 cursor-pointer"
        >
          {submitting
            ? 'Sincronizando com o servidor…'
            : type === 'entrada'
            ? 'Confirmar entrada'
            : type === 'saida'
            ? 'Confirmar saída'
            : 'Confirmar transferência'}
        </button>
      </form>
    </div>
  );
};
