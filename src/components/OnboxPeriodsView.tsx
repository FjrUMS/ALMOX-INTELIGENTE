import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CalendarRange,
  CalendarDays,
  Download,
  Copy,
  CheckCircle2,
  Search,
  Lock,
  Clock,
  FileSpreadsheet,
} from 'lucide-react';
import {
  Company,
  OnboxRequest,
  RolePermissions,
  formatQuantity,
  formatTimestamp,
  toDateObject,
} from '../types/almox';
import { OnboxPeriodGroup, groupOnboxByPeriodAndDay } from '../lib/onboxPeriod';

interface OnboxPeriodsViewProps {
  company: Company;
  onboxRequests: OnboxRequest[];
  permissions?: RolePermissions;
}

function buildRowsForPeriod(group: OnboxPeriodGroup) {
  const rows: Array<Record<string, string | number>> = [];
  for (const day of group.days) {
    for (const item of day.items) {
      rows.push({
        Período: group.periodLabel,
        Dia: day.dayLabel,
        'Data e Hora': formatTimestamp(item.createdAt),
        Protocolo: item.number,
        Código: item.isNewMaterial || !item.materialCode ? 'Sem código (novo)' : item.materialCode,
        Item: item.materialName,
        Quantidade: item.quantity,
        Unidade: item.unit,
        'Local de Uso / Justificativa': item.usageLocation,
        Solicitante: item.requesterName,
        Status: item.status,
        Observações: item.notes || '',
        'Regra de Corte': item.deferredAfterCutoff
          ? 'Enviado segunda após 12h (próxima segunda)'
          : 'No prazo',
      });
    }
  }
  return rows;
}

