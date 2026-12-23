import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, MoreVertical, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

function getInstallUrl(): string {
  if (typeof window === 'undefined') return '';
  if (window.location.hostname.startsWith('ais-dev-')) {
    return window.location.origin.replace('://ais-dev-', '://ais-pre-');
  }
  return window.location.origin;
}

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) return null;

  const installUrl = getInstallUrl();

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(installUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded-lg border border-[#C9A45C]/50 bg-[#C9A45C]/10 text-[#DDBB73] hover:bg-[#C9A45C]/20 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-2 text-xs font-medium' : 'w-full px-3.5 py-2.5 text-xs font-semibold'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'Instalar' : 'Instalar aplicativo'}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`inline-flex items-center justify-center gap-2 rounded-lg border border-[#242934] bg-[#181C24] text-[#F2F4F7] hover:border-[#C9A45C]/50 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-2 text-xs font-medium' : 'w-full px-3.5 py-2.5 text-xs font-medium'
        }`}
      >
        <Smartphone className="w-3.5 h-3.5 text-[#C9A45C] shrink-0" />
        <span>{compact ? 'Instalar' : isIOS ? 'Instalar no iPhone / iPad' : 'Instalar no celular'}</span>
      </button>

      {showGuide &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full max-w-md rounded-xl bg-[#12151B] border border-[#242934] p-6 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-semibold text-[#F2F4F7]">
                  {isIOS ? 'Instalar no iPhone / iPad' : 'Instalar no celular'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="p-1.5 rounded-lg text-[#8C95A6] hover:text-[#F2F4F7] hover:bg-[#181C24] cursor-pointer"
                  aria-label="Fechar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isIOS ? (
                <ol className="space-y-3 text-sm text-[#8C95A6] leading-relaxed">
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono text-[#C9A45C] font-semibold">1.</span>
                    <span>
                      Abra o link do sistema no <strong className="text-[#F2F4F7]">Safari</strong> e toque em{' '}
                      <strong className="text-[#F2F4F7]">Compartilhar</strong>{' '}
                      <Share className="inline w-3.5 h-3.5 text-[#C9A45C] mx-0.5" />.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono text-[#C9A45C] font-semibold">2.</span>
                    <span>
                      Role para baixo e toque em <strong className="text-[#F2F4F7]">Adicionar à Tela de Início</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono text-[#C9A45C] font-semibold">3.</span>
                    <span>
                      Confirme em <strong className="text-[#F2F4F7]">Adicionar</strong> para abrir como aplicativo.
                    </span>
                  </li>
                </ol>
              ) : (
                <div className="space-y-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#C9A45C] mb-2">
                      Android (Google Chrome)
                    </p>
                    <ol className="space-y-2.5 text-sm text-[#8C95A6] leading-relaxed">
                      <li className="flex items-start gap-2.5">
                        <span className="font-mono text-[#C9A45C] font-semibold">1.</span>
                        <span>
                          Abra o link abaixo diretamente no <strong className="text-[#F2F4F7]">Chrome</strong> do celular.
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="font-mono text-[#C9A45C] font-semibold">2.</span>
                        <span>
                          Toque no menu <MoreVertical className="inline w-3.5 h-3.5 text-[#C9A45C] -mt-0.5" /> no canto superior direito.
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="font-mono text-[#C9A45C] font-semibold">3.</span>
                        <span>
                          Selecione <strong className="text-[#F2F4F7]">Instalar aplicativo</strong> ou{' '}
                          <strong className="text-[#F2F4F7]">Adicionar à tela inicial</strong>.
                        </span>
                      </li>
                    </ol>
                  </div>

                  <div className="rounded-lg border border-[#242934] bg-[#0F1218] p-3">
                    <p className="text-xs text-[#8C95A6] mb-1.5">Link do aplicativo:</p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 truncate text-xs text-[#F2F4F7] font-mono">{installUrl}</code>
                      <button
                        type="button"
                        onClick={handleCopyUrl}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#242934] bg-[#181C24] text-xs font-medium text-[#F2F4F7] hover:border-[#C9A45C]/50 transition-colors cursor-pointer shrink-0"
                      >
                        {copied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#C9A45C]" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-[#8C95A6]" />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="border-t border-[#242934] pt-3">
                    <p className="text-xs font-semibold text-[#F2F4F7] mb-1">Publicação na Play Store e App Store</p>
                    <p className="text-xs text-[#8C95A6] leading-relaxed">
                      O app já está preparado como aplicativo instalável (PWA). Para publicar na{' '}
                      <strong className="text-[#F2F4F7]">Google Play Store</strong> (gerando APK/AAB assinado), use o link
                      acima em <strong className="text-[#DDBB73]">pwabuilder.com</strong>. Para{' '}
                      <strong className="text-[#F2F4F7]">Apple App Store</strong> (e também Android nativo), o projeto já
                      inclui o arquivo <code className="text-[#F2F4F7]">capacitor.config.json</code> pronto para empacotar.
                    </p>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-6 w-full py-2.5 rounded-lg bg-[#C9A45C] text-[#090B0E] text-sm font-semibold hover:bg-[#DDBB73] transition-colors cursor-pointer"
              >
                Entendi
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="alert"
      className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-lg bg-[#2A1D0A] border border-[#E5A93C] text-[#FDE68A] text-xs font-medium shadow-xl max-w-[92vw]"
    >
      <WifiOff className="w-4 h-4 shrink-0 text-[#E5A93C]" />
      <span>Sem conexão com a internet. Não é possível sincronizar movimentações até reconectar.</span>
    </div>
  );
};
