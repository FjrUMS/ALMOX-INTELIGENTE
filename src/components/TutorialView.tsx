import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Info,
  Lightbulb,
  Play,
  Search,
  Shield,
} from 'lucide-react';
import { AccessLevel } from '../types/almox';
import { LEVEL_TUTORIALS, TUTORIAL_CONTENT_DRAFT } from '../data/tutorials';

interface TutorialViewProps {
  actorLevel: AccessLevel;
  onStartTour: () => void;
}

export const TutorialView: React.FC<TutorialViewProps> = ({ actorLevel, onStartTour }) => {
  const content = LEVEL_TUTORIALS[actorLevel];
  const [search, setSearch] = useState('');
  const [openTopicId, setOpenTopicId] = useState<string>(content.guideTopics[0]?.id || '');

  const filteredTopics = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return content.guideTopics;
    return content.guideTopics.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q) ||
        t.bullets.some((b) => b.toLowerCase().includes(q))
    );
  }, [content.guideTopics, search]);

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-bold text-[#F1F3F6]">{content.headline}</h2>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-lg bg-[#C8A86B]/15 text-[#E5C98E] border border-[#C8A86B]/30">
              <Shield className="w-3.5 h-3.5" />
              Nível {actorLevel}
            </span>
          </div>
          <p className="text-sm text-[#A5AEBD] mt-1.5 leading-relaxed">{content.intro}</p>
        </div>

        <button
          type="button"
          onClick={onStartTour}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#C8A86B] text-[#0A0C10] text-xs font-semibold hover:bg-[#DEC28A] transition-colors shrink-0 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          <span>Iniciar tutorial guiado</span>
        </button>
      </div>

      {TUTORIAL_CONTENT_DRAFT && (
        <div className="rounded-xl bg-[#11141B] border border-[#C8A86B]/35 px-4 py-3 flex items-start gap-2.5 text-xs text-[#DEC28A] leading-relaxed">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#C8A86B]" />
          <span>
            <strong>Rascunho para revisão:</strong> os textos deste guia foram estruturados apenas
            com os recursos do <strong>Nível {actorLevel}</strong> e podem ser revisados ou
            ajustados a qualquer momento pelo responsável do app.
          </span>
        </div>
      )}

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[#7D8798] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar assunto neste guia…"
          className="w-full min-h-[40px] pl-10 pr-4 py-2 rounded-xl bg-[#11141B] border border-[#232A36] text-sm text-[#F1F3F6] focus:outline-none focus:border-[#C8A86B]/70"
        />
      </div>

      {/* Topics Accordion */}
      <div className="space-y-3">
        {filteredTopics.length === 0 ? (
          <div className="bg-[#11141B] border border-[#202632] rounded-xl p-10 text-center">
            <BookOpen className="w-8 h-8 text-[#C8A86B]/55 mx-auto mb-2" />
            <p className="text-sm text-[#8E97A8]">Nenhum tópico encontrado para sua busca.</p>
          </div>
        ) : (
          filteredTopics.map((topic, idx) => {
            const isOpen = openTopicId === topic.id || search.trim().length > 0;
            return (
              <div
                key={topic.id}
                className="bg-[#11141B] border border-[#202632] rounded-2xl overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenTopicId(isOpen && search.trim().length === 0 ? '' : topic.id)}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#151922]/60 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-mono text-[#C8A86B] mb-0.5">
                      Tópico {idx + 1}
                    </p>
                    <h3 className="text-sm font-semibold text-[#F1F3F6]">{topic.title}</h3>
                    <p className="text-xs text-[#8E97A8] mt-0.5">{topic.summary}</p>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-[#8E97A8] shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#8E97A8] shrink-0" />
                  )}
                </button>

                {isOpen && (
                  <div className="px-5 pb-5 pt-1 border-t border-[#1D2330] space-y-3">
                    <ul className="space-y-2 pt-2">
                      {topic.bullets.map((line, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-2.5 text-xs text-[#D6DBE4] leading-relaxed"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C8A86B] shrink-0 mt-1.5" />
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>

                    {topic.tip && (
                      <div className="rounded-xl bg-[#0B0D12] border border-[#232A36] px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#C6CDD8]">
                        <Lightbulb className="w-4 h-4 text-[#C8A86B] shrink-0 mt-0.5" />
                        <span>
                          <strong className="text-[#DEC28A]">Dica:</strong> {topic.tip}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