export const OnboxPeriodsView: React.FC<OnboxPeriodsViewProps> = ({
  company,
  onboxRequests,
  permissions,
}) => {
  const canExport = Boolean(permissions?.canExportReports);
  const [nowDate, setNowDate] = useState(() => new Date());
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedMsg, setCopiedMsg] = useState('');

  useEffect(() => {
    const t = window.setInterval(() => setNowDate(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const periodGroups = useMemo(
    () => groupOnboxByPeriodAndDay(onboxRequests, nowDate),
    [onboxRequests, nowDate]
  );

  const [selectedPeriodKey, setSelectedPeriodKey] = useState<string>(
    () => periodGroups[0]?.periodKey || ''
  );

  useEffect(() => {
    if (!periodGroups.some((g) => g.periodKey === selectedPeriodKey) && periodGroups[0]) {
      setSelectedPeriodKey(periodGroups[0].periodKey);
    }
  }, [periodGroups, selectedPeriodKey]);

  const activePeriod = useMemo(
    () => periodGroups.find((g) => g.periodKey === selectedPeriodKey) || periodGroups[0] || null,
    [periodGroups, selectedPeriodKey]
  );

  const filteredDays = useMemo(() => {
    if (!activePeriod) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activePeriod.days;
    return activePeriod.days
      .map((day) => ({
        ...day,
        items: day.items.filter(
          (item) =>
            item.materialName.toLowerCase().includes(q) ||
            (item.materialCode || '').toLowerCase().includes(q) ||
            item.requesterName.toLowerCase().includes(q) ||
            item.usageLocation.toLowerCase().includes(q) ||
            item.number.toLowerCase().includes(q)
        ),
      }))
      .filter((day) => day.items.length > 0);
  }, [activePeriod, searchQuery]);

  const uniqueRequesters = useMemo(() => {
    if (!activePeriod) return 0;
    return new Set(activePeriod.items.map((i) => i.requesterUid)).size;
  }, [activePeriod]);

  const handleExportPeriod = () => {
    if (!activePeriod) return;
    const rows = buildRowsForPeriod(activePeriod);
    const ws = XLSX.utils.json_to_sheet(
      rows.length > 0
        ? rows
        : [
            {
              Período: activePeriod.periodLabel,
              Dia: '—',
              Item: 'Nenhum registro neste período',
            },
          ]
    );
    ws['!cols'] = [
      { wch: 48 },
      { wch: 24 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 34 },
      { wch: 12 },
      { wch: 10 },
      { wch: 28 },
      { wch: 22 },
      { wch: 16 },
      { wch: 30 },
      { wch: 32 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, activePeriod.sheetName);
    XLSX.writeFile(wb, `solicitacao_onbox_${activePeriod.periodStart}_a_${activePeriod.periodEnd}.xlsx`);
  };

  const handleExportAllPeriodsWorkbook = () => {
    const wb = XLSX.utils.book_new();
    const usedNames = new Set<string>();

    for (const group of periodGroups) {
      let name = group.sheetName;
      let suffix = 1;
      while (usedNames.has(name)) {
        name = `${group.sheetName.slice(0, 27)}_${suffix}`;
        suffix += 1;
      }
      usedNames.add(name);

      const rows = buildRowsForPeriod(group);
      const ws = XLSX.utils.json_to_sheet(
        rows.length > 0
          ? rows
          : [
              {
                Período: group.periodLabel,
                Dia: '—',
                Item: 'Nenhum registro neste período',
              },
            ]
      );
      ws['!cols'] = [
        { wch: 48 },
        { wch: 24 },
        { wch: 18 },
        { wch: 18 },
        { wch: 18 },
        { wch: 34 },
        { wch: 12 },
        { wch: 10 },
        { wch: 28 },
        { wch: 22 },
        { wch: 16 },
        { wch: 30 },
        { wch: 32 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, name);
    }

    const safeCompany = company.name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24) || 'empresa';
    XLSX.writeFile(wb, `solicitacao_onbox_historico_${safeCompany}.xlsx`);
  };

  const handleCopyPeriodText = async () => {
    if (!activePeriod) return;
    const lines: string[] = [
      `SOLICITAÇÃO ONBOX — ${company.name}`,
      activePeriod.periodLabel,
      `Total de itens: ${activePeriod.totalItems}`,
      '',
    ];
    for (const day of activePeriod.days) {
      lines.push(`=== ${day.dayLabel} (${day.items.length} ${day.items.length === 1 ? 'item' : 'itens'}) ===`);
      for (const item of day.items) {
        const codeText = item.isNewMaterial || !item.materialCode ? 'Sem código' : item.materialCode;
        lines.push(
          `• [${item.number}] ${item.materialName} (${codeText}) — ${formatQuantity(item.quantity, item.unit)} | Uso: ${item.usageLocation} | Solicitante: ${item.requesterName}${item.notes ? ` | Obs.: ${item.notes}` : ''}`
        );
      }
      lines.push('');
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedMsg('Lista do período copiada para envio ao Suprimentos.');
      setTimeout(() => setCopiedMsg(''), 3500);
    } catch {
      setCopiedMsg('Não foi possível copiar automaticamente.');
      setTimeout(() => setCopiedMsg(''), 3500);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F2F4F7]">Solicitação ONBOX</h2>
          <p className="text-xs text-[#8C95A6] mt-0.5">
            Histórico automático de listas de compras agrupadas de terça-feira até a segunda-feira seguinte (corte às 12h),
            com cada período em uma aba própria e itens separados por dia.
          </p>
        </div>

        {canExport && (
          <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
            <button
              type="button"
              onClick={handleCopyPeriodText}
              disabled={!activePeriod || activePeriod.totalItems === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#12151B] border border-[#242934] text-xs font-medium text-[#F2F4F7] hover:border-[#C9A45C]/50 disabled:opacity-40 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copiar lista</span>
            </button>
            <button
              type="button"
              onClick={handleExportPeriod}
              disabled={!activePeriod}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#12151B] border border-[#C9A45C]/45 text-xs font-semibold text-[#DDBB73] hover:bg-[#C9A45C]/10 disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar aba (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={handleExportAllPeriodsWorkbook}
              disabled={periodGroups.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C9A45C] text-[#090B0E] text-xs font-semibold hover:bg-[#DDBB73] disabled:opacity-40 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Arquivo completo ({periodGroups.length} abas)</span>
            </button>
          </div>
        )}
      </div>

      {copiedMsg && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs text-[#86EFAC]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{copiedMsg}</span>
        </div>
      )}

      {/* Period sub-tabs (each Tuesday→Monday period has its own tab named by exact dates) */}
      <div className="bg-[#12151B] border border-[#242934] rounded-xl p-2 overflow-x-auto">
        <div className="flex items-center gap-1.5 min-w-max">
          {periodGroups.map((group) => {
            const active = activePeriod?.periodKey === group.periodKey;
            return (
              <button
                key={group.periodKey}
                type="button"
                onClick={() => setSelectedPeriodKey(group.periodKey)}
                className={`flex items-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap border ${
                  active
                    ? 'bg-[#C9A45C]/15 border-[#C9A45C]/55 text-[#DDBB73]'
                    : 'bg-[#090B0E] border-[#242934] text-[#8C95A6] hover:text-[#F2F4F7] hover:border-[#3A4150]'
                }`}
              >
                {group.isCurrent ? (
                  <Clock className="w-3.5 h-3.5 shrink-0 text-[#4ADE80]" />
                ) : (
                  <Lock className="w-3.5 h-3.5 shrink-0 text-[#8C95A6]" />
                )}
                <span className="font-mono font-semibold">{group.periodShortLabel}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                    group.isCurrent
                      ? 'bg-[#22C55E]/15 text-[#86EFAC]'
                      : 'bg-[#242934] text-[#C3C9D4]'
                  }`}
                >
                  {group.isCurrent ? 'Atual' : 'Fechado'}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#8C95A6]">
                  ({group.totalItems})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected period details */}
      {activePeriod && (
        <div className="space-y-4">
          <div className="bg-[#12151B] border border-[#C9A45C]/35 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CalendarRange className="w-4 h-4 text-[#DDBB73]" />
                <span className="text-xs font-semibold uppercase tracking-wider text-[#DDBB73]">
                  {activePeriod.isCurrent ? 'Período em aberto' : 'Período finalizado'}
                </span>
              </div>
              <h3 className="text-base sm:text-lg font-semibold text-[#F2F4F7]">
                {activePeriod.periodLabel}
              </h3>
              <p className="text-xs text-[#8C95A6]">
                Aba identificada como <span className="font-mono text-[#C3C9D4]">{activePeriod.periodShortLabel}</span> ·
                Enviado toda segunda para o suprimentos, qualquer item adicional após 12h será enviado na próxima segunda.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 shrink-0">
              <div className="px-3.5 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-center">
                <p className="text-[10px] uppercase text-[#8C95A6]">Itens</p>
                <p className="text-lg font-mono font-semibold text-[#F2F4F7] tabular-nums">
                  {activePeriod.totalItems}
                </p>
              </div>
              <div className="px-3.5 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-center">
                <p className="text-[10px] uppercase text-[#8C95A6]">Dias</p>
                <p className="text-lg font-mono font-semibold text-[#DDBB73] tabular-nums">
                  {activePeriod.days.length}
                </p>
              </div>
              <div className="px-3.5 py-2.5 rounded-lg bg-[#090B0E] border border-[#242934] text-center">
                <p className="text-[10px] uppercase text-[#8C95A6]">Solicit.</p>
                <p className="text-lg font-mono font-semibold text-[#C3C9D4] tabular-nums">
                  {uniqueRequesters}
                </p>
              </div>
            </div>
          </div>

          {/* Search inside selected period */}
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-[#8C95A6] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar itens dentro deste período…"
              className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-lg bg-[#12151B] border border-[#242934] text-xs text-[#F2F4F7]"
            />
          </div>

          {/* Records separated by day */}
          {filteredDays.length === 0 ? (
            <div className="bg-[#12151B] border border-[#242934] rounded-xl p-10 text-center">
              <CalendarDays className="w-8 h-8 text-[#C9A45C]/60 mx-auto mb-3" />
              <p className="text-sm font-medium text-[#F2F4F7]">
                {searchQuery.trim()
                  ? 'Nenhum item encontrado com esse filtro neste período'
                  : 'Nenhum item enviado na aba ONBOX neste período ainda'}
              </p>
              <p className="text-xs text-[#8C95A6] mt-1">
                Todos os pedidos feitos na aba ONBOX entre terça-feira e a segunda-feira seguinte (até 12h) aparecem aqui separados por dia.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredDays.map((day) => (
                <section
                  key={day.dayKey}
                  className="bg-[#12151B] border border-[#242934] rounded-xl overflow-hidden"
                >
                  <div className="px-4 sm:px-5 py-3 bg-[#181C24] border-b border-[#242934] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <CalendarDays className="w-4 h-4 text-[#DDBB73]" />
                      <h4 className="text-sm font-semibold text-[#F2F4F7]">{day.dayLabel}</h4>
                    </div>
                    <span className="text-xs font-mono text-[#DDBB73] tabular-nums">
                      {day.items.length} {day.items.length === 1 ? 'registro' : 'registros'}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[760px]">
                      <thead>
                        <tr className="border-b border-[#242934] text-[11px] uppercase tracking-wider text-[#8C95A6]">
                          <th className="py-2.5 px-4 font-medium">Hora</th>
                          <th className="py-2.5 px-4 font-medium">Protocolo</th>
                          <th className="py-2.5 px-4 font-medium">Item / Código</th>
                          <th className="py-2.5 px-4 font-medium">Quantidade</th>
                          <th className="py-2.5 px-4 font-medium">Uso / Justificativa</th>
                          <th className="py-2.5 px-4 font-medium">Solicitante</th>
                          <th className="py-2.5 px-4 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E232E] text-xs">
                        {day.items.map((item) => {
                          const d = toDateObject(item.createdAt);
                          const timeStr = d
                            ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
                            : '—';
                          return (
                            <tr key={item.id} className="hover:bg-[#181C24]/50">
                              <td className="py-3 px-4 font-mono text-[#8C95A6] tabular-nums whitespace-nowrap">
                                {timeStr}
                              </td>
                              <td className="py-3 px-4 font-mono text-[#DDBB73] whitespace-nowrap">
                                {item.number}
                              </td>
                              <td className="py-3 px-4">
                                <p className="font-semibold text-[#F2F4F7]">{item.materialName}</p>
                                <p className="text-[11px] text-[#8C95A6]">
                                  {item.isNewMaterial || !item.materialCode ? (
                                    <span className="text-[#DDBB73]">Sem código (novo)</span>
                                  ) : (
                                    <span className="font-mono">{item.materialCode}</span>
                                  )}
                                  {item.notes ? ` · ${item.notes}` : ''}
                                </p>
                                {item.deferredAfterCutoff && (
                                  <p className="text-[10px] text-[#FCD34D] mt-0.5">
                                    Enviado segunda após 12h — alocado para este período
                                  </p>
                                )}
                              </td>
                              <td className="py-3 px-4 font-mono font-semibold text-[#F2F4F7] tabular-nums whitespace-nowrap">
                                {formatQuantity(item.quantity, item.unit)}
                              </td>
                              <td className="py-3 px-4 text-[#C3C9D4] max-w-[220px]">
                                {item.usageLocation}
                              </td>
                              <td className="py-3 px-4 text-[#C3C9D4] whitespace-nowrap">
                                {item.requesterName}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span className="text-[#E5A93C] font-medium">{item.status}</span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
