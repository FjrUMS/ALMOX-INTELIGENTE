import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Download,
  ExternalLink,
  File,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  LogOut,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  Company,
  Material,
  MaterialRequisition,
  OnboxRequest,
  StockMovement,
  formatLocation,
  formatTimestamp,
} from '../types/almox';
import {
  DriveApiError,
  DriveFileItem,
  FOLDER_MIME,
  clearDriveToken,
  connectGoogleDrive,
  createDriveFolder,
  downloadDriveFile,
  getCachedDriveEmail,
  getCachedDriveToken,
  listDriveFiles,
  renameDriveFile,
  trashDriveFile,
  uploadBlobToDrive,
} from '../lib/googleDrive';

interface GoogleDriveViewProps {
  company: Company;
  materials: Material[];
  movements: StockMovement[];
  requisitions: MaterialRequisition[];
  onboxRequests: OnboxRequest[];
  canExportReports?: boolean;
}

interface BreadcrumbItem {
  id: string;
  name: string;
}

const ROOT_CRUMB: BreadcrumbItem = { id: 'root', name: 'Meu Drive' };

function formatFileSize(sizeStr?: string): string {
  const bytes = Number(sizeStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDriveDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isSafeExternalUrl(url?: string): boolean {
  return Boolean(url && /^https:\/\/(drive|docs)\.google\.com\//.test(url));
}

function getFileIcon(mimeType: string) {
  if (mimeType === FOLDER_MIME) {
    return <Folder className="w-4 h-4 text-[#C8A86B] shrink-0" />;
  }
  if (
    mimeType.includes('spreadsheet') ||
    mimeType.includes('excel') ||
    mimeType.includes('csv')
  ) {
    return <FileSpreadsheet className="w-4 h-4 text-[#86EFAC] shrink-0" />;
  }
  if (mimeType.startsWith('image/')) {
    return <ImageIcon className="w-4 h-4 text-[#93C5FD] shrink-0" />;
  }
  if (
    mimeType.includes('document') ||
    mimeType.includes('pdf') ||
    mimeType.includes('text/')
  ) {
    return <FileText className="w-4 h-4 text-[#DEC28A] shrink-0" />;
  }
  return <File className="w-4 h-4 text-[#8E97A8] shrink-0" />;
}

export const GoogleDriveView: React.FC<GoogleDriveViewProps> = ({
  company,
  materials,
  movements,
  requisitions,
  onboxRequests,
  canExportReports = true,
}) => {
  const [token, setToken] = useState<string | null>(() => getCachedDriveToken());
  const [driveEmail, setDriveEmail] = useState<string>(() => getCachedDriveEmail() || '');
  const [connecting, setConnecting] = useState(false);

  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([ROOT_CRUMB]);
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [authExpired, setAuthExpired] = useState(false);

  // Modals (explicit confirmation for mutating/destructive operations)
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<DriveFileItem | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [trashTarget, setTrashTarget] = useState<DriveFileItem | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const currentFolder = breadcrumbs[breadcrumbs.length - 1] || ROOT_CRUMB;

  const notify = (msg: string) => {
    setErrorMsg('');
    setFeedback(msg);
    window.setTimeout(() => setFeedback(''), 4500);
  };

  const handleDriveError = useCallback((err: unknown, fallback: string) => {
    if (err instanceof DriveApiError && err.status === 401) {
      setToken(null);
      setDriveEmail('');
      setFiles([]);
      setAuthExpired(true);
      setErrorMsg(err.message);
      return;
    }
    setErrorMsg(err instanceof Error ? err.message : fallback);
  }, []);

  const fetchFiles = useCallback(
    async (activeToken: string, folderId: string, search: string) => {
      setLoading(true);
      setErrorMsg('');
      try {
        const list = await listDriveFiles({
          token: activeToken,
          folderId,
          search,
          pageSize: 60,
        });
        setFiles(list);
      } catch (err) {
        handleDriveError(err, 'Não foi possível carregar os arquivos do Google Drive.');
      } finally {
        setLoading(false);
      }
    },
    [handleDriveError]
  );

  useEffect(() => {
    if (!token) return;
    fetchFiles(token, currentFolder.id, appliedSearch);
  }, [token, currentFolder.id, appliedSearch, fetchFiles]);

  const handleConnect = async () => {
    setConnecting(true);
    setErrorMsg('');
    setAuthExpired(false);
    try {
      const res = await connectGoogleDrive();
      setToken(res.accessToken);
      setDriveEmail(res.email);
      setBreadcrumbs([ROOT_CRUMB]);
      setSearchQuery('');
      setAppliedSearch('');
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'auth/user-mismatch') {
        setErrorMsg(
          'Selecione a mesma conta Google que já está conectada ao aplicativo para liberar o acesso ao Google Drive.'
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setErrorMsg('Autorização cancelada antes de concluir. Tente novamente quando desejar.');
      } else if (code === 'auth/popup-blocked') {
        setErrorMsg('O navegador bloqueou a janela de autorização. Permita pop-ups para este site.');
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Não foi possível conectar ao Google Drive.'
        );
      }
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    clearDriveToken();
    setToken(null);
    setDriveEmail('');
    setFiles([]);
    setBreadcrumbs([ROOT_CRUMB]);
    setSearchQuery('');
    setAppliedSearch('');
    setAuthExpired(false);
    setErrorMsg('');
    setFeedback('');
  };

  const handleOpenFolder = (folder: DriveFileItem) => {
    setSearchQuery('');
    setAppliedSearch('');
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
  };

  const handleBreadcrumbClick = (index: number) => {
    setSearchQuery('');
    setAppliedSearch('');
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
  };

  const handleCreateFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !newFolderName.trim()) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const created = await createDriveFolder({
        token,
        name: newFolderName.trim(),
        parentId: currentFolder.id,
      });
      setFolderModalOpen(false);
      setNewFolderName('');
      notify(`Pasta "${created.name}" criada em ${currentFolder.name}.`);
      await fetchFiles(token, currentFolder.id, appliedSearch);
    } catch (err) {
      handleDriveError(err, 'Não foi possível criar a pasta no Google Drive.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !token) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const uploaded = await uploadBlobToDrive({
        token,
        name: file.name,
        blob: file,
        mimeType: file.type || undefined,
        parentId: currentFolder.id,
      });
      notify(`Arquivo "${uploaded.name}" enviado para ${currentFolder.name}.`);
      await fetchFiles(token, currentFolder.id, appliedSearch);
    } catch (err) {
      handleDriveError(err, 'Não foi possível enviar o arquivo para o Google Drive.');
    } finally {
      setBusy(false);
    }
  };

  const buildBackupFilename = () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const safeCompany = company.name.replace(/[^\p{L}\p{N}_-]+/gu, '_');
    return `ALMOX_${safeCompany}_Backup_${dateStamp}.xlsx`;
  };

  const handleConfirmBackup = async () => {
    if (!token || !canExportReports) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const wb = XLSX.utils.book_new();

      const matRows = materials.map((m) => ({
        Código: m.code,
        Material: m.name,
        Categoria: m.category,
        Unidade: m.unit,
        Quantidade: m.quantity,
        Mínimo: m.minQuantity,
        Localização: formatLocation(m),
        Responsável: m.responsibleName,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(matRows), 'Materiais');

      const movRows = movements.map((mv) => ({
        Data: formatTimestamp(mv.createdAt),
        Código: mv.materialCode,
        Material: mv.materialName,
        Tipo: mv.type,
        Quantidade: mv.quantity,
        Unidade: mv.unit,
        SaldoAnterior: mv.previousBalance,
        SaldoPosterior: mv.newBalance,
        Motivo: mv.reason,
        Responsável: mv.responsibleName,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(movRows), 'Movimentações');

      const reqRows = requisitions.map((r) => ({
        Protocolo: r.number,
        Data: formatTimestamp(r.createdAt),
        Código: r.materialCode || '',
        Material: r.materialName,
        Quantidade: r.quantity,
        Unidade: r.unit,
        Status: r.status,
        LocalUso: r.usageLocation,
        Solicitante: r.requesterName,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(reqRows), 'Requisições');

      const onboxRows = onboxRequests.map((o) => ({
        Protocolo: o.number,
        Período: o.periodShortLabel,
        Data: formatTimestamp(o.createdAt),
        Código: o.materialCode || 'SEM CÓDIGO',
        Item: o.materialName,
        Quantidade: o.quantity,
        Unidade: o.unit,
        Status: o.status,
        Solicitante: o.requesterName,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(onboxRows), 'ONBOX');

      const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
      const mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      const blob = new Blob([arrayBuffer], { type: mimeType });
      const fileName = buildBackupFilename();

      await uploadBlobToDrive({
        token,
        name: fileName,
        blob,
        mimeType,
        parentId: currentFolder.id,
      });

      setBackupModalOpen(false);
      notify(`Backup "${fileName}" salvo em ${currentFolder.name}.`);
      await fetchFiles(token, currentFolder.id, appliedSearch);
    } catch (err) {
      handleDriveError(err, 'Não foi possível enviar o backup Excel para o Google Drive.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async (file: DriveFileItem) => {
    if (!token) return;
    setBusy(true);
    setErrorMsg('');
    try {
      await downloadDriveFile({ token, file });
      notify(`Download iniciado: "${file.name}".`);
    } catch (err) {
      handleDriveError(err, 'Não foi possível baixar o arquivo.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !renameTarget || !renameValue.trim()) return;
    setBusy(true);
    setErrorMsg('');
    try {
      await renameDriveFile({
        token,
        fileId: renameTarget.id,
        newName: renameValue.trim(),
      });
      notify(`"${renameTarget.name}" renomeado para "${renameValue.trim()}".`);
      setRenameTarget(null);
      setRenameValue('');
      await fetchFiles(token, currentFolder.id, appliedSearch);
    } catch (err) {
      handleDriveError(err, 'Não foi possível renomear o item no Google Drive.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmTrash = async () => {
    if (!token || !trashTarget) return;
    setBusy(true);
    setErrorMsg('');
    try {
      await trashDriveFile({
        token,
        fileId: trashTarget.id,
      });
      notify(`"${trashTarget.name}" movido para a lixeira do Google Drive.`);
      setTrashTarget(null);
      await fetchFiles(token, currentFolder.id, appliedSearch);
    } catch (err) {
      handleDriveError(err, 'Não foi possível mover o item para a lixeira.');
    } finally {
      setBusy(false);
    }
  };

  // Disconnected State — styled official Google connect gate (zero fake data)
  if (!token) {
    return (
      <div className="max-w-3xl space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-[#F1F3F6] tracking-[-0.01em]">Google Drive</h2>
          <p className="text-xs text-[#8E97A8] mt-0.5">
            Arquivos, documentos técnicos e backups do almoxarifado direto na sua conta Google
          </p>
        </div>

        <div className="corp-panel rounded-xl p-8 sm:p-10 space-y-6">
          <div className="w-12 h-12 rounded-xl bg-[#C8A86B]/12 border border-[#C8A86B]/35 flex items-center justify-center text-[#C8A86B]">
            <HardDrive className="w-6 h-6" />
          </div>

          <div className="space-y-2 max-w-xl">
            <h3 className="text-lg font-semibold text-[#F1F3F6]">
              {authExpired
                ? 'Sua sessão do Google Drive expirou'
                : 'Conectar ao Google Drive'}
            </h3>
            <p className="text-sm text-[#8E97A8] leading-relaxed">
              Com a sua permissão, o <strong className="text-[#F1F3F6]">ALMOX Inteligente</strong>{' '}
              acessa o Google Drive para navegar em pastas, enviar notas fiscais, laudos e manuais,
              baixar documentos e salvar backups em Excel dos registros reais de{' '}
              <strong className="text-[#F1F3F6]">{company.name}</strong>.
            </p>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <button
              type="button"
              disabled={connecting}
              onClick={handleConnect}
              className="inline-flex items-center gap-3 min-h-[44px] px-5 py-2.5 rounded-md bg-white text-[#1F1F1F] border border-[#DADCE0] text-sm font-medium hover:bg-[#F7F8F8] transition-colors disabled:opacity-60 cursor-pointer shadow-sm"
            >
              <svg
                className="w-4 h-4 shrink-0"
                viewBox="0 0 48 48"
                aria-hidden="true"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>{connecting ? 'Conectando…' : 'Conectar com Google'}</span>
            </button>
            <p className="text-[11px] text-[#7D8798]">
              A autorização fica apenas na memória desta sessão e é limpa ao sair da conta.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F1F3F6] tracking-[-0.01em]">Google Drive</h2>
          <p className="text-xs text-[#8E97A8] mt-0.5">
            Conectado como{' '}
            <span className="font-mono text-[#DEC28A]">{driveEmail || 'Conta Google'}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={handleFileUpload}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setNewFolderName('');
              setFolderModalOpen(true);
            }}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#11141B] border border-[#232A36] text-xs font-medium text-[#C6CDD8] hover:border-[#C8A86B]/50 hover:text-[#F1F3F6] disabled:opacity-50 cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5 text-[#C8A86B]" />
            <span>Nova pasta</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#11141B] border border-[#232A36] text-xs font-medium text-[#C6CDD8] hover:border-[#C8A86B]/50 hover:text-[#F1F3F6] disabled:opacity-50 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#C8A86B]" />
            <span>Enviar arquivo</span>
          </button>
          {canExportReports && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setBackupModalOpen(true)}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#C8A86B] text-[#0A0C10] text-xs font-semibold hover:bg-[#DEC28A] disabled:opacity-50 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Backup Excel no Drive</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDisconnect}
            title="Desconectar Google Drive"
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#11141B] border border-[#232A36] text-xs text-[#8E97A8] hover:text-[#FCA5A5] hover:border-[#EF4444]/40 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Desconectar</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs text-[#86EFAC]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchFiles(token, currentFolder.id, appliedSearch)}
            className="text-[#F1F3F6] underline shrink-0 cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Breadcrumbs + Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-[#11141B] border border-[#202632] rounded-lg p-3">
        <div className="flex items-center gap-1 flex-wrap text-xs">
          {breadcrumbs.map((crumb, idx) => (
            <React.Fragment key={`${crumb.id}-${idx}`}>
              {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-[#5E6778] shrink-0" />}
              <button
                type="button"
                onClick={() => handleBreadcrumbClick(idx)}
                className={`px-2 py-1 rounded-md cursor-pointer transition-colors ${
                  idx === breadcrumbs.length - 1 && !appliedSearch
                    ? 'text-[#DEC28A] font-semibold bg-[#171B24]'
                    : 'text-[#8E97A8] hover:text-[#F1F3F6] hover:bg-[#171B24]'
                }`}
              >
                {crumb.name}
              </button>
            </React.Fragment>
          ))}
          {appliedSearch && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-[#5E6778] shrink-0" />
              <span className="text-[#DEC28A] font-medium px-2 py-1">
                Busca: &quot;{appliedSearch}&quot;
              </span>
            </>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedSearch(searchQuery.trim());
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#7D8798] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar no Google Drive…"
              className="w-full min-h-[36px] pl-8 pr-8 py-1.5 rounded-md bg-[#0A0C10] border border-[#232A36] text-xs text-[#F1F3F6] placeholder:text-[#5E6778] focus:border-[#C8A86B] focus:outline-none"
            />
            {(searchQuery || appliedSearch) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setAppliedSearch('');
                }}
                className="p-1 text-[#7D8798] hover:text-[#F1F3F6] absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                aria-label="Limpar busca"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="min-h-[36px] px-3 rounded-md bg-[#171B24] border border-[#232A36] text-xs text-[#C6CDD8] hover:border-[#C8A86B]/50 cursor-pointer"
          >
            Buscar
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => fetchFiles(token, currentFolder.id, appliedSearch)}
            title="Atualizar"
            className="min-h-[36px] p-2 rounded-md bg-[#171B24] border border-[#232A36] text-[#8E97A8] hover:text-[#F1F3F6] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </form>
      </div>

      {/* File List */}
      <div className="bg-[#11141B] border border-[#202632] rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-5 space-y-3">
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className="h-10 rounded-md bg-[#171B24] animate-pulse"
              />
            ))}
          </div>
        ) : files.length === 0 ? (
          <div className="p-12 text-center">
            <HardDrive className="w-9 h-9 text-[#5E6778] mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-[#F1F3F6]">
              {appliedSearch ? 'Nenhum arquivo encontrado' : 'Esta pasta está vazia'}
            </h3>
            <p className="text-xs text-[#8E97A8] mt-1">
              {appliedSearch
                ? `Nenhum item do Google Drive corresponde a "${appliedSearch}".`
                : 'Crie uma pasta, envie um arquivo ou salve um backup Excel do almoxarifado aqui.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-[#202632] bg-[#0C0F14] text-[11px] font-medium uppercase tracking-[0.06em] text-[#7D8798]">
                  <th className="py-3 px-4">Nome</th>
                  <th className="py-3 px-4">Modificado em</th>
                  <th className="py-3 px-4 text-right">Tamanho</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A202B] text-xs">
                {files.map((item) => {
                  const isFolder = item.mimeType === FOLDER_MIME;
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-[#151922]/60 transition-colors"
                    >
                      <td className="py-3 px-4">
                        {isFolder ? (
                          <button
                            type="button"
                            onClick={() => handleOpenFolder(item)}
                            className="inline-flex items-center gap-2.5 text-left text-[#F1F3F6] hover:text-[#DEC28A] font-medium cursor-pointer"
                          >
                            {getFileIcon(item.mimeType)}
                            <span className="truncate max-w-[340px]">{item.name}</span>
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-2.5 text-[#F1F3F6]">
                            {getFileIcon(item.mimeType)}
                            <span className="truncate max-w-[340px] font-medium">
                              {item.name}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#8E97A8] tabular-nums whitespace-nowrap">
                        {formatDriveDate(item.modifiedTime)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#8E97A8] tabular-nums whitespace-nowrap">
                        {isFolder ? 'Pasta' : formatFileSize(item.size)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1">
                          {isSafeExternalUrl(item.webViewLink) && (
                            <a
                              href={item.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Abrir no Google Drive"
                              className="p-2 rounded-md text-[#8E97A8] hover:text-[#DEC28A] hover:bg-[#171B24]"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {!isFolder && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDownload(item)}
                              title="Baixar arquivo"
                              className="p-2 rounded-md text-[#8E97A8] hover:text-[#F1F3F6] hover:bg-[#171B24] disabled:opacity-40 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setRenameTarget(item);
                              setRenameValue(item.name);
                            }}
                            title="Renomear"
                            className="p-2 rounded-md text-[#8E97A8] hover:text-[#C8A86B] hover:bg-[#171B24] disabled:opacity-40 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setTrashTarget(item)}
                            title="Mover para a lixeira"
                            className="p-2 rounded-md text-[#8E97A8] hover:text-[#FCA5A5] hover:bg-[#171B24] disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Create Folder */}
      {folderModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateFolderSubmit}
            className="w-full max-w-md bg-[#11141B] border border-[#232A36] rounded-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#F1F3F6]">Nova pasta no Google Drive</h3>
              <button
                type="button"
                onClick={() => setFolderModalOpen(false)}
                className="p-1 text-[#8E97A8] hover:text-[#F1F3F6] cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#8E97A8]">
              Será criada dentro de <strong className="text-[#F1F3F6]">{currentFolder.name}</strong>.
            </p>
            <input
              type="text"
              required
              autoFocus
              maxLength={120}
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Ex.: Notas Fiscais 2026"
              className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0C10] border border-[#232A36] text-sm text-[#F1F3F6] focus:border-[#C8A86B] focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setFolderModalOpen(false)}
                className="px-4 py-2 rounded-md bg-[#161A22] border border-[#232A36] text-xs text-[#C6CDD8] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy || !newFolderName.trim()}
                className="px-4 py-2 rounded-md bg-[#C8A86B] text-[#0A0C10] text-xs font-semibold hover:bg-[#DEC28A] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Criando…' : 'Criar pasta'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Confirm Excel Backup Upload */}
      {backupModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#11141B] border border-[#232A36] rounded-lg p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#F1F3F6]">
              Salvar backup Excel no Google Drive
            </h3>
            <p className="text-xs text-[#8E97A8] leading-relaxed">
              Será gerado e enviado o arquivo{' '}
              <span className="font-mono text-[#DEC28A]">{buildBackupFilename()}</span> para a
              pasta <strong className="text-[#F1F3F6]">{currentFolder.name}</strong> contendo{' '}
              {materials.length} materiais, {movements.length} movimentações,{' '}
              {requisitions.length} requisições e {onboxRequests.length} solicitações ONBOX.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBackupModalOpen(false)}
                className="px-4 py-2 rounded-md bg-[#161A22] border border-[#232A36] text-xs text-[#C6CDD8] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmBackup}
                className="px-4 py-2 rounded-md bg-[#C8A86B] text-[#0A0C10] text-xs font-semibold hover:bg-[#DEC28A] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Enviando…' : 'Confirmar envio'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirm Rename */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmRename}
            className="w-full max-w-md bg-[#11141B] border border-[#232A36] rounded-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#F1F3F6]">Renomear item</h3>
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="p-1 text-[#8E97A8] hover:text-[#F1F3F6] cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#8E97A8]">
              Confirmar alteração do nome de{' '}
              <strong className="text-[#F1F3F6]">&quot;{renameTarget.name}&quot;</strong> no Google
              Drive:
            </p>
            <input
              type="text"
              required
              autoFocus
              maxLength={200}
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0C10] border border-[#232A36] text-sm text-[#F1F3F6] focus:border-[#C8A86B] focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="px-4 py-2 rounded-md bg-[#161A22] border border-[#232A36] text-xs text-[#C6CDD8] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy || !renameValue.trim() || renameValue.trim() === renameTarget.name}
                className="px-4 py-2 rounded-md bg-[#C8A86B] text-[#0A0C10] text-xs font-semibold hover:bg-[#DEC28A] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Salvando…' : 'Confirmar renomeação'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Confirm Move to Trash */}
      {trashTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#11141B] border border-[#232A36] rounded-lg p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#F1F3F6]">Mover para a lixeira</h3>
            <p className="text-xs text-[#8E97A8] leading-relaxed">
              Tem certeza de que deseja mover{' '}
              <strong className="text-[#F1F3F6]">&quot;{trashTarget.name}&quot;</strong> para a
              lixeira do seu Google Drive? Você poderá restaurá-lo pela lixeira do Drive se precisar.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTrashTarget(null)}
                className="px-4 py-2 rounded-md bg-[#161A22] border border-[#232A36] text-xs text-[#C6CDD8] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmTrash}
                className="px-4 py-2 rounded-md bg-[#EF4444] text-white text-xs font-semibold hover:bg-[#DC2626] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Movendo…' : 'Confirmar exclusão'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
