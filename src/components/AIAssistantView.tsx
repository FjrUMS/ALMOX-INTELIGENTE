import React, { useState } from 'react';
import { Send, Bot, AlertCircle } from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  Company,
  LowStockAlert,
  Material,
  MaterialRequisition,
  StockMovement,
  formatLocation,
  formatTimestamp,
} from '../types/almox';

interface AIAssistantViewProps {
  company: Company;
  materials: Material[];
  movements: StockMovement[];
  requisitions: MaterialRequisition[];
  alerts: LowStockAlert[];
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

const SUGGESTIONS = [
  'Quais materiais estão com estoque baixo ou zerado?',
  'Quais itens mais saíram no mês?',
  'Qual foi a movimentação recente da semana?',
  'Quais materiais precisam de reposição imediata?',
];

export const AIAssistantView: React.FC<AIAssistantViewProps> = ({
  company,
  materials,
  movements,
  requisitions,
  alerts,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `Olá. Sou o Assistente de IA da empresa ${company.name}. Consulto apenas os dados reais cadastrados no seu almoxarifado (materiais, localizações, saldo, movimentações e requisições) e não realizo baixas sem sua confirmação.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const askAssistant = async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || loading) return;

    setErrorMsg('');
    setInput('');
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        throw new Error('Sessão expirada. Faça login novamente para consultar o assistente IA.');
      }
      const res = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          companyName: company.name,
          question: trimmed,
          materials: materials.map((m) => ({
            name: m.name,
            code: m.code,
            category: m.category,
            quantity: m.quantity,
            minQuantity: m.minQuantity,
            unit: m.unit,
            location: formatLocation(m),
          })),
          movements: movements.slice(0, 150).map((mv) => ({
            materialName: mv.materialName,
            materialCode: mv.materialCode,
            type: mv.type,
            quantity: mv.quantity,
            unit: mv.unit,
            reason: mv.reason,
            responsibleName: mv.responsibleName,
            date: formatTimestamp(mv.createdAt),
          })),
          requisitions: requisitions.slice(0, 100).map((r) => ({
            number: r.number,
            materialName: r.materialName,
            materialCode: r.materialCode,
            quantity: r.quantity,
            unit: r.unit,
            status: r.status,
            usageLocation: r.usageLocation,
            requesterName: r.requesterName,
            date: formatTimestamp(r.createdAt),
          })),
          alerts: alerts.map((a) => ({
            materialName: a.materialName,
            materialCode: a.materialCode,
            currentQuantity: a.currentQuantity,
            minQuantity: a.minQuantity,
            criticality: a.criticality,
            location: a.location || '',
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha na resposta do assistente.');
      }

      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: data.answer },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao consultar o assistente IA.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl flex flex-col h-[calc(100vh-140px)] min-h-[520px] gap-4">
      <div>
        <h2 className="text-xl font-semibold text-[#F2F4F7]">Assistente IA</h2>
        <p className="text-xs text-[#8C95A6] mt-0.5">
          Consultas em tempo real sobre os dados autorizados de {company.name}
        </p>
      </div>

      {/* Quick Suggestions */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => askAssistant(s)}
            className="px-3 py-2 rounded-lg bg-[#12151B] border border-[#242934] text-xs text-[#C3C9D4] hover:border-[#C9A45C]/60 hover:text-[#F2F4F7] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Messages Container */}
      <div className="flex-1 bg-[#12151B] border border-[#242934] rounded-xl p-5 overflow-y-auto space-y-4">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {m.role === 'assistant' && (
              <div className="w-8 h-8 rounded-lg bg-[#C9A45C]/15 border border-[#C9A45C]/30 flex items-center justify-center text-[#C9A45C] shrink-0">
                <Bot className="w-4 h-4" />
              </div>
            )}
            <div
              className={`max-w-[82%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'bg-[#C9A45C] text-[#090B0E] font-medium'
                  : 'bg-[#090B0E] border border-[#242934] text-[#F2F4F7]'
              }`}
            >
              {m.text}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-3 text-xs text-[#8C95A6]">
            <div className="w-8 h-8 rounded-lg bg-[#C9A45C]/15 border border-[#C9A45C]/30 flex items-center justify-center text-[#C9A45C]">
              <Bot className="w-4 h-4" />
            </div>
            <span>Consultando os registros reais do almoxarifado…</span>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          askAssistant(input);
        }}
        className="flex items-center gap-2.5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Pergunte onde está um material, consumo semanal ou itens para reposição…"
          className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-[#12151B] border border-[#242934] text-sm text-[#F2F4F7] placeholder:text-[#5C6475] focus:border-[#C9A45C] focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#C9A45C] text-[#090B0E] text-sm font-semibold hover:bg-[#DDBB73] disabled:opacity-50 cursor-pointer"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">Enviar</span>
        </button>
      </form>
    </div>
  );
};
