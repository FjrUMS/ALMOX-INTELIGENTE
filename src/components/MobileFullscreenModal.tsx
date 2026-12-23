import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface MobileFullscreenModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  footer: React.ReactNode;
  children: React.ReactNode;
  /** Desktop max-width class, e.g. 'sm:max-w-2xl' or 'sm:max-w-xl' */
  maxWidthClass?: string;
  /** Desktop max-height class, e.g. 'sm:max-h-[92vh]' or 'sm:max-h-[90vh]' */
  maxHeightClass?: string;
  /** Optional custom panel/border styling to match section surface tokens */
  surfaceClassName?: string;
  headerBorderClassName?: string;
  footerBorderClassName?: string;
  /** Optional form props if body should be wrapped in a scrollable <form> */
  formId?: string;
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
}

export const MobileFullscreenModal: React.FC<MobileFullscreenModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  footer,
  children,
  maxWidthClass = 'sm:max-w-2xl',
  maxHeightClass = 'sm:max-h-[92vh]',
  surfaceClassName = 'bg-[#12151B] sm:border-[#242934] sm:rounded-xl',
  headerBorderClassName = 'border-[#242934]',
  footerBorderClassName = 'border-[#242934]',
  formId,
  onSubmit,
}) => {
  const [mobileViewportStyle, setMobileViewportStyle] = useState<React.CSSProperties | undefined>(
    undefined
  );

  useEffect(() => {
    if (!open) {
      setMobileViewportStyle(undefined);
      return;
    }

    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';

    const updateViewport = () => {
      if (window.innerWidth >= 640) {
        setMobileViewportStyle(undefined);
        return;
      }
      const vv = window.visualViewport;
      if (vv) {
        setMobileViewportStyle({
          height: `${Math.round(vv.height)}px`,
          top: `${Math.round(vv.offsetTop)}px`,
          bottom: 'auto',
        });
      } else {
        setMobileViewportStyle({
          height: '100dvh',
          top: '0px',
          bottom: 'auto',
        });
      }
    };

    updateViewport();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateViewport);
    vv?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', updateViewport);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.overscrollBehavior = prevOverscroll;
      vv?.removeEventListener('resize', updateViewport);
      vv?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('resize', updateViewport);
    };
  }, [open]);

  if (!open) return null;

  const handleFocusCapture = (e: React.FocusEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (!target || typeof target.scrollIntoView !== 'function') return;
    if (window.innerWidth < 640) {
      window.setTimeout(() => {
        target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 220);
    }
  };

  const bgOnlyClass = surfaceClassName.split(' ').find((c) => c.startsWith('bg-')) || 'bg-[#12151B]';

  return createPortal(
    <div
      style={mobileViewportStyle}
      className={`fixed inset-0 z-50 flex flex-col sm:items-center sm:justify-center ${bgOnlyClass} sm:bg-black/75 p-0 sm:p-4 overflow-hidden sm:overflow-y-auto`}
    >
      <div
        className={`w-full h-full sm:h-auto ${maxHeightClass} ${maxWidthClass} ${surfaceClassName} border-0 sm:border rounded-none flex flex-col overflow-hidden`}
      >
        {/* Fixed Header */}
        <div
          className={`shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 pb-4 pt-[max(1rem,env(safe-area-inset-top))] sm:py-4 border-b ${headerBorderClassName} ${bgOnlyClass}`}
        >
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-[#F2F4F7] truncate">{title}</h3>
            {subtitle && (
              <p className="text-xs text-[#8C95A6] mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="shrink-0 p-2 -mr-1.5 rounded-lg text-[#8C95A6] hover:text-[#F2F4F7] hover:bg-[#181C24] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        {formId ? (
          <form
            id={formId}
            onSubmit={onSubmit}
            onFocusCapture={handleFocusCapture}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-5 space-y-5 sm:space-y-4"
          >
            {children}
          </form>
        ) : (
          <div
            onFocusCapture={handleFocusCapture}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-5 space-y-5 sm:space-y-4"
          >
            {children}
          </div>
        )}

        {/* Fixed Footer */}
        <div
          className={`shrink-0 flex items-center sm:justify-end gap-3 px-4 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:py-4 border-t ${footerBorderClassName} ${bgOnlyClass}`}
        >
          {footer}
        </div>
      </div>
    </div>,
    document.body
  );
};
