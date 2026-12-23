import React, { useEffect, useRef, useState } from 'react';
import { Upload, Trash2, CheckCircle2, AlertCircle, Copy, Check, KeyRound, Image as ImageIcon } from 'lucide-react';
import { Company } from '../types/almox';
import {
  recordAuditLog,
  updateCompanyBackgroundImage,
  updateCompanyInviteCode,
  updateCompanySettings,
} from '../lib/almoxService';
import { formatFirestoreErrorMessage } from '../lib/firebase';

interface CompanyBrandInviteViewProps {
  company: Company;
  actorUid: string;
  actorName: string;
  canEditBackground?: boolean;
}

const MAX_BG_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_BG_DATA_URL_LENGTH = 250000;
const ALLOWED_BG_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const ALLOWED_BG_EXT = /\.(png|jpe?g|webp)$/i;

function optimizeBackgroundToDataUrl(file: File): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo selecionado.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('O arquivo enviado não é uma imagem válida.'));
      img.onload = () => {
        const sizeSteps = [1280, 1024, 860, 720];
        const qualitySteps = [0.72, 0.6, 0.48, 0.36];
        let bestData = '';
        let bestW = img.width;
        let bestH = img.height;

        for (const maxSide of sizeSteps) {
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const width = Math.max(1, Math.round(img.width * scale));
          const height = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Não foi possível preparar a imagem para otimização.'));
            return;
          }
          // Solid dark base avoids transparent PNG areas turning bright on JPEG fallback
          ctx.fillStyle = '#0A0C10';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          for (const q of qualitySteps) {
            const webp = canvas.toDataURL('image/webp', q);
            if (webp.startsWith('data:image/webp') && webp.length <= MAX_BG_DATA_URL_LENGTH) {
              resolve({ dataUrl: webp, width, height });
              return;
            }
            const jpeg = canvas.toDataURL('image/jpeg', q);
            if (jpeg.length <= MAX_BG_DATA_URL_LENGTH) {
              resolve({ dataUrl: jpeg, width, height });
              return;
            }
            bestData = jpeg;
            bestW = width;
            bestH = height;
          }
        }

        if (bestData.length <= MAX_BG_DATA_URL_LENGTH) {
          resolve({ dataUrl: bestData, width: bestW, height: bestH });
          return;
        }
        reject(
          new Error('A imagem é muito detalhada e ultrapassou o limite após otimização. Escolha uma imagem menor ou mais simples.')
        );
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const DEFAULT_EMBLEM = '/src/assets/images/almox_emblem_icon_1797879152334.jpg';

