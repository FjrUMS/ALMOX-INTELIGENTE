import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X, Sparkles } from 'lucide-react';
import { TourStep } from '../data/tutorials';

interface SpotlightTourProps {
  open: boolean;
  steps: TourStep[];
  level: number;
  onFinish: () => void;
  onSkip: () => void;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function findVisibleTarget(selector: string): HTMLElement | null {
  const nodes = Array.from(document.querySelectorAll(`[data-tour="${selector}"]`)) as HTMLElement[];
  for (const node of nodes) {
    const rect = node.getBoundingClientRect();
    const style = window.getComputedStyle(node);
    if (
      rect.width > 0 &&
      rect.height > 0 &&
      style.visibility !== 'hidden' &&
      style.display !== 'none'
    ) {
      return node;
    }
  }
  return null;
}

export const SpotlightTour: React.FC<SpotlightTourProps> = ({
  open,
  steps,
  level,
  onFinish,
  onSkip,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });

  useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
  }, [open, steps]);

  const currentStep = steps[stepIndex];

  const measure = useCallback(() => {
    if (!open || !currentStep) {
      setRect(null);
      return;
    }
    setViewport({ w: window.innerWidth, h: window.innerHeight });
    const el = findVisibleTarget(currentStep.target);
    if (!el) {
      setRect(null);
      return;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    const r = el.getBoundingClientRect();
    const pad = 6;
    setRect({
      top: Math.max(4, r.top - pad),
      left: Math.max(4, r.left - pad),
      width: Math.min(window.innerWidth - 8, r.width + pad * 2),
      height: Math.min(window.innerHeight - 8, r.height + pad * 2),
    });
  }, [open, currentStep]);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    if (!open) return;
    const onResize = () => measure();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSkip();
      if (e.key === 'ArrowRight') {
        if (stepIndex >= steps.length - 1) onFinish();
        else setStepIndex((i) => i + 1);
      }
      if (e.key === 'ArrowLeft' && stepIndex > 0) {
        setStepIndex((i) => i - 1);
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    window.addEventListener('keydown', onKey);
    const t = window.setTimeout(measure, 180);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(t);
    };
  }, [open, measure, onSkip, onFinish, stepIndex, steps.length]);

  if (!open || !currentStep) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;
  const cardWidth = Math.min(360, viewport.w - 32);

  // Position tooltip cleanly beside or below the highlighted control; fallback to center
  let cardStyle: React.CSSProperties;
  if (rect && viewport.w >= 768) {
    const rightSpace = viewport.w - (rect.left + rect.width);
    if (rightSpace >= cardWidth + 28) {
      cardStyle = {
        position: 'fixed',
        top: Math.max(16, Math.min(viewport.h - 260, rect.top - 8)),
        left: rect.left + rect.width + 18,
        width: cardWidth,
      };
    } else {
      cardStyle = {
        position: 'fixed',
        top:
          rect.top + rect.height + 240 < viewport.h
            ? rect.top + rect.height + 16
            : Math.max(16, rect.top - 220),
        left: Math.max(16, Math.min(viewport.w - cardWidth - 16, rect.left)),
        width: cardWidth,
      };
    }
  } else {
    cardStyle = {
      position: 'fixed',
      left: '50%',
      top: '50%',
      transform: 'translate(-50%, -50%)',
      width: cardWidth,
    };
  }

  return (
    <div className="fixed inset-0 z-[100] pointer-events-auto" role="dialog" aria-modal="true">
      {/* Dark backdrop or spotlight cutout */}
      {rect ? (
        <>
          <div
            className="fixed inset-0 bg-transparent"
            onClick={(e) => e.stopPropagation()}
          />
          <div
            className="fixed rounded-lg border-2 border-[#C8A86B] pointer-events-none transition-all duration-200 ease-out"
            style={{
              top: rect.top,
              left: rect.left,
              width: rect.width,
              height: rect.height,
              boxShadow: '0 0 0 9999px rgba(5, 7, 11, 0.78), 0 0 24px rgba(200, 168, 107, 0.35)',
            }}
          />
        </>
      ) : (
        <div className="fixed inset-0 bg-[#05070B]/80 backdrop-blur-[1px]" />
      )}

      {/* Floating Tour Card */}
      <div
        style={cardStyle}
        className="z-[101] bg-[#11141B] border border-[#C8A86B]/45 rounded-2xl p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-[#C8A86B]/15 border border-[#C8A86B]/30 flex items-center justify-center shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-[#C8A86B]" />
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#DEC28A]">
              Nível {level} · Passo {stepIndex + 1} de {steps.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onSkip}
            title="Pular tutorial"
            className="p-1 text-[#7D8798] hover:text-[#F1F3F6] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-base font-semibold text-[#F1F3F6]">{currentStep.title}</h3>
          <p className="text-xs text-[#C6CDD8] leading-relaxed">{currentStep.description}</p>
          {!rect && (
            <p className="text-[11px] text-[#8E97A8] pt-1">
              {currentStep.mobileHint || 'Você encontra esta opção no Menu lateral do aplicativo.'}
            </p>
          )}
        </div>

        {/* Progress dots */}
        <div className="flex items-center gap-1.5">
          {steps.map((s, idx) => (
            <span
              key={s.id}
              className={`h-1 rounded-full transition-all ${
                idx === stepIndex
                  ? 'w-5 bg-[#C8A86B]'
                  : idx < stepIndex
                  ? 'w-2 bg-[#C8A86B]/45'
                  : 'w-2 bg-[#232A36]'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={onSkip}
            className="text-xs font-medium text-[#8E97A8] hover:text-[#F1F3F6] cursor-pointer"
          >
            Pular tutorial
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#161A22] border border-[#232A36] text-xs font-medium text-[#C6CDD8] hover:text-[#F1F3F6] cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Anterior</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLast) onFinish();
                else setStepIndex((i) => i + 1);
              }}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#C8A86B] text-[#0A0C10] text-xs font-semibold hover:bg-[#DEC28A] cursor-pointer"
            >
              <span>{isLast ? 'Concluir' : 'Próximo'}</span>
              {!isLast && <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
