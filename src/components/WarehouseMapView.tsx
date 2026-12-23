import React, { useMemo, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Plus,
  Trash2,
  Navigation,
  Search,
  Edit3,
  Check,
  Package,
  LayoutGrid,
  X,
  Move,
  ArrowRightLeft,
  Layers,
  Maximize2,
  ArrowUp,
  ArrowDown,
  CheckCircle2,
} from 'lucide-react';
import {
  Company,
  DEFAULT_MAP_FLOORS,
  MapElement,
  MapElementType,
  MapFloor,
  Material,
  RolePermissions,
  formatLocation,
  formatQuantity,
  makeSafeId,
} from '../types/almox';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  assignMaterialToMapElement,
  createStarterWarehouseMap,
  removeMapElement,
  saveMapElement,
  updateCompanySettings,
  updateMapElementFields,
} from '../lib/almoxService';
import { computeWarehouseRouteWithStatus } from '../lib/pathfinding';

interface WarehouseMapViewProps {
  company: Company;
  elements: MapElement[];
  materials: Material[];
  permissions: RolePermissions;
  isAdmin: boolean;
  actorUid: string;
  actorName: string;
  onSelectMaterialForAction: (material: Material, action: 'movimentar' | 'qr' | 'editar') => void;
  highlightedMaterialId?: string | null;
  onClearHighlight?: () => void;
}

const ELEMENT_PRESETS: Array<{
  key: string;
  type: MapElementType;
  label: string;
  defaultW: number;
  defaultH: number;
  color: string;
}> = [
  { key: 'aisle', type: 'aisle', label: 'Corredor', defaultW: 120, defaultH: 480, color: '#C9A45C' },
  { key: 'rack', type: 'rack', label: 'Estante', defaultW: 96, defaultH: 140, color: '#2C3340' },
  { key: 'shelf', type: 'shelf', label: 'Prateleira', defaultW: 84, defaultH: 46, color: '#475569' },
  { key: 'position', type: 'position', label: 'Posição', defaultW: 44, defaultH: 44, color: '#C9A45C' },
  { key: 'wall-h', type: 'wall', label: 'Muro Horiz.', defaultW: 260, defaultH: 18, color: '#6B7280' },
  { key: 'wall-v', type: 'wall', label: 'Muro Vert.', defaultW: 18, defaultH: 220, color: '#6B7280' },
  { key: 'receiving', type: 'receiving', label: 'Recebimento', defaultW: 200, defaultH: 110, color: '#3B82F6' },
  { key: 'shipping', type: 'shipping', label: 'Expedição', defaultW: 200, defaultH: 110, color: '#8B5CF6' },
  { key: 'storage', type: 'storage', label: 'Armazenagem', defaultW: 190, defaultH: 180, color: '#374151' },
  { key: 'obstacle', type: 'obstacle', label: 'Obstáculo', defaultW: 80, defaultH: 80, color: '#EF4444' },
  { key: 'entrance', type: 'entrance', label: 'Entrada', defaultW: 70, defaultH: 90, color: '#22C55E' },
];

const QUICK_FLOOR_PRESETS = [
  'Subsolo 2',
  'Subsolo 1',
  'Térreo',
  '1º Andar',
  '2º Andar',
  '3º Andar',
];

const MAP_SIZE_PRESETS = [
  { label: 'Compacto', w: 900, h: 540 },
  { label: 'Padrão', w: 1200, h: 720 },
  { label: 'Grande', w: 1800, h: 1080 },
  { label: 'Amplo', w: 2400, h: 1400 },
];