function resizeImageToDataUrl(file: File, maxSize = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo selecionado.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('O arquivo enviado não é uma imagem válida.'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Erro ao preparar a imagem.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        // Prefer PNG for transparency if small, otherwise compressed WebP/JPEG
        const pngData = canvas.toDataURL('image/png');
        if (pngData.length <= 150000) {
          resolve(pngData);
          return;
        }
        const webpData = canvas.toDataURL('image/webp', 0.85);
        if (webpData.length <= 180000) {
          resolve(webpData);
          return;
        }
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const CompanyBrandInviteView: React.FC<CompanyBrandInviteViewProps> = ({
  company,
  actorUid,
  actorName,
  canEditBackground = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const [logoUrl, setLogoUrl] = useState(company.logoUrl || '');
  const [urlInput, setUrlInput] = useState(
    company.logoUrl && company.logoUrl.startsWith('http') ? company.logoUrl : ''
  );
  const [savingLogo, setSavingLogo] = useState(false);
  const [logoSuccess, setLogoSuccess] = useState('');
  const [logoError, setLogoError] = useState('');

  const [savingBg, setSavingBg] = useState(false);
  const [bgSuccess, setBgSuccess] = useState('');
  const [bgError, setBgError] = useState('');

  const [inviteCode, setInviteCode] = useState(company.inviteCode || '');
  const [savingCode, setSavingCode] = useState(false);
  const [codeSuccess, setCodeSuccess] = useState('');
  const [codeError, setCodeError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setLogoUrl(company.logoUrl || '');
    setUrlInput(company.logoUrl && company.logoUrl.startsWith('http') ? company.logoUrl : '');
  }, [company.logoUrl]);

  useEffect(() => {
    setInviteCode(company.inviteCode || '');
  }, [company.inviteCode]);

  const handleBackgroundFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBgError('');
    setBgSuccess('');

    const validType = ALLOWED_BG_TYPES.has(file.type) || ALLOWED_BG_EXT.test(file.name);
    if (!validType) {
      setBgError('Formato inválido. Envie apenas imagens PNG, JPG ou WEBP.');
      if (bgFileInputRef.current) bgFileInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_BG_FILE_BYTES) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1).replace('.', ',');
      setBgError(`O arquivo tem ${sizeMb} MB e excede o limite de 5 MB. Escolha uma imagem menor.`);
      if (bgFileInputRef.current) bgFileInputRef.current.value = '';
      return;
    }

    setSavingBg(true);
    try {
      const { dataUrl, width, height } = await optimizeBackgroundToDataUrl(file);
      await updateCompanyBackgroundImage({
        companyId: company.id,
        backgroundUrl: dataUrl,
        actorUid,
        actorName,
        detail: `${width}×${height}px`,
      });
      setBgSuccess('Imagem de fundo salva e aplicada imediatamente para todos os usuários.');
      setTimeout(() => setBgSuccess(''), 4500);
    } catch (err) {
      setBgError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para alterar a imagem de fundo.',
          fallbackMessage: 'Não foi possível enviar a imagem de fundo.',
        })
      );
    } finally {
      setSavingBg(false);
      if (bgFileInputRef.current) bgFileInputRef.current.value = '';
    }
  };

  const handleRemoveBackground = async () => {
    setSavingBg(true);
    setBgError('');
    setBgSuccess('');
    try {
      await updateCompanyBackgroundImage({
        companyId: company.id,
        backgroundUrl: '',
        actorUid,
        actorName,
      });
      setBgSuccess('Imagem de fundo removida. O visual escuro padrão foi restaurado.');
      setTimeout(() => setBgSuccess(''), 4500);
    } catch (err) {
      setBgError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para remover a imagem de fundo.',
          fallbackMessage: 'Não foi possível remover a imagem de fundo.',
        })
      );
    } finally {
      setSavingBg(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError('');
    setLogoSuccess('');
    if (!file.type.startsWith('image/')) {
      setLogoError('Selecione um arquivo de imagem (PNG, JPG, WebP ou SVG).');
      return;
    }
    try {
      const dataUrl = await resizeImageToDataUrl(file, 256);
      if (dataUrl.length > 195000) {
        setLogoError('A imagem ficou muito grande mesmo após compactação. Tente um arquivo menor.');
        return;
      }
      setLogoUrl(dataUrl);
      setUrlInput('');
    } catch (err) {
      setLogoError(
        formatFirestoreErrorMessage(err, {
          fallbackMessage: 'Erro ao processar a imagem.',
        })
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplyUrl = () => {
    setLogoError('');
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed)) {
      setLogoError('A URL da logo precisa começar com https:// ou http://');
      return;
    }
    setLogoUrl(trimmed);
  };

  const handleSaveLogo = async () => {
    setSavingLogo(true);
    setLogoError('');
    setLogoSuccess('');
    try {
      await updateCompanySettings(company.id, { logoUrl: logoUrl.trim() });
      await recordAuditLog(
        company.id,
        actorUid,
        actorName,
        logoUrl.trim() ? 'LOGO_ALTERADA' : 'LOGO_REMOVIDA',
        'company',
        company.id,
        logoUrl.trim()
          ? 'Logo da empresa atualizada.'
          : 'Logo da empresa removida (retorno ao emblema padrão).'
      );
      setLogoSuccess(
        logoUrl.trim()
          ? 'Logo da empresa salva e aplicada em todos os dispositivos.'
          : 'Logo removida. O emblema padrão voltou a ser exibido.'
      );
      setTimeout(() => setLogoSuccess(''), 4000);
    } catch (err) {
      setLogoError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para alterar a logo da empresa.',
          fallbackMessage: 'Erro ao salvar a logo.',
        })
      );
    } finally {
      setSavingLogo(false);
    }
  };

  const handleRemoveLogo = async () => {
    setLogoUrl('');
    setUrlInput('');
    setSavingLogo(true);
    setLogoError('');
    setLogoSuccess('');
    try {
      await updateCompanySettings(company.id, { logoUrl: '' });
      await recordAuditLog(
        company.id,
        actorUid,
        actorName,
        'LOGO_REMOVIDA',
        'company',
        company.id,
        'Logo da empresa removida (retorno ao emblema padrão).'
      );
      setLogoSuccess('Logo removida. O emblema padrão voltou a ser exibido.');
      setTimeout(() => setLogoSuccess(''), 4000);
    } catch (err) {
      setLogoError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para remover a logo da empresa.',
          fallbackMessage: 'Erro ao remover a logo.',
        })
      );
    } finally {
      setSavingLogo(false);
    }
  };

  const handleSaveInviteCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCode(true);
    setCodeError('');
    setCodeSuccess('');
    try {
      const updated = await updateCompanyInviteCode({
        company,
        newInviteCode: inviteCode,
        actorUid,
        actorName,
      });
      setInviteCode(updated);
      setCodeSuccess(`Código de convite atualizado para "${updated}".`);
      setTimeout(() => setCodeSuccess(''), 4000);
    } catch (err) {
      setCodeError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para alterar o código de convite.',
          fallbackMessage: 'Não foi possível alterar o código.',
        })
      );
    } finally {
      setSavingCode(false);
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(company.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const normalizedPreview = inviteCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 24);

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-semibold text-[#F2F4F7]">Logo e Código de Convite</h2>
        <p className="text-xs text-[#8C95A6] mt-0.5">
          Área exclusiva do administrador para personalizar a identidade visual e o código de acesso da empresa
        </p>
      </div>

      {/* Logo Card */}
      <section className="bg-[#12151B] border border-[#242934] rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2 pb-3 border-b border-[#242934]">
          <ImageIcon className="w-4 h-4 text-[#C9A45C]" />
          <h3 className="text-base font-semibold text-[#F2F4F7]">Logo da empresa</h3>
        </div>

        {logoSuccess && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs text-[#86EFAC]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{logoSuccess}</span>
          </div>
        )}
        {logoError && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{logoError}</span>
          </div>
        )}

        <div className="grid md:grid-cols-12 gap-6 items-start">
          {/* Preview */}
          <div className="md:col-span-4 space-y-3">
            <p className="text-xs text-[#8C95A6]">Pré-visualização no sistema</p>
            <div className="p-4 rounded-xl bg-[#090B0E] border border-[#242934] flex items-center gap-3">
              <img
                src={logoUrl || DEFAULT_EMBLEM}
                alt={company.name}
                className="w-12 h-12 rounded-lg object-cover border border-[#C9A45C]/40 shrink-0 bg-[#12151B]"
                referrerPolicy="no-referrer"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#F2F4F7] truncate">{company.name}</p>
                <p className="text-[11px] font-mono text-[#C9A45C]">ALMOX Inteligente</p>
              </div>
            </div>
            <p className="text-[11px] text-[#5B6475]">
              A imagem enviada é redimensionada automaticamente para carregamento rápido em notebooks e celulares.
            </p>
          </div>

          {/* Controls */}
          <div className="md:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#181C24] border border-[#C9A45C]/50 text-xs font-semibold text-[#DDBB73] hover:bg-[#C9A45C]/10 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Enviar imagem do dispositivo
              </button>
              {logoUrl && (
                <button
                  type="button"
                  disabled={savingLogo}
                  onClick={handleRemoveLogo}
                  className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/20 cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-4 h-4" />
                  Remover logo
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
                Ou informe uma URL pública de imagem
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://exemplo.com/logo.png"
                  className="flex-1 min-h-[42px] px-3.5 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7]"
                />
                <button
                  type="button"
                  onClick={handleApplyUrl}
                  className="px-4 py-2 rounded-lg bg-[#181C24] border border-[#242934] text-xs font-medium text-[#F2F4F7] hover:border-[#C9A45C]/40 cursor-pointer shrink-0"
                >
                  Visualizar
                </button>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                disabled={savingLogo}
                onClick={handleSaveLogo}
                className="min-h-[44px] px-6 py-2.5 rounded-lg bg-[#C9A45C] text-[#090B0E] text-sm font-semibold hover:bg-[#DDBB73] disabled:opacity-60 cursor-pointer"
              >
                {savingLogo ? 'Salvando…' : 'Salvar logo da empresa'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Background Image Card (exclusivo Níveis 1 e 2) */}
      {canEditBackground && (
        <section className="bg-[#12151B] border border-[#242934] rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#242934]">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#C9A45C]" />
              <h3 className="text-base font-semibold text-[#F2F4F7]">Imagem de fundo</h3>
            </div>
            <span className="text-[11px] font-mono text-[#7D8798]">
              Níveis 1 e 2 · PNG, JPG ou WEBP (máx. 5 MB)
            </span>
          </div>

          {bgSuccess && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs text-[#86EFAC]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{bgSuccess}</span>
            </div>
          )}
          {bgError && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{bgError}</span>
            </div>
          )}

          <div className="grid md:grid-cols-12 gap-6 items-start">
            {/* Compact Preview */}
            <div className="md:col-span-4 space-y-2.5">
              <p className="text-xs text-[#8C95A6]">Prévia da imagem atual</p>
              <div className="relative h-24 rounded-lg bg-[#0A0C10] border border-[#242934] overflow-hidden flex items-center justify-center">
                {company.backgroundUrl ? (
                  <>
                    <img
                      src={company.backgroundUrl}
                      alt="Prévia da imagem de fundo"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-[#0A0C10]/35" />
                  </>
                ) : (
                  <p className="text-[11px] text-[#667085] px-3 text-center">
                    Fundo escuro padrão ativo
                  </p>
                )}
              </div>
            </div>

            {/* Controls */}
            <div className="md:col-span-8 space-y-3">
              <p className="text-xs text-[#8C95A6] leading-relaxed">
                A imagem fica fixa atrás de todas as telas com opacidade bem sutil e proporcional
                (sem distorcer e sem atrapalhar a leitura), sendo otimizada automaticamente antes
                de salvar no servidor.
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <input
                  ref={bgFileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleBackgroundFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={savingBg}
                  onClick={() => bgFileInputRef.current?.click()}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9A45C] text-[#090B0E] text-xs font-semibold hover:bg-[#DDBB73] disabled:opacity-60 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  {savingBg
                    ? 'Otimizando e salvando…'
                    : company.backgroundUrl
                    ? 'Trocar imagem de fundo'
                    : 'Enviar imagem de fundo'}
                </button>
                {company.backgroundUrl && (
                  <button
                    type="button"
                    disabled={savingBg}
                    onClick={handleRemoveBackground}
                    className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/20 cursor-pointer disabled:opacity-60"
                  >
                    <Trash2 className="w-4 h-4" />
                    Remover fundo
                  </button>
                )}
              </div>

              <p className="text-[11px] text-[#5B6475]">
                Toda troca ou remoção fica registrada automaticamente no Histórico.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Invite Code Card */}
      <form
        onSubmit={handleSaveInviteCode}
        className="bg-[#12151B] border border-[#242934] rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#242934]">
          <h3 className="text-base font-semibold text-[#F2F4F7] flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#C9A45C]" />
            Código de convite personalizado
          </h3>
          <button
            type="button"
            onClick={handleCopyCode}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#090B0E] border border-[#242934] text-xs font-mono text-[#DDBB73] hover:border-[#C9A45C]/40 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>Atual: {company.inviteCode}</span>
          </button>
        </div>

        {codeSuccess && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs text-[#86EFAC]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{codeSuccess}</span>
          </div>
        )}
        {codeError && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{codeError}</span>
          </div>
        )}

        <div className="space-y-2 max-w-md">
          <label className="block text-xs font-medium text-[#8C95A6]">
            Escolha o novo código de convite da empresa
          </label>
          <input
            type="text"
            required
            maxLength={24}
            value={inviteCode}
            onChange={(e) =>
              setInviteCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))
            }
            placeholder="Ex.: ALMOX-2026"
            className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-base font-mono tracking-wider text-[#DDBB73] focus:border-[#C9A45C] focus:outline-none"
          />
          <p className="text-xs text-[#8C95A6]">
            Use de 4 a 24 caracteres (letras maiúsculas, números ou hífen). Ao alterar, o código
            anterior deixa de funcionar imediatamente para novas solicitações de acesso.
          </p>
        </div>

        <button
          type="submit"
          disabled={savingCode || normalizedPreview.length < 4 || normalizedPreview === company.inviteCode}
          className="min-h-[44px] px-6 py-2.5 rounded-lg bg-[#C9A45C] text-[#090B0E] text-sm font-semibold hover:bg-[#DDBB73] disabled:opacity-50 cursor-pointer"
        >
          {savingCode ? 'Atualizando…' : 'Salvar novo código de convite'}
        </button>
      </form>
    </div>
  );
};
