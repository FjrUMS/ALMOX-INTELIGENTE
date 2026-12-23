import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  Printer,
  Download,
  StopCircle,
  MapPin,
  ArrowUpDown,
  AlertCircle,
  CheckSquare,
  Square,
} from 'lucide-react';
import {
  Company,
  Material,
  RolePermissions,
  StockMovement,
  formatLocation,
  formatQuantity,
  formatTimestamp,
} from '../types/almox';

interface QRCodeViewProps {
  company: Company;
  materials: Material[];
  movements: StockMovement[];
  permissions?: RolePermissions;
  canAccessMap?: boolean;
  initialSelectedId?: string | null;
  onLocateOnMap: (material: Material) => void;
  onOpenMovement: (material: Material) => void;
  onRegisterAddress?: (material: Material) => void;
  defaultMode?: 'scanner' | 'etiquetas';
}

function hasMaterialAddress(mat: Material): boolean {
  return Boolean(
    (mat.mapElementId && mat.mapElementId.trim()) ||
    (mat.aisle && mat.aisle.trim()) ||
    (mat.rack && mat.rack.trim()) ||
    (mat.shelf && mat.shelf.trim()) ||
    (mat.position && mat.position.trim())
  );
}

export const QRCodeView: React.FC<QRCodeViewProps> = ({
  company,
  materials,
  movements,
  permissions,
  canAccessMap,
  initialSelectedId,
  onLocateOnMap,
  onOpenMovement,
  onRegisterAddress,
  defaultMode = 'etiquetas',
}) => {
  const allowMap = canAccessMap ?? Boolean(permissions?.canViewMap);
  const canEditMaterials = Boolean(permissions?.canManageMaterials);
  const [mode, setMode] = useState<'scanner' | 'etiquetas'>(defaultMode);
  const [selectedIds, setSelectedIds] = useState<string[]>(
    initialSelectedId ? [initialSelectedId] : materials.slice(0, 6).map((m) => m.id)
  );
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scannedMaterial, setScannedMaterial] = useState<Material | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const materialsRef = useRef<Material[]>(materials);
  const allowMapRef = useRef<boolean>(allowMap);
  const onLocateOnMapRef = useRef(onLocateOnMap);

  useEffect(() => {
    materialsRef.current = materials;
  }, [materials]);

  useEffect(() => {
    allowMapRef.current = allowMap;
  }, [allowMap]);

  useEffect(() => {
    onLocateOnMapRef.current = onLocateOnMap;
  }, [onLocateOnMap]);

  useEffect(() => {
    if (initialSelectedId) {
      setSelectedIds((prev) =>
        prev.includes(initialSelectedId) ? prev : [initialSelectedId, ...prev]
      );
      setMode('etiquetas');
    }
  }, [initialSelectedId]);

  useEffect(() => {
    let cancelled = false;
    const generateAll = async () => {
      const next: Record<string, string> = {};
      for (const id of selectedIds) {
        const mat = materials.find((m) => m.id === id);
        if (!mat) continue;
        try {
          next[id] = await QRCode.toDataURL(mat.qrCodeValue, {
            width: 240,
            margin: 1,
            color: { dark: '#090B0E', light: '#FFFFFF' },
          });
        } catch (err) {
          console.error('QR generation failed:', err);
        }
      }
      if (!cancelled) setQrMap(next);
    };
    generateAll();
    return () => {
      cancelled = true;
    };
  }, [selectedIds, materials]);

  const stopScanner = async () => {
    const inst = scannerRef.current;
    scannerRef.current = null;
    if (inst) {
      try {
        if (inst.isScanning) {
          await inst.stop();
        }
        inst.clear();
      } catch {
        // ignore already stopped
      }
    }
    setScanning(false);
  };

  useEffect(() => {
    return () => {
      stopScanner();
    };
  }, []);

  const startScanner = async () => {
    setScanError('');
    setScannedMaterial(null);
    setScanning(true);

    // Wait a tick for DOM container to mount
    await new Promise((r) => setTimeout(r, 80));

    try {
      const html5Qr = new Html5Qrcode('almox-qr-reader');
      scannerRef.current = html5Qr;
      await html5Qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          const found = materialsRef.current.find(
            (m) =>
              m.qrCodeValue === decodedText.trim() ||
              m.code.toLowerCase() === decodedText.trim().toLowerCase()
          );
          if (found) {
            stopScanner();
            if (allowMapRef.current && hasMaterialAddress(found)) {
              onLocateOnMapRef.current(found);
            } else {
              setScannedMaterial(found);
            }
          } else {
            setScanError(
              `QR Code "${decodedText}" não pertence a nenhum material cadastrado nesta empresa.`
            );
          }
        },
        () => {
          // frame without QR code
        }
      );
    } catch (err) {
      scannerRef.current = null;
      setScanning(false);
      setScanError(
        err instanceof Error
          ? `Não foi possível acessar a câmera (${err.message}). Verifique a permissão no navegador do Android/iOS (requer HTTPS).`
          : 'Permissão de câmera negada ou indisponível.'
      );
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const downloadQR = (mat: Material) => {
    const url = qrMap[mat.id];
    if (!url) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = `QR_${mat.code}.png`;
    link.click();
  };

  const recentScannedMovements = scannedMaterial
    ? movements.filter((mv) => mv.materialId === scannedMaterial.id).slice(0, 5)
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-semibold text-[#F2F4F7]">QR Codes e Etiquetas</h2>
          <p className="text-xs text-[#8C95A6] mt-0.5">
            Geração em lote, impressão de etiquetas e leitura rápida pela câmera no Android e iOS
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#12151B] border border-[#242934] rounded-lg self-start">
          <button
            type="button"
            onClick={() => {
              stopScanner();
              setMode('etiquetas');
            }}
            className={`px-4 py-2 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
              mode === 'etiquetas' ? 'bg-[#C9A45C] text-[#090B0E]' : 'text-[#8C95A6] hover:text-[#F2F4F7]'
            }`}
          >
            Etiquetas e impressão
          </button>
          <button
            type="button"
            onClick={() => setMode('scanner')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
              mode === 'scanner' ? 'bg-[#C9A45C] text-[#090B0E]' : 'text-[#8C95A6] hover:text-[#F2F4F7]'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            Leitor câmera
          </button>
        </div>
      </div>

      {mode === 'scanner' ? (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 bg-[#12151B] border border-[#242934] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F2F4F7]">Leitor QR Code</h3>
              {!scanning ? (
                <button
                  type="button"
                  onClick={startScanner}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9A45C] text-[#090B0E] text-xs font-semibold hover:bg-[#DDBB73] cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Abrir câmera
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopScanner}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#EF4444]/15 border border-[#EF4444]/40 text-xs font-semibold text-[#FCA5A5] cursor-pointer"
                >
                  <StopCircle className="w-4 h-4" />
                  Parar
                </button>
              )}
            </div>

            {scanError && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{scanError}</span>
              </div>
            )}

            <div className="rounded-xl overflow-hidden bg-[#090B0E] border border-[#242934] min-h-[280px] flex items-center justify-center">
              <div id="almox-qr-reader" className="w-full" />
              {!scanning && (
                <p className="text-xs text-[#8C95A6] p-6 text-center">
                  Toque em <strong className="text-[#F2F4F7]">Abrir câmera</strong> para solicitar a
                  permissão e escanear a etiqueta do material.
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 bg-[#12151B] border border-[#242934] rounded-xl p-6">
            {scannedMaterial ? (
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-mono text-[#DDBB73]">{scannedMaterial.code}</p>
                  <h3 className="text-lg font-semibold text-[#F2F4F7] mt-0.5">
                    {scannedMaterial.name}
                  </h3>
                  <p className="text-xs text-[#8C95A6] mt-1">
                    {scannedMaterial.description || 'Sem descrição adicional.'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#242934] text-xs">
                  <div>
                    <p className="text-[#8C95A6]">Saldo atual</p>
                    <p className="text-lg font-mono font-semibold text-[#F2F4F7] tabular-nums">
                      {formatQuantity(scannedMaterial.quantity, scannedMaterial.unit)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#8C95A6]">Mínimo</p>
                    <p className="text-lg font-mono font-semibold text-[#8C95A6] tabular-nums">
                      {formatQuantity(scannedMaterial.minQuantity, scannedMaterial.unit)}
                    </p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-[#8C95A6]">Localização</p>
                    {hasMaterialAddress(scannedMaterial) ? (
                      <p className="text-sm font-medium text-[#DDBB73] mt-0.5">
                        {formatLocation(scannedMaterial)}
                      </p>
                    ) : (
                      <div className="mt-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-lg bg-[#E5A93C]/10 border border-[#E5A93C]/35">
                        <div className="flex items-center gap-2 text-xs text-[#FDE68A] font-medium">
                          <AlertCircle className="w-4 h-4 text-[#E5A93C] shrink-0" />
                          <span>Endereço não cadastrado</span>
                        </div>
                        {canEditMaterials && onRegisterAddress && (
                          <button
                            type="button"
                            onClick={() => onRegisterAddress(scannedMaterial)}
                            className="min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#C9A45C] text-[#090B0E] text-xs font-semibold hover:bg-[#DDBB73] cursor-pointer whitespace-nowrap"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            Cadastrar endereço
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {(!permissions ||
                  permissions.canMoveStock ||
                  permissions.canDirectWithdraw ||
                  (allowMap && hasMaterialAddress(scannedMaterial))) && (
                  <div className="flex items-center gap-2.5 pt-2">
                    {(!permissions ||
                      permissions.canMoveStock ||
                      permissions.canDirectWithdraw) && (
                      <button
                        type="button"
                        onClick={() => onOpenMovement(scannedMaterial)}
                        className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#C9A45C] text-[#090B0E] text-xs font-semibold hover:bg-[#DDBB73] cursor-pointer"
                      >
                        <ArrowUpDown className="w-4 h-4" />
                        Entrada / Saída
                      </button>
                    )}
                    {allowMap && hasMaterialAddress(scannedMaterial) && (
                      <button
                        type="button"
                        onClick={() => onLocateOnMap(scannedMaterial)}
                        className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#181C24] border border-[#242934] text-xs font-semibold text-[#F2F4F7] hover:border-[#C9A45C]/60 cursor-pointer"
                      >
                        <MapPin className="w-4 h-4 text-[#C9A45C]" />
                        Ver no mapa
                      </button>
                    )}
                  </div>
                )}

                <div className="pt-3 border-t border-[#242934]">
                  <p className="text-xs font-semibold text-[#F2F4F7] mb-2">Últimas movimentações</p>
                  {recentScannedMovements.length === 0 ? (
                    <p className="text-xs text-[#8C95A6]">Nenhuma movimentação registrada ainda.</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {recentScannedMovements.map((mv) => (
                        <div key={mv.id} className="flex items-center justify-between text-[#8C95A6]">
                          <span>
                            {mv.type} · {mv.responsibleName}
                          </span>
                          <span className="font-mono text-[#F2F4F7] tabular-nums">
                            {mv.quantity} {mv.unit} · {formatTimestamp(mv.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="py-16 text-center text-sm text-[#8C95A6]">
                Escaneie uma etiqueta para consultar saldo, localização, histórico e registrar
                entradas ou saídas com poucos toques.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#12151B] border border-[#242934] rounded-xl p-4 no-print">
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => setSelectedIds(materials.map((m) => m.id))}
                className="text-[#DDBB73] hover:underline cursor-pointer"
              >
                Selecionar todos ({materials.length})
              </button>
              <span className="text-[#5C6475]">·</span>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-[#8C95A6] hover:text-[#F2F4F7] cursor-pointer"
              >
                Limpar seleção
              </button>
            </div>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={() => window.print()}
              className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#C9A45C] text-[#090B0E] text-xs font-semibold hover:bg-[#DDBB73] disabled:opacity-50 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Imprimir etiquetas ({selectedIds.length})
            </button>
          </div>

          {/* Selection strip */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2 no-print max-h-48 overflow-y-auto pr-1">
            {materials.map((m) => {
              const checked = selectedIds.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleSelect(m.id)}
                  className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                    checked
                      ? 'bg-[#C9A45C]/10 border-[#C9A45C]/50 text-[#F2F4F7]'
                      : 'bg-[#12151B] border-[#242934] text-[#8C95A6] hover:text-[#F2F4F7]'
                  }`}
                >
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-[#C9A45C] shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 shrink-0" />
                  )}
                  <span className="truncate font-medium">
                    <span className="font-mono text-[#DDBB73] mr-1">{m.code}</span>
                    {m.name}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Printable Label Sheet */}
          <div className="label-sheet grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {selectedIds.map((id) => {
              const mat = materials.find((m) => m.id === id);
              if (!mat) return null;
              return (
                <div
                  key={mat.id}
                  className="label-card bg-white text-[#090B0E] rounded-xl p-4 border border-[#242934] flex items-center gap-4"
                >
                  {qrMap[mat.id] ? (
                    <img
                      src={qrMap[mat.id]}
                      alt={`QR ${mat.code}`}
                      className="w-24 h-24 shrink-0 rounded"
                    />
                  ) : (
                    <div className="w-24 h-24 bg-gray-100 rounded shrink-0" />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 truncate">
                      {company.name}
                    </p>
                    <p className="text-sm font-bold leading-tight text-black line-clamp-2">
                      {mat.name}
                    </p>
                    <p className="text-xs font-mono font-semibold text-black">{mat.code}</p>
                    <p className="text-[11px] text-gray-600 truncate">{formatLocation(mat)}</p>
                    <button
                      type="button"
                      onClick={() => downloadQR(mat)}
                      className="no-print mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#8A6A2C] hover:underline cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      Salvar PNG
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