export const WarehouseMapView: React.FC<WarehouseMapViewProps> = ({
  company,
  elements,
  materials,
  permissions,
  isAdmin,
  actorUid,
  actorName,
  onSelectMaterialForAction,
  highlightedMaterialId,
  onClearHighlight,
}) => {
  const floors: MapFloor[] = useMemo(() => {
    const raw = Array.isArray(company.mapFloors) && company.mapFloors.length > 0
      ? company.mapFloors
      : DEFAULT_MAP_FLOORS;
    return [...raw].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [company.mapFloors]);

  const [mapViewTab, setMapViewTab] = useState<'planta' | 'camadas'>('planta');
  const [activeFloorId, setActiveFloorId] = useState<string>(floors[0]?.id || 'terreo');

  // Keep activeFloorId valid if floors are updated/deleted
  React.useEffect(() => {
    if (!floors.some((f) => f.id === activeFloorId)) {
      setActiveFloorId(floors[0]?.id || 'terreo');
    }
  }, [floors, activeFloorId]);

  const [localMapSize, setLocalMapSize] = useState<{ w: number; h: number } | null>(null);
  const mapWidth = localMapSize?.w ?? company.mapWidth ?? 1200;
  const mapHeight = localMapSize?.h ?? company.mapHeight ?? 720;

  // Admin map-area resize inputs (in Camadas e área tab)
  const [draftWidth, setDraftWidth] = useState(String(company.mapWidth || 1200));
  const [draftHeight, setDraftHeight] = useState(String(company.mapHeight || 720));
  const [savingArea, setSavingArea] = useState(false);
  const [areaFeedback, setAreaFeedback] = useState('');

  // Admin floor management inputs
  const [newFloorName, setNewFloorName] = useState('');
  const [savingFloors, setSavingFloors] = useState(false);

  React.useEffect(() => {
    setDraftWidth(String(company.mapWidth || 1200));
    setDraftHeight(String(company.mapHeight || 720));
  }, [company.mapWidth, company.mapHeight]);

  const [editMode, setEditMode] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [routeTargetId, setRouteTargetId] = useState<string | null>(null);
  const [busyMessage, setBusyMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [draggingMatId, setDraggingMatId] = useState<string | null>(null);
  const [dropTargetElId, setDropTargetElId] = useState<string | null>(null);
  const [traySearch, setTraySearch] = useState('');
  const lastCenteredHighlightRef = useRef<string | null>(null);

  // Local drag state for smooth 60fps dragging/resizing without writing on pointermove
  const [dragState, setDragState] = useState<{
    id: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    curX: number;
    curY: number;
    curW: number;
    curH: number;
  } | null>(null);

  const [canvasResizeDrag, setCanvasResizeDrag] = useState<{
    startX: number;
    startY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const [panDrag, setPanDrag] = useState<{
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  const floorElements = useMemo(
    () => elements.filter((el) => (el.floorId || 'terreo') === activeFloorId),
    [elements, activeFloorId]
  );

  // Auto-switch floor, select, zoom, and center viewport ONCE per highlighted material change
  React.useEffect(() => {
    if (!highlightedMaterialId) {
      lastCenteredHighlightRef.current = null;
      return;
    }
    if (lastCenteredHighlightRef.current === highlightedMaterialId) return;
    const mat = materials.find((m) => m.id === highlightedMaterialId);
    if (!mat) return;
    const target =
      elements.find((e) => e.id === mat.mapElementId) ||
      elements.find(
        (e) =>
          (e.code && mat.rack && e.code.toLowerCase() === mat.rack.toLowerCase()) ||
          (e.aisleName && mat.aisle && e.aisleName.toLowerCase() === mat.aisle.toLowerCase())
      );
    if (target) {
      lastCenteredHighlightRef.current = highlightedMaterialId;
      const targetFloor = target.floorId || 'terreo';
      if (floors.some((f) => f.id === targetFloor)) {
        setActiveFloorId(targetFloor);
      }
      setSelectedElementId(target.id);

      const targetZoom = 1.2;
      setZoom(targetZoom);
      const centerTimer = window.setTimeout(() => {
        const svgEl = svgRef.current;
        if (!svgEl) return;
        const rect = svgEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const scaleX = rect.width / (mapWidth || 1200);
        const scaleY = rect.height / (mapHeight || 720);
        const fitScale = Math.min(scaleX, scaleY);
        const elCenterX = target.x + target.width / 2;
        const elCenterY = target.y + target.height / 2;
        const dx = ((mapWidth || 1200) / 2 - elCenterX) * fitScale * targetZoom;
        const dy = ((mapHeight || 720) / 2 - elCenterY) * fitScale * targetZoom;
        setPan({ x: dx, y: dy });
      }, 80);
      return () => window.clearTimeout(centerTimer);
    }
  }, [highlightedMaterialId, materials, elements, floors, mapWidth, mapHeight]);

  const selectedElement = useMemo(
    () => floorElements.find((e) => e.id === selectedElementId) || null,
    [floorElements, selectedElementId]
  );

  const highlightedMaterial = useMemo(
    () => materials.find((m) => m.id === highlightedMaterialId) || null,
    [materials, highlightedMaterialId]
  );

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return materials
      .filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.code.toLowerCase().includes(q) ||
          (m.aisle || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [materials, searchQuery]);

  const effectiveElements = useMemo(() => {
    if (!dragState) return floorElements;
    return floorElements.map((el) =>
      el.id === dragState.id
        ? { ...el, x: dragState.curX, y: dragState.curY, width: dragState.curW, height: dragState.curH }
        : el
    );
  }, [floorElements, dragState]);

  const materialsByElement = useMemo(() => {
    const map: Record<string, Material[]> = {};
    for (const m of materials) {
      let targetId = m.mapElementId;
      if (!targetId && m.aisle) {
        const match = floorElements.find(
          (e) =>
            (e.aisleName && e.aisleName.toLowerCase() === m.aisle!.toLowerCase()) ||
            (e.code && e.code.toLowerCase() === (m.rack || m.aisle || '').toLowerCase())
        );
        if (match) targetId = match.id;
      }
      if (targetId) {
        if (!map[targetId]) map[targetId] = [];
        map[targetId].push(m);
      }
    }
    return map;
  }, [materials, floorElements]);

  const activeTargetId = useMemo(() => {
    if (routeTargetId && floorElements.some((e) => e.id === routeTargetId)) return routeTargetId;
    if (highlightedMaterial) {
      if (
        highlightedMaterial.mapElementId &&
        floorElements.some((e) => e.id === highlightedMaterial.mapElementId)
      ) {
        return highlightedMaterial.mapElementId;
      }
      const match = floorElements.find(
        (e) =>
          (e.code && e.code.toLowerCase() === (highlightedMaterial.rack || '').toLowerCase()) ||
          (e.aisleName && e.aisleName.toLowerCase() === (highlightedMaterial.aisle || '').toLowerCase())
      );
      return match?.id || null;
    }
    return null;
  }, [routeTargetId, highlightedMaterial, floorElements]);

  const routeResult = useMemo(() => {
    if (!activeTargetId) return { points: [] as Array<{ x: number; y: number }>, unreachable: false };
    const target = effectiveElements.find((e) => e.id === activeTargetId);
    if (!target) return { points: [] as Array<{ x: number; y: number }>, unreachable: false };
    return computeWarehouseRouteWithStatus(effectiveElements, target, mapWidth, mapHeight);
  }, [activeTargetId, effectiveElements, mapWidth, mapHeight]);
  const routePoints = routeResult.points;
  const routeUnreachable = routeResult.unreachable;

  const svgRef = useRef<SVGSVGElement | null>(null);

  const clientToSvg = (clientX: number, clientY: number) => {
    if (!svgRef.current) return { x: 0, y: 0 };
    const rect = svgRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    return {
      x: ((clientX - rect.left) / rect.width) * mapWidth,
      y: ((clientY - rect.top) / rect.height) * mapHeight,
    };
  };

  const handleElementPointerDown = (
    e: React.PointerEvent,
    el: MapElement,
    mode: 'move' | 'resize'
  ) => {
    e.stopPropagation();
    setSelectedElementId(el.id);
    if (!editMode || !permissions.canEditMap) {
      return;
    }
    const pt = clientToSvg(e.clientX, e.clientY);
    setDragState({
      id: el.id,
      mode,
      startX: pt.x,
      startY: pt.y,
      origX: el.x,
      origY: el.y,
      origW: el.width,
      origH: el.height,
      curX: el.x,
      curY: el.y,
      curW: el.width,
      curH: el.height,
    });
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    if (canvasResizeDrag && canManageLayers) {
      const dx = (e.clientX - canvasResizeDrag.startX) / zoom;
      const dy = (e.clientY - canvasResizeDrag.startY) / zoom;
      const snap = (v: number) => Math.round(v / 20) * 20;
      const nextW = Math.max(600, Math.min(6000, snap(canvasResizeDrag.origW + dx)));
      const nextH = Math.max(400, Math.min(4000, snap(canvasResizeDrag.origH + dy)));
      setLocalMapSize({ w: nextW, h: nextH });
      return;
    }
    if (dragState) {
      const pt = clientToSvg(e.clientX, e.clientY);
      const dx = pt.x - dragState.startX;
      const dy = pt.y - dragState.startY;
      const snap = (v: number) => Math.round(v / 10) * 10;
      if (dragState.mode === 'move') {
        setDragState({
          ...dragState,
          curX: Math.max(0, Math.min(Math.max(0, mapWidth - dragState.origW), snap(dragState.origX + dx))),
          curY: Math.max(0, Math.min(Math.max(0, mapHeight - dragState.origH), snap(dragState.origY + dy))),
        });
      } else {
        setDragState({
          ...dragState,
          curW: Math.max(8, Math.min(Math.max(8, mapWidth - dragState.origX), snap(dragState.origW + dx))),
          curH: Math.max(8, Math.min(Math.max(8, mapHeight - dragState.origY), snap(dragState.origH + dy))),
        });
      }
      return;
    }
    if (panDrag) {
      setPan({
        x: panDrag.origPanX + (e.clientX - panDrag.startX),
        y: panDrag.origPanY + (e.clientY - panDrag.startY),
      });
    }
  };

  const handleCanvasPointerUp = async () => {
    if (canvasResizeDrag) {
      setCanvasResizeDrag(null);
      if (localMapSize && canManageLayers) {
        const finalSize = localMapSize;
        try {
          await updateCompanySettings(company.id, {
            mapWidth: finalSize.w,
            mapHeight: finalSize.h,
          });
          setDraftWidth(String(finalSize.w));
          setDraftHeight(String(finalSize.h));
        } catch (err) {
          setErrorMsg(
            formatFirestoreErrorMessage(err, {
              permissionMessage: 'Você não tem permissão para redimensionar a área do mapa.',
              fallbackMessage: 'Erro ao redimensionar a área do mapa.',
            })
          );
        } finally {
          setLocalMapSize(null);
        }
      }
      return;
    }
    if (dragState) {
      const finished = dragState;
      setDragState(null);
      if (
        finished.curX !== finished.origX ||
        finished.curY !== finished.origY ||
        finished.curW !== finished.origW ||
        finished.curH !== finished.origH
      ) {
        try {
          await updateMapElementFields(company.id, finished.id, {
            x: finished.curX,
            y: finished.curY,
            width: finished.curW,
            height: finished.curH,
          });
        } catch (err) {
          setErrorMsg(
            formatFirestoreErrorMessage(err, {
              permissionMessage: 'Você não tem permissão para editar elementos do mapa.',
              fallbackMessage: 'Erro ao salvar posição.',
            })
          );
        }
      }
    }
    if (panDrag) setPanDrag(null);
  };

  const handleAddElement = async (preset: (typeof ELEMENT_PRESETS)[number]) => {
    setErrorMsg('');
    const count = floorElements.filter((e) => e.type === preset.type).length + 1;
    const prefix = preset.type === 'aisle' ? company.aislePrefix || 'Corredor' : preset.type === 'wall' ? 'Muro' : preset.label;
    const code = `${preset.type.slice(0, 3).toUpperCase()}-${count}`;
    const newEl: Omit<MapElement, 'updatedAt'> = {
      id: makeSafeId('el'),
      companyId: company.id,
      floorId: activeFloorId,
      type: preset.type,
      label: `${prefix} ${count}`,
      code,
      x: Math.min(Math.max(20, mapWidth - preset.defaultW - 20), 80 + ((count * 35) % 420)),
      y: Math.min(Math.max(20, mapHeight - preset.defaultH - 20), 80 + ((count * 35) % 240)),
      width: preset.defaultW,
      height: preset.defaultH,
      color: preset.color,
      aisleName: preset.type === 'aisle' ? `${count}` : '',
      shelvesCount: preset.type === 'rack' ? 4 : 0,
      positionsCount: preset.type === 'rack' ? 8 : 0,
    };
    try {
      await saveMapElement(company.id, newEl);
      setSelectedElementId(newEl.id);
    } catch (err) {
      setErrorMsg(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para adicionar elementos ao mapa.',
          fallbackMessage: 'Erro ao adicionar elemento.',
        })
      );
    }
  };

  const handleCreateStarterLayout = async () => {
    setBusyMessage('Gerando layout base…');
    setErrorMsg('');
    try {
      await createStarterWarehouseMap(company.id, company.aislePrefix || 'Corredor', activeFloorId);
    } catch (err) {
      setErrorMsg(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para gerar o layout inicial do mapa.',
          fallbackMessage: 'Erro ao gerar layout inicial.',
        })
      );
    } finally {
      setBusyMessage('');
    }
  };

  const handleSaveMapArea = async (w: number, h: number) => {
    if (!canManageLayers) return;
    const nextW = Math.max(600, Math.min(6000, Math.round(w)));
    const nextH = Math.max(400, Math.min(4000, Math.round(h)));
    setSavingArea(true);
    setErrorMsg('');
    setAreaFeedback('');
    try {
      await updateCompanySettings(company.id, { mapWidth: nextW, mapHeight: nextH });
      setDraftWidth(String(nextW));
      setDraftHeight(String(nextH));
      setAreaFeedback(`Área do mapa atualizada para ${nextW} × ${nextH} px.`);
      setTimeout(() => setAreaFeedback(''), 3500);
    } catch (err) {
      setErrorMsg(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para alterar as dimensões do mapa.',
          fallbackMessage: 'Erro ao salvar dimensões da área.',
        })
      );
    } finally {
      setSavingArea(false);
    }
  };

  const persistFloors = async (nextFloors: MapFloor[], msg: string) => {
    if (!canManageLayers) return;
    setSavingFloors(true);
    setErrorMsg('');
    setAreaFeedback('');
    try {
      const normalized = nextFloors.slice(0, 30).map((f, idx) => ({
        id: f.id,
        name: f.name.trim().slice(0, 60) || `Camada ${idx + 1}`,
        order: idx,
      }));
      await updateCompanySettings(company.id, { mapFloors: normalized });
      setAreaFeedback(msg);
      setTimeout(() => setAreaFeedback(''), 3500);
    } catch (err) {
      setErrorMsg(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para alterar as camadas do mapa.',
          fallbackMessage: 'Erro ao salvar camadas.',
        })
      );
    } finally {
      setSavingFloors(false);
    }
  };

  const handleAddFloor = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (floors.length >= 30) {
      setErrorMsg('Limite máximo de 30 camadas atingido.');
      return;
    }
    if (floors.some((f) => f.name.toLowerCase() === trimmed.toLowerCase())) {
      setErrorMsg(`A camada "${trimmed}" já existe.`);
      return;
    }
    const newFloor: MapFloor = {
      id: makeSafeId('flr'),
      name: trimmed.slice(0, 60),
      order: floors.length,
    };
    await persistFloors([...floors, newFloor], `Camada "${newFloor.name}" criada.`);
    setNewFloorName('');
  };

  const handleMoveFloor = async (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= floors.length) return;
    const copy = [...floors];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    await persistFloors(copy, 'Ordem das camadas atualizada.');
  };

  const handleDeleteFloor = async (floor: MapFloor) => {
    if (floors.length <= 1) {
      setErrorMsg('É necessário manter pelo menos uma camada no mapa.');
      return;
    }
    const countOnFloor = elements.filter((e) => (e.floorId || 'terreo') === floor.id).length;
    if (countOnFloor > 0) {
      setErrorMsg(
        `A camada "${floor.name}" possui ${countOnFloor} blocos. Remova ou transfira os blocos antes de excluir a camada.`
      );
      return;
    }
    const next = floors.filter((f) => f.id !== floor.id);
    if (activeFloorId === floor.id) {
      setActiveFloorId(next[0].id);
    }
    await persistFloors(next, `Camada "${floor.name}" removida.`);
  };

  const handleMaterialDropOnElement = async (targetEl: MapElement, materialId: string) => {
    const mat = materials.find((m) => m.id === materialId);
    if (!mat) return;
    setErrorMsg('');
    setBusyMessage(`Movendo ${mat.code} para ${targetEl.label}…`);
    try {
      await assignMaterialToMapElement({
        companyId: company.id,
        actorUid,
        actorName,
        material: mat,
        element: targetEl,
      });
      setSelectedElementId(targetEl.id);
    } catch (err) {
      setErrorMsg(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para vincular materiais no mapa.',
          fallbackMessage: 'Erro ao vincular material no mapa.',
        })
      );
    } finally {
      setBusyMessage('');
      setDraggingMatId(null);
      setDropTargetElId(null);
    }
  };

  const locateMaterial = (mat: Material) => {
    setSearchQuery('');
    const target =
      elements.find((e) => e.id === mat.mapElementId) ||
      elements.find(
        (e) =>
          (e.code && e.code.toLowerCase() === (mat.rack || '').toLowerCase()) ||
          (e.aisleName && e.aisleName.toLowerCase() === (mat.aisle || '').toLowerCase())
      );
    if (target) {
      const targetFloor = target.floorId || 'terreo';
      if (targetFloor !== activeFloorId && floors.some((f) => f.id === targetFloor)) {
        setActiveFloorId(targetFloor);
      }
      setMapViewTab('planta');
      setSelectedElementId(target.id);
      setRouteTargetId(target.id);
    } else {
      setErrorMsg(`O material ${mat.code} ainda não possui bloco vinculado no mapa.`);
    }
  };

  const sortedElements = useMemo(() => {
    const order: Record<MapElementType, number> = {
      aisle: 1,
      storage: 2,
      receiving: 3,
      shipping: 3,
      entrance: 3,
      rack: 4,
      shelf: 5,
      position: 6,
      obstacle: 7,
      wall: 8,
    };
    return [...effectiveElements].sort((a, b) => (order[a.type] || 5) - (order[b.type] || 5));
  }, [effectiveElements]);

  const canManageLayers = isAdmin || Boolean(permissions.canEditMap);

  const unmappedMaterials = useMemo(
    () => materials.filter((m) => !m.mapElementId && !m.aisle),
    [materials]
  );

  const trayMaterials = useMemo(() => {
    const base = unmappedMaterials.length > 0 ? unmappedMaterials : materials;
    const q = traySearch.trim().toLowerCase();
    if (!q) return base;
    return materials.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        (m.category || '').toLowerCase().includes(q)
    );
  }, [unmappedMaterials, materials, traySearch]);

  const activeFloorName = floors.find((f) => f.id === activeFloorId)?.name || 'Térreo';

  return (
    <div className="flex flex-col h-full min-h-[calc(100vh-110px)] gap-4">
      {/* Map Sub-tabs (Planta vs Camadas e área) */}
      {canManageLayers && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#12151B] border border-[#242934] rounded-lg">
            <button
              type="button"
              onClick={() => setMapViewTab('planta')}
              className={`px-4 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                mapViewTab === 'planta' ? 'bg-[#C9A45C] text-[#090B0E]' : 'text-[#8C95A6] hover:text-[#F2F4F7]'
              }`}
            >
              Planta do mapa
            </button>
            <button
              type="button"
              onClick={() => setMapViewTab('camadas')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                mapViewTab === 'camadas' ? 'bg-[#C9A45C] text-[#090B0E]' : 'text-[#8C95A6] hover:text-[#F2F4F7]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Camadas e área ({floors.length})
            </button>
          </div>

          {mapViewTab === 'planta' && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] text-[#8C95A6] mr-1">Camada:</span>
              {floors.map((f) => {
                const active = f.id === activeFloorId;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setActiveFloorId(f.id);
                      setSelectedElementId(null);
                      setRouteTargetId(null);
                    }}
                    className={`px-3 py-1 rounded-md text-xs font-medium border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#C9A45C]/15 border-[#C9A45C]/60 text-[#DDBB73]'
                        : 'bg-[#12151B] border-[#242934] text-[#8C95A6] hover:text-[#F2F4F7]'
                    }`}
                  >
                    {f.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Camadas e Área Manager */}
      {canManageLayers && mapViewTab === 'camadas' ? (
        <div className="space-y-5 max-w-4xl">
          {areaFeedback && (
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs text-[#86EFAC]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{areaFeedback}</span>
            </div>
          )}
          {errorMsg && (
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg('')} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Map Dimensions Card */}
          <section className="bg-[#12151B] border border-[#242934] rounded-xl p-5 space-y-4">
            <div className="pb-3 border-b border-[#242934]">
              <h3 className="text-base font-semibold text-[#F2F4F7] flex items-center gap-2">
                <Maximize2 className="w-4 h-4 text-[#C9A45C]" />
                Área livre do mapa (dimensões)
              </h3>
              <p className="text-xs text-[#8C95A6] mt-0.5">
                Defina o tamanho do espaço do almoxarifado livremente (600–6000 × 400–4000 px) ou arraste o canto inferior direito da planta no modo edição.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {MAP_SIZE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => handleSaveMapArea(preset.w, preset.h)}
                  disabled={savingArea}
                  className={`px-3 py-1.5 rounded-lg text-xs border cursor-pointer ${
                    (company.mapWidth || 1200) === preset.w && (company.mapHeight || 720) === preset.h
                      ? 'bg-[#C9A45C]/15 border-[#C9A45C]/60 text-[#DDBB73]'
                      : 'bg-[#090B0E] border-[#242934] text-[#8C95A6] hover:text-[#F2F4F7]'
                  }`}
                >
                  {preset.label} · {preset.w}×{preset.h}
                </button>
              ))}
            </div>

            <div className="grid sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-xs text-[#8C95A6] mb-1">Largura (px)</label>
                <input
                  type="number"
                  min={600}
                  max={6000}
                  step={20}
                  value={draftWidth}
                  onChange={(e) => setDraftWidth(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-sm font-mono text-[#F2F4F7]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#8C95A6] mb-1">Altura (px)</label>
                <input
                  type="number"
                  min={400}
                  max={4000}
                  step={20}
                  value={draftHeight}
                  onChange={(e) => setDraftHeight(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-sm font-mono text-[#F2F4F7]"
                />
              </div>
              <button
                type="button"
                disabled={savingArea}
                onClick={() => handleSaveMapArea(Number(draftWidth) || 1200, Number(draftHeight) || 720)}
                className="min-h-[42px] px-5 py-2 rounded-lg bg-[#C9A45C] text-[#090B0E] text-xs font-semibold hover:bg-[#DDBB73] disabled:opacity-60 cursor-pointer"
              >
                {savingArea ? 'Salvando…' : 'Aplicar dimensões'}
              </button>
            </div>
          </section>

          {/* Floors / Layers Card */}
          <section className="bg-[#12151B] border border-[#242934] rounded-xl p-5 space-y-4">
            <div className="pb-3 border-b border-[#242934]">
              <h3 className="text-base font-semibold text-[#F2F4F7] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#C9A45C]" />
                Camadas do mapa (Subsolo, Térreo, Andares…)
              </h3>
              <p className="text-xs text-[#8C95A6] mt-0.5">
                Visível exclusivamente para administradores. Cada camada tem seus próprios corredores, estantes, muros e rotas.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {QUICK_FLOOR_PRESETS.filter(
                (p) => !floors.some((f) => f.name.toLowerCase() === p.toLowerCase())
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={savingFloors}
                  onClick={() => handleAddFloor(preset)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#090B0E] border border-[#242934] text-[11px] text-[#DDBB73] hover:border-[#C9A45C]/50 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  {preset}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddFloor(newFloorName);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                maxLength={60}
                value={newFloorName}
                onChange={(e) => setNewFloorName(e.target.value)}
                placeholder="Nome da nova camada (ex.: Subsolo 1, 2º Andar, Mezanino)"
                className="flex-1 min-h-[42px] px-3.5 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7]"
              />
              <button
                type="submit"
                disabled={savingFloors || !newFloorName.trim()}
                className="px-4 py-2 rounded-lg bg-[#C9A45C] text-[#090B0E] text-xs font-semibold hover:bg-[#DDBB73] disabled:opacity-50 cursor-pointer shrink-0"
              >
                Adicionar camada
              </button>
            </form>

            <div className="divide-y divide-[#1E232E] border border-[#242934] rounded-lg overflow-hidden">
              {floors.map((floor, idx) => (
                <FloorRowEditor
                  key={floor.id}
                  floor={floor}
                  isFirst={idx === 0}
                  isLast={idx === floors.length - 1}
                  elementsCount={elements.filter((e) => (e.floorId || 'terreo') === floor.id).length}
                  saving={savingFloors}
                  onRename={async (nextName) => {
                    const updated = floors.map((f) => (f.id === floor.id ? { ...f, name: nextName } : f));
                    await persistFloors(updated, `Camada renomeada para "${nextName}".`);
                  }}
                  onMove={(dir) => handleMoveFloor(idx, dir)}
                  onDelete={() => handleDeleteFloor(floor)}
                  onOpen={() => {
                    setActiveFloorId(floor.id);
                    setMapViewTab('planta');
                  }}
                />
              ))}
            </div>
          </section>
        </div>
      ) : (
        <>
          {/* Toolbar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[#12151B] border border-[#242934] rounded-xl p-3.5">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#8C95A6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Localizar material por nome, código ou corredor…"
            className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7] placeholder:text-[#5C6475] focus:border-[#C9A45C] focus:outline-none"
          />
          {searchMatches.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-[#12151B] border border-[#242934] rounded-lg shadow-2xl overflow-hidden divide-y divide-[#242934]">
              {searchMatches.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => locateMaterial(m)}
                  className="w-full px-4 py-3 text-left hover:bg-[#181C24] flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F2F4F7] truncate">{m.name}</p>
                    <p className="text-xs text-[#8C95A6] font-mono">
                      {m.code} · {formatLocation(m)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-mono text-[#C9A45C] tabular-nums">
                      {formatQuantity(m.quantity, m.unit)}
                    </p>
                    <p className="text-[11px] text-[#8C95A6]">Traçar rota</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {activeTargetId && (
            <button
              type="button"
              onClick={() => {
                setRouteTargetId(null);
                onClearHighlight?.();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#C9A45C]/15 border border-[#C9A45C]/40 text-xs font-semibold text-[#DDBB73] hover:bg-[#C9A45C]/25 cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              Limpar rota
            </button>
          )}

          <div className="flex items-center bg-[#090B0E] border border-[#242934] rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
              className="p-2 text-[#8C95A6] hover:text-[#F2F4F7] cursor-pointer"
              title="Afastar"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs font-mono text-[#F2F4F7] tabular-nums min-w-[46px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
              className="p-2 text-[#8C95A6] hover:text-[#F2F4F7] cursor-pointer"
              title="Aproximar"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="p-2 text-[#8C95A6] hover:text-[#F2F4F7] border-l border-[#242934] cursor-pointer"
              title="Centralizar mapa"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {permissions.canEditMap && (
            <button
              type="button"
              onClick={() => setEditMode((v) => !v)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap min-h-[40px] ${
                editMode
                  ? 'bg-[#C9A45C] text-[#090B0E]'
                  : 'bg-[#181C24] border border-[#242934] text-[#F2F4F7] hover:border-[#C9A45C]/60'
              }`}
            >
              {editMode ? <Check className="w-4 h-4" /> : <Edit3 className="w-4 h-4 text-[#C9A45C]" />}
              <span>{editMode ? 'Concluir edição' : 'Editar mapa'}</span>
            </button>
          )}
        </div>
      </div>

      {routeUnreachable && (
        <div className="px-4 py-2.5 rounded-lg bg-[#E5A93C]/12 border border-[#E5A93C]/40 text-xs text-[#FDE68A] flex items-center justify-between gap-2">
          <span>
            Não há caminho livre até este bloco sem atravessar muros ou obstáculos. Ajuste o layout para liberar a passagem.
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="px-4 py-2.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5] flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Editor Grid */}
      <div className="flex-1 grid lg:grid-cols-12 gap-4 min-h-[520px]">
        {/* Map Viewport */}
        <div
          className={`relative rounded-xl bg-[#0D1015] border border-[#242934] overflow-hidden flex flex-col ${
            selectedElement || editMode ? 'lg:col-span-9' : 'lg:col-span-12'
          }`}
        >
          {/* Floating Palette in Edit Mode */}
          {editMode && permissions.canEditMap && (
            <div className="flex items-center gap-1.5 p-2.5 bg-[#12151B] border-b border-[#242934] overflow-x-auto">
              <span className="text-[11px] font-medium text-[#8C95A6] px-1.5 whitespace-nowrap shrink-0">
                Adicionar:
              </span>
              {ELEMENT_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => handleAddElement(preset)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#181C24] border border-[#242934] text-xs text-[#F2F4F7] hover:border-[#C9A45C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3 h-3 text-[#C9A45C]" />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>
          )}

          {busyMessage && (
            <div className="absolute top-14 left-4 z-20 px-3 py-1.5 rounded-md bg-[#12151B] border border-[#C9A45C]/40 text-xs text-[#DDBB73]">
              {busyMessage}
            </div>
          )}

          {/* Empty State */}
          {floorElements.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
              <LayoutGrid className="w-10 h-10 text-[#C9A45C]/70 mb-4" />
              <h3 className="text-lg font-semibold text-[#F2F4F7] mb-2">
                Camada &quot;{activeFloorName}&quot; ainda vazia
              </h3>
              <p className="text-sm text-[#8C95A6] max-w-md mb-6 leading-relaxed">
                Construa corredores, estantes, muros divisórios, áreas de recebimento e obstáculos do
                zero ou gere um layout base editável para esta camada.
              </p>
              {permissions.canEditMap && (
                <div className="flex items-center gap-3 flex-wrap justify-center">
                  <button
                    type="button"
                    onClick={handleCreateStarterLayout}
                    className="px-5 py-2.5 rounded-lg bg-[#C9A45C] text-[#090B0E] text-sm font-semibold hover:bg-[#DDBB73] transition-colors cursor-pointer"
                  >
                    Gerar layout inicial
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditMode(true)}
                    className="px-5 py-2.5 rounded-lg bg-[#181C24] border border-[#242934] text-[#F2F4F7] text-sm font-medium hover:border-[#C9A45C]/60 cursor-pointer"
                  >
                    Criar do zero
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div
              className="flex-1 relative overflow-hidden touch-none select-none cursor-grab active:cursor-grabbing min-h-[460px]"
              onPointerDown={(e) => {
                if (e.target === e.currentTarget || (e.target as SVGElement).dataset.canvasBg === 'true') {
                  setSelectedElementId(null);
                  setPanDrag({
                    startX: e.clientX,
                    startY: e.clientY,
                    origPanX: pan.x,
                    origPanY: pan.y,
                  });
                }
              }}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerLeave={handleCanvasPointerUp}
              onWheel={(e) => {
                if (e.ctrlKey || e.metaKey) {
                  e.preventDefault();
                  setZoom((z) =>
                    Math.max(0.5, Math.min(2.2, Number((z - e.deltaY * 0.001).toFixed(2))))
                  );
                }
              }}
            >
              <div
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: 'center center',
                }}
                className="w-full h-full flex items-center justify-center p-4"
              >
                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${mapWidth} ${mapHeight}`}
                  className="w-full h-full max-h-[72vh] rounded-lg border border-[#1E232E] bg-[#0B0E13]"
                >
                  <defs>
                    <pattern id="almox-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                      <path
                        d="M 40 0 L 0 0 0 40"
                        fill="none"
                        stroke="#1A1F29"
                        strokeWidth="1"
                      />
                    </pattern>
                    <pattern id="almox-wall-hatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                      <rect width="12" height="12" fill="#374151" />
                      <line x1="0" y1="0" x2="0" y2="12" stroke="#6B7280" strokeWidth="4" />
                    </pattern>
                  </defs>
                  <rect
                    data-canvas-bg="true"
                    x="0"
                    y="0"
                    width={mapWidth}
                    height={mapHeight}
                    fill="url(#almox-grid)"
                  />

                  {/* Floor Elements */}
                  {sortedElements.map((el) => {
                    const isSelected = el.id === selectedElementId;
                    const isRouteTarget = el.id === activeTargetId;
                    const isDropHover = el.id === dropTargetElId;
                    const count = (materialsByElement[el.id] || []).length;
                    const isAisle = el.type === 'aisle';
                    const isWall = el.type === 'wall';
                    const isSolidBlocker = el.type === 'obstacle' || isWall;
                    const fillOpacity = isAisle ? 0.14 : el.type === 'obstacle' ? 0.25 : isWall ? 0.95 : 0.78;
                    const strokeColor = isDropHover
                      ? '#22C55E'
                      : isRouteTarget
                      ? '#DDBB73'
                      : isSelected
                      ? '#C9A45C'
                      : isWall
                      ? '#9CA3AF'
                      : el.color;
                    const showText = !isWall || (el.width >= 72 && el.height >= 28);

                    return (
                      <g
                        key={el.id}
                        transform={`translate(${el.x}, ${el.y})`}
                        onPointerDown={(e) => handleElementPointerDown(e, el, 'move')}
                        onDragOver={(e) => {
                          if (draggingMatId && !isSolidBlocker) {
                            e.preventDefault();
                            setDropTargetElId(el.id);
                          }
                        }}
                        onDragLeave={() => {
                          if (dropTargetElId === el.id) setDropTargetElId(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const matId = e.dataTransfer.getData('text/material-id') || draggingMatId;
                          if (matId && !isSolidBlocker) {
                            handleMaterialDropOnElement(el, matId);
                          }
                        }}
                        className={editMode && permissions.canEditMap ? 'cursor-move' : 'cursor-pointer'}
                      >
                        {isRouteTarget && (
                          <rect
                            x={-6}
                            y={-6}
                            width={el.width + 12}
                            height={el.height + 12}
                            rx={isAisle ? 12 : 9}
                            fill="none"
                            stroke="#DDBB73"
                            strokeWidth={3}
                            className="animate-pulse pointer-events-none"
                          />
                        )}
                        <rect
                          width={el.width}
                          height={el.height}
                          rx={isAisle ? 8 : isWall ? 2 : 5}
                          fill={isWall ? 'url(#almox-wall-hatch)' : el.color}
                          fillOpacity={fillOpacity}
                          stroke={strokeColor}
                          strokeWidth={isRouteTarget || isSelected || isDropHover ? 2.5 : 1.2}
                          strokeDasharray={isAisle ? '6 4' : undefined}
                        />
                        {showText && (
                          <text
                            x={el.width / 2}
                            y={isAisle ? 20 : el.height / 2 - (count > 0 ? 5 : 0)}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fill="#F2F4F7"
                            fontSize={el.width < 70 ? 10 : 12}
                            fontWeight="600"
                            fontFamily="Manrope, sans-serif"
                            className="pointer-events-none select-none"
                          >
                            {el.label.length > 18 ? `${el.label.slice(0, 16)}…` : el.label}
                          </text>
                        )}
                        {count > 0 && !isAisle && !isWall && (
                          <text
                            x={el.width / 2}
                            y={el.height / 2 + 13}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fill="#DDBB73"
                            fontSize="10"
                            fontFamily="JetBrains Mono, monospace"
                            className="pointer-events-none select-none"
                          >
                            {count} {count === 1 ? 'item' : 'itens'}
                          </text>
                        )}
                        {editMode && permissions.canEditMap && isSelected && (
                          <rect
                            x={Math.max(0, el.width - 14)}
                            y={Math.max(0, el.height - 14)}
                            width={14}
                            height={14}
                            rx={3}
                            fill="#C9A45C"
                            stroke="#090B0E"
                            strokeWidth={1.5}
                            className="cursor-nwse-resize"
                            onPointerDown={(e) => handleElementPointerDown(e, el, 'resize')}
                          />
                        )}
                      </g>
                    );
                  })}

                  {/* Computed Indoor Route Polyline */}
                  {routePoints.length > 1 && (
                    <g className="pointer-events-none">
                      <polyline
                        points={routePoints.map((p) => `${p.x},${p.y}`).join(' ')}
                        fill="none"
                        stroke="#090B0E"
                        strokeWidth={8}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={0.7}
                      />
                      <polyline
                        points={routePoints.map((p) => `${p.x},${p.y}`).join(' ')}
                        fill="none"
                        stroke="#DDBB73"
                        strokeWidth={3.5}
                        strokeDasharray="10 7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <circle
                        cx={routePoints[0].x}
                        cy={routePoints[0].y}
                        r={8}
                        fill="#22C55E"
                        stroke="#090B0E"
                        strokeWidth={2}
                      />
                      <circle
                        cx={routePoints[routePoints.length - 1].x}
                        cy={routePoints[routePoints.length - 1].y}
                        r={9}
                        fill="#C9A45C"
                        stroke="#090B0E"
                        strokeWidth={2}
                      />
                    </g>
                  )}
                  {/* Free canvas corner resize handle */}
                  {canManageLayers && editMode && (
                    <g
                      className="cursor-nwse-resize"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setCanvasResizeDrag({
                          startX: e.clientX,
                          startY: e.clientY,
                          origW: mapWidth,
                          origH: mapHeight,
                        });
                        (e.target as Element).setPointerCapture?.(e.pointerId);
                      }}
                    >
                      <rect
                        x={mapWidth - 26}
                        y={mapHeight - 26}
                        width={26}
                        height={26}
                        rx={4}
                        fill="#C9A45C"
                        stroke="#090B0E"
                        strokeWidth={2}
                      />
                      <line x1={mapWidth - 18} y1={mapHeight - 8} x2={mapWidth - 8} y2={mapHeight - 18} stroke="#090B0E" strokeWidth={2} />
                      <line x1={mapWidth - 12} y1={mapHeight - 6} x2={mapWidth - 6} y2={mapHeight - 12} stroke="#090B0E" strokeWidth={2} />
                    </g>
                  )}
                </svg>
              </div>
            </div>
          )}

          {/* Subtle legend line */}
          <div className="px-4 py-2 bg-[#12151B] border-t border-[#242934] flex items-center justify-between gap-4 text-[11px] text-[#8C95A6] flex-wrap">
            <span>
              {editMode
                ? 'Arraste blocos ou muros para mover, puxe o canto dourado para redimensionar ou use o canto do mapa para alterar a área.'
                : 'Toque em um corredor ou estante para ver os itens armazenados e traçar a rota interna desviando dos muros.'}
            </span>
            <span className="font-mono tabular-nums">
              {mapWidth}×{mapHeight}px · {floorElements.length} blocos · {materials.length} materiais
            </span>
          </div>
        </div>

        {/* Right Context / Inspector / Drag-Drop Materials Panel */}
        {(selectedElement || editMode) && (
          <aside className="lg:col-span-3 bg-[#12151B] border border-[#242934] rounded-xl p-4 flex flex-col gap-4 overflow-y-auto max-h-[78vh]">
            {selectedElement ? (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#242934]">
                  <div>
                    <p className="text-[11px] font-medium text-[#C9A45C] capitalize">
                      {selectedElement.type === 'wall'
                        ? 'Muro divisório'
                        : ELEMENT_PRESETS.find((p) => p.type === selectedElement.type)?.label ||
                          selectedElement.type}
                    </p>
                    <h3 className="text-base font-semibold text-[#F2F4F7]">{selectedElement.label}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedElementId(null)}
                    className="p-1 text-[#8C95A6] hover:text-[#F2F4F7] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {selectedElement.type !== 'obstacle' && selectedElement.type !== 'wall' && (
                  <button
                    type="button"
                    onClick={() => setRouteTargetId(selectedElement.id)}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#C9A45C] text-[#090B0E] text-xs font-semibold hover:bg-[#DDBB73] transition-colors cursor-pointer"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    Traçar rota até aqui
                  </button>
                )}

                {editMode && permissions.canEditMap && (
                  <ElementEditorForm
                    element={selectedElement}
                    floors={floors}
                    isAdmin={canManageLayers}
                    onSave={async (fields) => {
                      setErrorMsg('');
                      try {
                        await updateMapElementFields(company.id, selectedElement.id, fields);
                      } catch (err) {
                        setErrorMsg(
                          formatFirestoreErrorMessage(err, {
                            permissionMessage: 'Você não tem permissão para salvar blocos do mapa.',
                            fallbackMessage: 'Erro ao salvar bloco do mapa.',
                          })
                        );
                      }
                    }}
                    onDelete={async () => {
                      setErrorMsg('');
                      try {
                        await removeMapElement(company.id, selectedElement.id);
                        setSelectedElementId(null);
                      } catch (err) {
                        setErrorMsg(
                          formatFirestoreErrorMessage(err, {
                            permissionMessage: 'Você não tem permissão para excluir blocos do mapa.',
                            fallbackMessage: 'Erro ao excluir bloco do mapa.',
                          })
                        );
                      }
                    }}
                  />
                )}

                {/* Materials in this Element */}
                <div className="pt-3 border-t border-[#242934]">
                  <p className="text-xs font-semibold text-[#F2F4F7] mb-2.5 flex items-center gap-2">
                    <Package className="w-3.5 h-3.5 text-[#C9A45C]" />
                    Materiais neste local ({(materialsByElement[selectedElement.id] || []).length})
                  </p>
                  {(materialsByElement[selectedElement.id] || []).length === 0 ? (
                    <p className="text-xs text-[#8C95A6] leading-relaxed">
                      Nenhum material vinculado diretamente a este bloco.
                      {editMode && ' Arraste um item da lista abaixo para cá.'}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {(materialsByElement[selectedElement.id] || []).map((mat) => (
                        <div
                          key={mat.id}
                          className="p-2.5 rounded-lg bg-[#090B0E] border border-[#242934] space-y-2"
                        >
                          <div>
                            <p className="text-xs font-semibold text-[#F2F4F7]">{mat.name}</p>
                            <p className="text-[11px] font-mono text-[#8C95A6] tabular-nums">
                              {mat.code} · {formatQuantity(mat.quantity, mat.unit)}
                            </p>
                          </div>
                          {(permissions.canMoveStock ||
                            permissions.canDirectWithdraw ||
                            permissions.canViewQRCodes) && (
                            <div className="flex items-center gap-1.5">
                              {(permissions.canMoveStock || permissions.canDirectWithdraw) && (
                                <button
                                  type="button"
                                  onClick={() => onSelectMaterialForAction(mat, 'movimentar')}
                                  className="flex-1 py-1.5 rounded bg-[#181C24] border border-[#242934] text-[11px] font-medium text-[#F2F4F7] hover:border-[#C9A45C]/60 cursor-pointer"
                                >
                                  Movimentar
                                </button>
                              )}
                              {permissions.canViewQRCodes && (
                                <button
                                  type="button"
                                  onClick={() => onSelectMaterialForAction(mat, 'qr')}
                                  className="flex-1 py-1.5 rounded bg-[#181C24] border border-[#242934] text-[11px] font-medium text-[#DDBB73] hover:border-[#C9A45C]/60 cursor-pointer"
                                >
                                  QR Code
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-xs text-[#8C95A6] flex items-center gap-2 pb-2 border-b border-[#242934]">
                <Move className="w-4 h-4 text-[#C9A45C] shrink-0" />
                <span>Selecione um bloco para renomear, redimensionar ou excluir.</span>
              </div>
            )}

            {/* Drag and Drop / Tap-to-assign Materials Tray in Edit Mode */}
            {editMode && permissions.canEditMap && (
              <div className="pt-3 border-t border-[#242934] space-y-2.5">
                <p className="text-xs font-semibold text-[#F2F4F7] flex items-center gap-2">
                  <ArrowRightLeft className="w-3.5 h-3.5 text-[#C9A45C]" />
                  Vincular materiais ao mapa
                </p>
                <p className="text-[11px] text-[#8C95A6]">
                  Arraste para uma estante/corredor ou toque em <strong className="text-[#DDBB73]">Vincular</strong> com um bloco selecionado.
                </p>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#8C95A6] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={traySearch}
                    onChange={(e) => setTraySearch(e.target.value)}
                    placeholder="Buscar material para vincular…"
                    className="w-full min-h-[36px] pl-8 pr-3 py-1.5 rounded-lg bg-[#090B0E] border border-[#242934] text-xs text-[#F2F4F7] placeholder:text-[#5C6475] focus:border-[#C9A45C] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                  {trayMaterials.length === 0 ? (
                    <p className="text-[11px] text-[#8C95A6] py-2 text-center">
                      Nenhum material encontrado.
                    </p>
                  ) : (
                    trayMaterials.map((mat) => {
                      const canTapAssign =
                        selectedElement &&
                        selectedElement.type !== 'obstacle' &&
                        selectedElement.type !== 'wall';
                      return (
                        <div
                          key={mat.id}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/material-id', mat.id);
                            setDraggingMatId(mat.id);
                          }}
                          onDragEnd={() => {
                            setDraggingMatId(null);
                            setDropTargetElId(null);
                          }}
                          className="p-2 rounded-lg bg-[#090B0E] border border-[#242934] hover:border-[#C9A45C] cursor-grab active:cursor-grabbing flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#F2F4F7] truncate">{mat.name}</p>
                            <p className="text-[11px] font-mono text-[#8C95A6] tabular-nums">
                              {mat.code} · {formatQuantity(mat.quantity, mat.unit)}
                            </p>
                          </div>
                          {canTapAssign && (
                            <button
                              type="button"
                              onClick={() => handleMaterialDropOnElement(selectedElement, mat.id)}
                              className="shrink-0 px-2.5 py-1.5 rounded-md bg-[#C9A45C]/15 border border-[#C9A45C]/45 text-[11px] font-semibold text-[#DDBB73] hover:bg-[#C9A45C]/25 cursor-pointer"
                            >
                              Vincular
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
        </>
      )}
    </div>
  );
};

const FloorRowEditor: React.FC<{
  floor: MapFloor;
  isFirst: boolean;
  isLast: boolean;
  elementsCount: number;
  saving: boolean;
  onRename: (nextName: string) => Promise<void>;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
  onOpen: () => void;
}> = ({ floor, isFirst, isLast, elementsCount, saving, onRename, onMove, onDelete, onOpen }) => {
  const [name, setName] = useState(floor.name);

  React.useEffect(() => {
    setName(floor.name);
  }, [floor.name]);

  const dirty = name.trim() !== '' && name.trim() !== floor.name;

  return (
    <div className="p-3 bg-[#090B0E] flex flex-col sm:flex-row sm:items-center gap-2.5">
      <div className="flex-1 flex items-center gap-2 min-w-0">
        <input
          type="text"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-[#12151B] border border-[#242934] text-sm text-[#F2F4F7]"
        />
        {dirty && (
          <button
            type="button"
            disabled={saving}
            onClick={() => onRename(name.trim())}
            className="px-2.5 py-1.5 rounded-lg bg-[#C9A45C] text-[#090B0E] text-xs font-semibold cursor-pointer shrink-0"
          >
            Salvar
          </button>
        )}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-[11px] font-mono text-[#8C95A6] tabular-nums mr-1">
          {elementsCount} {elementsCount === 1 ? 'bloco' : 'blocos'}
        </span>
        <button
          type="button"
          onClick={onOpen}
          className="px-2.5 py-1.5 rounded-md bg-[#12151B] border border-[#C9A45C]/40 text-[11px] text-[#DDBB73] hover:bg-[#C9A45C]/10 cursor-pointer"
        >
          Abrir
        </button>
        <button
          type="button"
          disabled={isFirst || saving}
          onClick={() => onMove(-1)}
          className="p-1.5 rounded-md bg-[#12151B] border border-[#242934] text-[#8C95A6] hover:text-[#F2F4F7] disabled:opacity-40 cursor-pointer"
          title="Subir ordem"
        >
          <ArrowUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={isLast || saving}
          onClick={() => onMove(1)}
          className="p-1.5 rounded-md bg-[#12151B] border border-[#242934] text-[#8C95A6] hover:text-[#F2F4F7] disabled:opacity-40 cursor-pointer"
          title="Descer ordem"
        >
          <ArrowDown className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={onDelete}
          className="p-1.5 rounded-md bg-[#EF4444]/10 border border-[#EF4444]/30 text-[#FCA5A5] hover:bg-[#EF4444]/20 disabled:opacity-40 cursor-pointer"
          title="Excluir camada"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

const ElementEditorForm: React.FC<{
  element: MapElement;
  floors: MapFloor[];
  isAdmin: boolean;
  onSave: (fields: Partial<Omit<MapElement, 'id' | 'companyId' | 'updatedAt'>>) => Promise<void>;
  onDelete: () => Promise<void>;
}> = ({ element, floors, isAdmin, onSave, onDelete }) => {
  const [label, setLabel] = useState(element.label);
  const [code, setCode] = useState(element.code || '');
  const [aisleName, setAisleName] = useState(element.aisleName || '');
  const [floorId, setFloorId] = useState(element.floorId || 'terreo');
  const [color, setColor] = useState(element.color);
  const [width, setWidth] = useState(String(element.width));
  const [height, setHeight] = useState(String(element.height));
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    setLabel(element.label);
    setCode(element.code || '');
    setAisleName(element.aisleName || '');
    setFloorId(element.floorId || 'terreo');
    setColor(element.color);
    setWidth(String(element.width));
    setHeight(String(element.height));
  }, [element]);

  return (
    <div className="space-y-3">
      <div>
        <label className="block text-[11px] text-[#8C95A6] mb-1">Nome do espaço</label>
        <input
          type="text"
          maxLength={80}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          className="w-full px-3 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-xs text-[#F2F4F7]"
        />
      </div>
      {isAdmin && floors.length > 1 && (
        <div>
          <label className="block text-[11px] text-[#8C95A6] mb-1">Camada (andar)</label>
          <select
            value={floorId}
            onChange={(e) => setFloorId(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-xs text-[#F2F4F7]"
          >
            {floors.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[11px] text-[#8C95A6] mb-1">Código</label>
          <input
            type="text"
            maxLength={32}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-xs font-mono text-[#F2F4F7]"
          />
        </div>
        <div>
          <label className="block text-[11px] text-[#8C95A6] mb-1">Corredor</label>
          <input
            type="text"
            maxLength={48}
            value={aisleName}
            onChange={(e) => setAisleName(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-xs text-[#F2F4F7]"
          />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div>
          <label className="block text-[11px] text-[#8C95A6] mb-1">Larg.</label>
          <input
            type="number"
            min={8}
            max={6000}
            value={width}
            onChange={(e) => setWidth(e.target.value)}
            className="w-full px-2 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-xs font-mono text-[#F2F4F7]"
          />
        </div>
        <div>
          <label className="block text-[11px] text-[#8C95A6] mb-1">Alt.</label>
          <input
            type="number"
            min={8}
            max={4000}
            value={height}
            onChange={(e) => setHeight(e.target.value)}
            className="w-full px-2 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-xs font-mono text-[#F2F4F7]"
          />
        </div>
        <div>
          <label className="block text-[11px] text-[#8C95A6] mb-1">Cor</label>
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="w-full h-[34px] rounded-lg bg-[#090B0E] border border-[#242934] cursor-pointer"
          />
        </div>
      </div>
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await onSave({
                label: (label.trim() || element.label).slice(0, 80),
                code: code.trim().slice(0, 32),
                aisleName: aisleName.trim().slice(0, 48),
                floorId,
                color,
                width: Math.max(8, Math.min(6000, Math.round(Number(width) || element.width))),
                height: Math.max(8, Math.min(4000, Math.round(Number(height) || element.height))),
              });
            } finally {
              setSaving(false);
            }
          }}
          className="flex-1 py-2 rounded-lg bg-[#181C24] border border-[#C9A45C]/60 text-xs font-semibold text-[#DDBB73] hover:bg-[#C9A45C]/15 cursor-pointer"
        >
          {saving ? 'Salvando…' : 'Salvar bloco'}
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="p-2 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-[#FCA5A5] hover:bg-[#EF4444]/20 cursor-pointer"
          title="Excluir bloco"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
