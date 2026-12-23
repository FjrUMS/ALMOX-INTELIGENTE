import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  MapPin,
  QrCode,
  ArrowUpDown,
  Edit3,
  AlertCircle,
  CheckCircle2,
  Package,
} from 'lucide-react';
import {
  Company,
  MapElement,
  Material,
  RolePermissions,
  SUGGESTED_UNITS,
  computeCriticality,
  formatLocation,
  formatQuantity,
  formatTimestamp,
  parseStockQuantityInput,
} from '../types/almox';
import { createMaterialWithUniqueCode, updateMaterialRecord } from '../lib/almoxService';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import { MobileFullscreenModal } from './MobileFullscreenModal';

interface MaterialsViewProps {
  company: Company;
  materials: Material[];
  mapElements: MapElement[];
  permissions: RolePermissions;
  actorUid: string;
  actorName: string;
  onLocateOnMap: (material: Material) => void;
  onOpenMovement: (material: Material) => void;
  onOpenQR: (material: Material) => void;
  initialEditMaterialId?: string | null;
  focusAddressOnEdit?: boolean;
  onClearInitialEdit?: () => void;
}

export const MaterialsView: React.FC<MaterialsViewProps> = ({
  company,
  materials,
  mapElements,
  permissions,
  actorUid,
  actorName,
  onLocateOnMap,
  onOpenMovement,
  onOpenQR,
  initialEditMaterialId,
  focusAddressOnEdit = false,
  onClearInitialEdit,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Todas');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Material | null>(null);
  const [toast, setToast] = useState('');

  // Form fields
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Manutenção');
  const [unit, setUnit] = useState('un');
  const [allowDecimal, setAllowDecimal] = useState(false);
  const [initialQuantity, setInitialQuantity] = useState('0');
  const [minQuantity, setMinQuantity] = useState('5');
  const [aisle, setAisle] = useState('');
  const [rack, setRack] = useState('');
  const [shelf, setShelf] = useState('');
  const [position, setPosition] = useState('');
  const [mapElementId, setMapElementId] = useState('');
  const [responsibleName, setResponsibleName] = useState(actorName);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const addressSectionRef = useRef<HTMLDivElement | null>(null);
  const aisleInputRef = useRef<HTMLInputElement | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>(['Todas']);
    materials.forEach((m) => {
      if (m.category) set.add(m.category);
    });
    return Array.from(set);
  }, [materials]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (categoryFilter !== 'Todas' && m.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        (m.description || '').toLowerCase().includes(q) ||
        (m.aisle || '').toLowerCase().includes(q)
      );
    });
  }, [materials, search, categoryFilter]);

  const openCreateModal = () => {
    setEditing(null);
    setName('');
    setCode('');
    setDescription('');
    setCategory('Manutenção');
    setUnit('un');
    setAllowDecimal(false);
    setInitialQuantity('0');
    setMinQuantity('5');
    setAisle('');
    setRack('');
    setShelf('');
    setPosition('');
    setMapElementId('');
    setResponsibleName(actorName);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (mat: Material) => {
    setEditing(mat);
    setName(mat.name);
    setCode(mat.code);
    setDescription(mat.description || '');
    setCategory(mat.category || 'Geral');
    setUnit(mat.unit);
    setAllowDecimal(Boolean(mat.allowDecimal));
    setInitialQuantity(String(mat.quantity));
    setMinQuantity(String(mat.minQuantity));
    setAisle(mat.aisle || '');
    setRack(mat.rack || '');
    setShelf(mat.shelf || '');
    setPosition(mat.position || '');
    setMapElementId(mat.mapElementId || '');
    setResponsibleName(mat.responsibleName || actorName);
    setFormError('');
    setModalOpen(true);
  };

  useEffect(() => {
    if (!initialEditMaterialId || !permissions.canManageMaterials) return;
    const mat = materials.find((m) => m.id === initialEditMaterialId);
    if (!mat) return;
    openEditModal(mat);
    onClearInitialEdit?.();
    if (focusAddressOnEdit) {
      window.setTimeout(() => {
        addressSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        aisleInputRef.current?.focus();
      }, 120);
    }
  }, [initialEditMaterialId, focusAddressOnEdit, permissions.canManageMaterials, materials, onClearInitialEdit]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim() || !unit.trim()) {
      setFormError('Nome, código personalizado e unidade de medida são obrigatórios.');
      return;
    }
    const minCheck = parseStockQuantityInput(minQuantity, {
      allowZero: true,
      allowDecimal,
      label: 'A quantidade mínima',
    });
    if (!minCheck.ok) {
      setFormError(minCheck.error);
      return;
    }
    const minQ = minCheck.value;

    let initQ = 0;
    if (!editing) {
      const initCheck = parseStockQuantityInput(initialQuantity, {
        allowZero: true,
        allowDecimal,
        label: 'A quantidade inicial',
      });
      if (!initCheck.ok) {
        setFormError(initCheck.error);
        return;
      }
      initQ = initCheck.value;
    }

    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        await updateMaterialRecord({
          companyId: company.id,
          actorUid,
          actorName,
          material: editing,
          updates: {
            name: name.trim(),
            code: code.trim(),
            description: description.trim(),
            category: category.trim() || 'Geral',
            unit: unit.trim(),
            allowDecimal,
            minQuantity: minQ,
            aisle: aisle.trim(),
            rack: rack.trim(),
            shelf: shelf.trim(),
            position: position.trim(),
            mapElementId,
            responsibleName: responsibleName.trim() || actorName,
          },
        });
        setToast(`Material ${code.trim()} atualizado com sucesso.`);
      } else {
        await createMaterialWithUniqueCode({
          companyId: company.id,
          actorUid,
          actorName,
          name: name.trim(),
          code: code.trim(),
          description: description.trim(),
          category: category.trim() || 'Geral',
          unit: unit.trim(),
          allowDecimal,
          initialQuantity: initQ,
          minQuantity: minQ,
          aisle: aisle.trim(),
          rack: rack.trim(),
          shelf: shelf.trim(),
          position: position.trim(),
          mapElementId,
          responsibleName: responsibleName.trim() || actorName,
        });
        setToast(`Material ${code.trim()} cadastrado com QR Code exclusivo.`);
      }
      setModalOpen(false);
      setTimeout(() => setToast(''), 4000);
    } catch (err) {
      setFormError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: editing
            ? 'Você não tem permissão para editar materiais.'
            : 'Você não tem permissão para criar materiais.',
          fallbackMessage: editing
            ? 'Não foi possível atualizar o material. Tente novamente.'
            : 'Não foi possível cadastrar o material. Tente novamente.',
        })
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F2F4F7]">Cadastro de Materiais</h2>
          <p className="text-xs text-[#8C95A6] mt-0.5 tabular-nums">
            {materials.length} itens cadastrados · Códigos únicos por empresa
          </p>
        </div>
        {permissions.canManageMaterials && (
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#C9A45C] text-[#090B0E] text-sm font-semibold hover:bg-[#DDBB73] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Novo material
          </button>
        )}
      </div>

      {toast && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs text-[#86EFAC]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Search and Category Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#8C95A6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, código, descrição ou corredor…"
            className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-lg bg-[#12151B] border border-[#242934] text-sm text-[#F2F4F7] placeholder:text-[#5C6475] focus:border-[#C9A45C] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#12151B] border border-[#242934] rounded-lg overflow-x-auto">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-[#C9A45C] text-[#090B0E]'
                  : 'text-[#8C95A6] hover:text-[#F2F4F7]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="bg-[#12151B] border border-[#242934] rounded-xl p-12 text-center">
          <Package className="w-9 h-9 text-[#C9A45C]/60 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-[#F2F4F7] mb-1">
            {materials.length === 0 ? 'Nenhum material cadastrado' : 'Nenhum resultado encontrado'}
          </h3>
          <p className="text-sm text-[#8C95A6] max-w-md mx-auto mb-5">
            {materials.length === 0
              ? 'Cadastre seus primeiros materiais com código personalizado, unidade de medida e endereço no almoxarifado.'
              : 'Ajuste os termos de pesquisa ou filtro de categoria.'}
          </p>
          {materials.length === 0 && permissions.canManageMaterials && (
            <button
              type="button"
              onClick={openCreateModal}
              className="px-5 py-2.5 rounded-lg bg-[#C9A45C] text-[#090B0E] text-sm font-semibold hover:bg-[#DDBB73] cursor-pointer"
            >
              Cadastrar primeiro material
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          <div className="hidden md:block bg-[#12151B] border border-[#242934] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#242934] bg-[#0D1015] text-[12px] font-medium text-[#8C95A6]">
                    <th className="py-3 px-4">Código</th>
                    <th className="py-3 px-4">Material</th>
                    <th className="py-3 px-4">Categoria</th>
                    <th className="py-3 px-4">Localização</th>
                    <th className="py-3 px-4 text-right">Estoque atual</th>
                    <th className="py-3 px-4 text-right">Mínimo</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E232E] text-sm">
                  {filtered.map((mat) => {
                    const crit = computeCriticality(mat.quantity, mat.minQuantity);
                    return (
                      <tr key={mat.id} className="hover:bg-[#181C24]/60 transition-colors">
                        <td className="py-3 px-4 font-mono text-xs text-[#DDBB73] whitespace-nowrap">
                          {mat.code}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#F2F4F7]">{mat.name}</p>
                          <p className="text-xs text-[#8C95A6] truncate max-w-xs">
                            {mat.responsibleName} · {formatTimestamp(mat.createdAt)}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#8C95A6]">{mat.category}</td>
                        <td className="py-3 px-4 text-xs text-[#C3C9D4]">{formatLocation(mat)}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          <span
                            className={
                              crit === 'Zerado'
                                ? 'text-[#EF4444] font-semibold'
                                : crit === 'Crítico' || crit === 'Baixo'
                                ? 'text-[#E5A93C] font-semibold'
                                : 'text-[#F2F4F7]'
                            }
                          >
                            {formatQuantity(mat.quantity, mat.unit)}
                          </span>
                          {crit && (
                            <span className="block text-[11px] font-sans text-[#E5A93C]">
                              {crit}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-[#8C95A6] tabular-nums whitespace-nowrap">
                          {formatQuantity(mat.minQuantity, mat.unit)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1">
                            {permissions.canViewMap && (
                              <button
                                type="button"
                                onClick={() => onLocateOnMap(mat)}
                                className="p-2 rounded-md text-[#8C95A6] hover:text-[#C9A45C] hover:bg-[#181C24] cursor-pointer"
                                title="Ver no mapa"
                              >
                                <MapPin className="w-4 h-4" />
                              </button>
                            )}
                            {(permissions.canMoveStock || permissions.canDirectWithdraw) && (
                              <button
                                type="button"
                                onClick={() => onOpenMovement(mat)}
                                className="p-2 rounded-md text-[#8C95A6] hover:text-[#C9A45C] hover:bg-[#181C24] cursor-pointer"
                                title="Entrada / Saída"
                              >
                                <ArrowUpDown className="w-4 h-4" />
                              </button>
                            )}
                            {permissions.canViewQRCodes && (
                              <button
                                type="button"
                                onClick={() => onOpenQR(mat)}
                                className="p-2 rounded-md text-[#8C95A6] hover:text-[#DDBB73] hover:bg-[#181C24] cursor-pointer"
                                title="QR Code"
                              >
                                <QrCode className="w-4 h-4" />
                              </button>
                            )}
                            {permissions.canManageMaterials && (
                              <button
                                type="button"
                                onClick={() => openEditModal(mat)}
                                className="p-2 rounded-md text-[#8C95A6] hover:text-[#F2F4F7] hover:bg-[#181C24] cursor-pointer"
                                title="Editar"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Touch Card List */}
          <div className="md:hidden space-y-3">
            {filtered.map((mat) => {
              const crit = computeCriticality(mat.quantity, mat.minQuantity);
              return (
                <div
                  key={mat.id}
                  className="bg-[#12151B] border border-[#242934] rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-[#DDBB73]">{mat.code}</p>
                      <h3 className="text-sm font-semibold text-[#F2F4F7] mt-0.5">{mat.name}</h3>
                      <p className="text-xs text-[#8C95A6] mt-0.5">
                        {mat.category} · {formatLocation(mat)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`text-sm font-mono font-semibold tabular-nums ${
                          crit === 'Zerado'
                            ? 'text-[#EF4444]'
                            : crit
                            ? 'text-[#E5A93C]'
                            : 'text-[#F2F4F7]'
                        }`}
                      >
                        {formatQuantity(mat.quantity, mat.unit)}
                      </p>
                      <p className="text-[11px] text-[#8C95A6] font-mono tabular-nums">
                        mín. {mat.minQuantity}
                      </p>
                    </div>
                  </div>
                  {(permissions.canViewMap ||
                    permissions.canMoveStock ||
                    permissions.canDirectWithdraw ||
                    permissions.canViewQRCodes ||
                    permissions.canManageMaterials) && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#1E232E]">
                      {permissions.canViewMap && (
                        <button
                          type="button"
                          onClick={() => onLocateOnMap(mat)}
                          className="flex-1 min-w-[70px] min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#181C24] text-xs font-medium text-[#F2F4F7] cursor-pointer"
                        >
                          <MapPin className="w-3.5 h-3.5 text-[#C9A45C]" />
                          Mapa
                        </button>
                      )}
                      {(permissions.canMoveStock || permissions.canDirectWithdraw) && (
                        <button
                          type="button"
                          onClick={() => onOpenMovement(mat)}
                          className="flex-1 min-w-[70px] min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#181C24] text-xs font-medium text-[#F2F4F7] cursor-pointer"
                        >
                          <ArrowUpDown className="w-3.5 h-3.5 text-[#C9A45C]" />
                          Mover
                        </button>
                      )}
                      {permissions.canViewQRCodes && (
                        <button
                          type="button"
                          onClick={() => onOpenQR(mat)}
                          className="flex-1 min-w-[60px] min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#181C24] text-xs font-medium text-[#DDBB73] cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          QR
                        </button>
                      )}
                      {permissions.canManageMaterials && (
                        <button
                          type="button"
                          onClick={() => openEditModal(mat)}
                          className="flex-1 min-w-[72px] min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#181C24] text-xs font-medium text-[#F2F4F7] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#C9A45C]" />
                          Editar
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Create & Edit Material Modal (fullscreen on mobile, centered on desktop) */}
      <MobileFullscreenModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Editar material · ${editing.code}` : 'Cadastrar novo material'}
        formId="material-form"
        onSubmit={handleSubmit}
        maxWidthClass="sm:max-w-2xl"
        maxHeightClass="sm:max-h-[92vh]"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="flex-1 sm:flex-none min-h-[46px] sm:min-h-0 px-4 py-2.5 rounded-lg bg-[#181C24] border border-[#242934] text-sm font-medium text-[#F2F4F7] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="material-form"
              disabled={saving}
              className="flex-1 sm:flex-none min-h-[46px] sm:min-h-0 px-6 py-2.5 rounded-lg bg-[#C9A45C] text-[#090B0E] text-sm font-semibold hover:bg-[#DDBB73] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Salvando…' : editing ? 'Salvar alterações' : 'Cadastrar material'}
            </button>
          </>
        }
      >
        {formError && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
              Nome do material *
            </label>
            <input
              type="text"
              required
              maxLength={140}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Rolamento rígido de esferas 6205"
              className="w-full min-h-[46px] sm:min-h-[42px] px-3.5 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
              Código personalizado *
            </label>
            <input
              type="text"
              required
              maxLength={48}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="ROL-6205"
              className="w-full min-h-[46px] sm:min-h-[42px] px-3.5 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm font-mono uppercase text-[#DDBB73] focus:border-[#C9A45C] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
            Descrição técnica
          </label>
          <textarea
            rows={editing ? 2 : 3}
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Especificações, marca, aplicação ou norma."
            className="w-full px-3.5 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
              Categoria *
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Elétrica, Mecânica..."
              className="w-full min-h-[46px] sm:min-h-[42px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
              Unidade de medida *
            </label>
            <input
              type="text"
              required
              list="unit-suggestions"
              maxLength={32}
              value={unit}
              onChange={(e) => {
                const val = e.target.value;
                setUnit(val);
                const found = SUGGESTED_UNITS.find((u) => u.label.toLowerCase() === val.toLowerCase());
                if (found) setAllowDecimal(found.allowDecimal);
              }}
              placeholder="un, m, kg, L, cx..."
              className="w-full min-h-[46px] sm:min-h-[42px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm font-mono text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
            />
            <datalist id="unit-suggestions">
              {SUGGESTED_UNITS.map((u) => (
                <option key={u.label} value={u.label}>
                  {u.full}
                </option>
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
              {editing ? 'Saldo atual (mova em Entradas/Saídas)' : 'Qtd. inicial *'}
            </label>
            <input
              type="number"
              required={!editing}
              step={allowDecimal ? '0.001' : '1'}
              min="0"
              disabled={Boolean(editing)}
              value={initialQuantity}
              onChange={(e) => setInitialQuantity(e.target.value)}
              className="w-full min-h-[46px] sm:min-h-[42px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm font-mono text-[#F2F4F7] disabled:opacity-50 focus:border-[#C9A45C] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
              Qtd. mínima *
            </label>
            <input
              type="number"
              step={allowDecimal ? '0.001' : '1'}
              min="0"
              required
              value={minQuantity}
              onChange={(e) => setMinQuantity(e.target.value)}
              className="w-full min-h-[46px] sm:min-h-[42px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm font-mono text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2.5 text-xs text-[#C3C9D4] cursor-pointer py-1">
          <input
            type="checkbox"
            checked={allowDecimal}
            onChange={(e) => setAllowDecimal(e.target.checked)}
            className="accent-[#C9A45C] w-4 h-4 shrink-0"
          />
          Permitir quantidades decimais (ex.: 2,5 m ou 1,75 kg)
        </label>

        <div ref={addressSectionRef} className="pt-4 border-t border-[#242934] space-y-4">
          <p className="text-xs font-semibold text-[#C9A45C]">Endereço físico no almoxarifado</p>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 sm:gap-3">
            <div>
              <label className="block text-xs sm:text-[11px] text-[#8C95A6] mb-1.5 sm:mb-1">Corredor</label>
              <input
                ref={aisleInputRef}
                type="text"
                maxLength={48}
                value={aisle}
                onChange={(e) => setAisle(e.target.value)}
                placeholder="A"
                className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs sm:text-[11px] text-[#8C95A6] mb-1.5 sm:mb-1">Estante</label>
              <input
                type="text"
                maxLength={48}
                value={rack}
                onChange={(e) => setRack(e.target.value)}
                placeholder="A1"
                className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs sm:text-[11px] text-[#8C95A6] mb-1.5 sm:mb-1">Prateleira</label>
              <input
                type="text"
                maxLength={48}
                value={shelf}
                onChange={(e) => setShelf(e.target.value)}
                placeholder="P2"
                className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs sm:text-[11px] text-[#8C95A6] mb-1.5 sm:mb-1">Posição</label>
              <input
                type="text"
                maxLength={48}
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder="04"
                className="w-full min-h-[46px] sm:min-h-[40px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs sm:text-[11px] text-[#8C95A6] mb-1.5 sm:mb-1">
                Bloco vinculado no mapa
              </label>
              <select
                value={mapElementId}
                onChange={(e) => setMapElementId(e.target.value)}
                className="w-full min-h-[46px] sm:min-h-[42px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
              >
                <option value="">Sem vínculo específico</option>
                {mapElements
                  .filter((el) => el.type !== 'obstacle')
                  .map((el) => (
                    <option key={el.id} value={el.id}>
                      {el.label} {el.code ? `(${el.code})` : ''}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs sm:text-[11px] text-[#8C95A6] mb-1.5 sm:mb-1">Responsável</label>
              <input
                type="text"
                maxLength={120}
                value={responsibleName}
                onChange={(e) => setResponsibleName(e.target.value)}
                className="w-full min-h-[46px] sm:min-h-[42px] px-3.5 sm:px-3 py-2.5 sm:py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-base sm:text-sm text-[#F2F4F7] focus:border-[#C9A45C] focus:outline-none"
              />
            </div>
          </div>
        </div>
      </MobileFullscreenModal>
    </div>
  );
};
