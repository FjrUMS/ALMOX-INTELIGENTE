import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  ArrowRight,
  ArrowUpDown,
  Map,
  Package,
  QrCode,
  ShoppingCart,
} from 'lucide-react';
import {
  AppTab,
  Company,
  LowStockAlert,
  Material,
  MaterialRequisition,
  OnboxRequest,
  StockMovement,
  formatQuantity,
  formatTimestamp,
  getEffectiveWriteOffStatus,
  toDateObject,
} from '../types/almox';
import { computeOnboxPeriod, toIsoDay } from '../lib/onboxPeriod';

interface OverviewDashboardProps {
  company: Company;
  materials: Material[];
  movements: StockMovement[];
  requisitions: MaterialRequisition[];
  onboxRequests: OnboxRequest[];
  alerts: LowStockAlert[];
  actorName: string;
  onNavigate: (tab: AppTab) => void;
  onOpenScanner: () => void;
  canAccessTab?: (tab: AppTab) => boolean;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  company,
  materials,
  movements,
  requisitions,
  onboxRequests,
  alerts,
  actorName,
  onNavigate,
  onOpenScanner,
  canAccessTab,
}) => {
  const allowTab = (tab: AppTab) => (canAccessTab ? canAccessTab(tab) : true);
  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const nowMs = now.getTime();
  const currentPeriod = useMemo(() => computeOnboxPeriod(now), [now]);

  // Real stock summary
  const stockSummary = useMemo(() => {
    const totalItems = materials.length;
    const totalUnits = materials.reduce((acc, m) => acc + (Number(m.quantity) || 0), 0);
    const categoriesMap = new globalThis.Map<string, number>();
    let zeroCount = 0;

    for (const m of materials) {
      if ((Number(m.quantity) || 0) <= 0) zeroCount += 1;
      const cat = (m.category || 'Geral').trim() || 'Geral';
      categoriesMap.set(cat, (categoriesMap.get(cat) || 0) + 1);
    }

    const categories = Array.from(categoriesMap.entries())
      .map(([name, count]) => ({
        name,
        count,
        share: totalItems > 0 ? Math.round((count / totalItems) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    return {
      totalItems,
      totalUnits,
      totalCategories: categoriesMap.size,
      zeroCount,
      categories,
    };
  }, [materials]);

  // Real alert summary
  const alertSummary = useMemo(() => {
    let zerado = 0;
    let critico = 0;
    let baixo = 0;
    for (const a of alerts) {
      if (a.criticality === 'Zerado') zerado += 1;
      else if (a.criticality === 'Crítico') critico += 1;
      else baixo += 1;
    }
    return { total: alerts.length, zerado, critico, baixo };
  }, [alerts]);

  // Real requisitions & Baixa summary
  const reqSummary = useMemo(() => {
    let inProgress = 0;
    let pending = 0;
    let writeOffPending = 0;
    let writeOffInerte = 0;
    let writeOffDone = 0;

    const pendingItems: MaterialRequisition[] = [];

    for (const r of requisitions) {
      if (r.status === 'Pendente') {
        pending += 1;
        pendingItems.push(r);
      }
      if (
        r.status === 'Pendente' ||
        r.status === 'Em análise' ||
        r.status === 'Aprovada' ||
        r.status === 'Separando material'
      ) {
        inProgress += 1;
      }

      const eff = getEffectiveWriteOffStatus(r, nowMs);
      if (eff === 'realizada') writeOffDone += 1;
      else if (eff === 'inerte') writeOffInerte += 1;
      else writeOffPending += 1;
    }

    return {
      total: requisitions.length,
      inProgress,
      pending,
      writeOffPending,
      writeOffInerte,
      writeOffDone,
      pendingItems: pendingItems.slice(0, 5),
    };
  }, [requisitions, nowMs]);

  // Real ONBOX position
  const onboxSummary = useMemo(() => {
    let currentPeriodCount = 0;
    let pendingCount = 0;
    let newMaterialCount = 0;
    const recentItems: OnboxRequest[] = [];

    for (const o of onboxRequests) {
      if (o.status === 'Pendente') pendingCount += 1;
      if (o.periodKey === currentPeriod.periodKey) {
        currentPeriodCount += 1;
        if (o.isNewMaterial) newMaterialCount += 1;
        if (recentItems.length < 4) recentItems.push(o);
      }
    }

    return {
      totalAll: onboxRequests.length,
      currentPeriodCount,
      pendingCount,
      newMaterialCount,
      recentItems,
    };
  }, [onboxRequests, currentPeriod.periodKey]);

  // Real 7-day entrances vs exits chart
  const last7DaysChart = useMemo(() => {
    const buckets: Array<{ key: string; label: string; entradas: number; saidas: number }> = [];
    const byKey = new globalThis.Map<string, { entradas: number; saidas: number }>();

    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = toIsoDay(d);
      const label = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      const entry = { entradas: 0, saidas: 0 };
      byKey.set(key, entry);
      buckets.push({ key, label, entradas: 0, saidas: 0 });
    }

    for (const mv of movements) {
      const d = toDateObject(mv.createdAt);
      if (!d) continue;
      const key = toIsoDay(d);
      const target = byKey.get(key);
      if (!target) continue;
      if (mv.type === 'entrada') target.entradas += 1;
      if (mv.type === 'saida') target.saidas += 1;
    }

    return buckets.map((b) => ({
      dia: b.label,
      Entradas: byKey.get(b.key)?.entradas || 0,
      Saídas: byKey.get(b.key)?.saidas || 0,
    }));
  }, [movements, now]);

  const hasChartData = last7DaysChart.some((d) => d.Entradas > 0 || d.Saídas > 0);
  const recentMovements = movements.slice(0, 6);

  const todayFormatted = now.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const kpiCards = [
    {
      label: 'Materiais cadastrados',
      value: stockSummary.totalItems.toLocaleString('pt-BR'),
      detail: `${stockSummary.totalCategories} ${stockSummary.totalCategories === 1 ? 'categoria' : 'categorias'} · ${stockSummary.totalUnits.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} un. totais`,
      tab: 'materiais' as AppTab,
      accent: 'text-[#F1F3F6]',
    },
    {
      label: 'Estoque baixo',
      value: alertSummary.total.toLocaleString('pt-BR'),
      detail: `${alertSummary.zerado} zerados · ${alertSummary.critico} críticos · ${alertSummary.baixo} baixos`,
      tab: 'estoque_baixo' as AppTab,
      accent: alertSummary.total > 0 ? 'text-[#DEC28A]' : 'text-[#F1F3F6]',
    },
    {
      label: 'Requisições em andamento',
      value: reqSummary.inProgress.toLocaleString('pt-BR'),
      detail: `${reqSummary.pending} pendentes · ${reqSummary.writeOffInerte} inertes na baixa`,
      tab: 'requisicoes' as AppTab,
      accent: 'text-[#F1F3F6]',
    },
    {
      label: 'Solicitações no ONBOX',
      value: onboxSummary.currentPeriodCount.toLocaleString('pt-BR'),
      detail: `${onboxSummary.pendingCount} pendentes no geral · corte segunda 12h`,
      tab: 'solicitacao_onbox' as AppTab,
      accent: 'text-[#DEC28A]',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Executive Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#232A36]">
        <div className="space-y-1">
          <p className="text-[11px] font-medium tracking-[0.14em] text-[#C8A86B]">
            UM STUDIOS · {company.name.toUpperCase()}
          </p>
          <h2 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-[#F1F3F6]">
            Visão Geral do Almoxarifado
          </h2>
          <p className="text-xs text-[#8E97A8] capitalize">
            {todayFormatted} · Bem-vindo, {actorName}
          </p>
        </div>

        {/* Minimal corporate quick actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {allowTab('mapa') && (
            <button
              type="button"
              onClick={() => onNavigate('mapa')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#11141B] border border-[#232A36] text-xs font-medium text-[#C6CDD8] hover:border-[#374152] hover:text-[#F1F3F6] transition-colors cursor-pointer"
            >
              <Map className="w-3.5 h-3.5" />
              <span>Mapa</span>
            </button>
          )}
          {allowTab('movimentacoes') && (
            <button
              type="button"
              onClick={() => onNavigate('movimentacoes')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#11141B] border border-[#232A36] text-xs font-medium text-[#C6CDD8] hover:border-[#374152] hover:text-[#F1F3F6] transition-colors cursor-pointer"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>Entradas e Saídas</span>
            </button>
          )}
          {allowTab('onbox') && (
            <button
              type="button"
              onClick={() => onNavigate('onbox')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#11141B] border border-[#232A36] text-xs font-medium text-[#C6CDD8] hover:border-[#C8A86B]/50 hover:text-[#DEC28A] transition-colors cursor-pointer"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>ONBOX</span>
            </button>
          )}
          {allowTab('qrcode') && (
            <button
              type="button"
              onClick={onOpenScanner}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C8A86B] text-[#0A0C10] text-xs font-semibold hover:bg-[#DEC28A] transition-colors cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Escanear QR</span>
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map((kpi) => {
          const clickable = allowTab(kpi.tab);
          if (!clickable) {
            return (
              <div
                key={kpi.label}
                className="corp-panel rounded-xl p-5 text-left flex flex-col justify-between min-h-[124px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#8E97A8]">{kpi.label}</span>
                </div>
                <p className={`text-3xl font-mono font-semibold tabular-nums tracking-tight mt-3 ${kpi.accent}`}>
                  {kpi.value}
                </p>
                <p className="text-[11px] text-[#8E97A8] mt-2 leading-snug">{kpi.detail}</p>
              </div>
            );
          }
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={() => onNavigate(kpi.tab)}
              className="corp-panel group rounded-xl p-5 text-left hover:border-[#C8A86B]/40 transition-colors cursor-pointer flex flex-col justify-between min-h-[124px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#8E97A8]">{kpi.label}</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#5E6778] group-hover:text-[#C8A86B] transition-colors shrink-0" />
              </div>
              <p className={`text-3xl font-mono font-semibold tabular-nums tracking-tight mt-3 ${kpi.accent}`}>
                {kpi.value}
              </p>
              <p className="text-[11px] text-[#8E97A8] mt-2 leading-snug">{kpi.detail}</p>
            </button>
          );
        })}
      </div>

      {/* Row 2: Recent Flow Chart + Inventory Composition & Write-Off */}
      <div className="grid lg:grid-cols-12 gap-5 items-stretch">
        {/* 7-day Entradas e Saídas chart */}
        <section className="lg:col-span-7 corp-panel rounded-xl p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
            <div>
              <h3 className="text-sm font-semibold text-[#F1F3F6]">Entradas e saídas recentes</h3>
              <p className="text-xs text-[#8E97A8] mt-0.5">
                Volume de lançamentos registrados nos últimos 7 dias
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-[#8E97A8]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#C8A86B]" />
                Entradas
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#5E6778]" />
                Saídas
              </span>
            </div>
          </div>

          {hasChartData ? (
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={last7DaysChart} barGap={4} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E2430" vertical={false} />
                  <XAxis
                    dataKey="dia"
                    tick={{ fill: '#8E97A8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={{ stroke: '#232A36' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#8E97A8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                    contentStyle={{
                      backgroundColor: '#161A22',
                      borderColor: '#2E3747',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#F1F3F6',
                    }}
                  />
                  <Bar dataKey="Entradas" fill="#C8A86B" radius={[3, 3, 0, 0]} maxBarSize={24} />
                  <Bar dataKey="Saídas" fill="#5E6778" radius={[3, 3, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex flex-col items-center justify-center text-center border-t border-[#1D232E]">
              <ArrowUpDown className="w-6 h-6 text-[#5E6778] mb-2.5" />
              <p className="text-xs font-medium text-[#C6CDD8]">
                Nenhuma entrada ou saída registrada nos últimos 7 dias
              </p>
              <p className="text-[11px] text-[#8E97A8] mt-1">
                O gráfico é atualizado automaticamente com cada movimentação real do almoxarifado.
              </p>
            </div>
          )}
        </section>

        {/* Summary of Inventory Categories & Baixa */}
        <section className="lg:col-span-5 corp-panel rounded-xl p-5 flex flex-col justify-between space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-[#F1F3F6]">Resumo geral do estoque</h3>
                <p className="text-xs text-[#8E97A8] mt-0.5">
                  Distribuição real por categoria cadastrada
                </p>
              </div>
              {allowTab('materiais') && (
                <button
                  type="button"
                  onClick={() => onNavigate('materiais')}
                  className="text-[11px] font-medium text-[#C8A86B] hover:text-[#DEC28A] cursor-pointer whitespace-nowrap"
                >
                  Ver catálogo
                </button>
              )}
            </div>

            {stockSummary.categories.length === 0 ? (
              <div className="py-8 text-center">
                <Package className="w-6 h-6 text-[#5E6778] mx-auto mb-2" />
                <p className="text-xs text-[#8E97A8]">Nenhum material cadastrado até o momento.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {stockSummary.categories.map((cat) => (
                  <div key={cat.name} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#C6CDD8] truncate">{cat.name}</span>
                      <span className="font-mono text-[#8E97A8] tabular-nums shrink-0">
                        {cat.count} {cat.count === 1 ? 'item' : 'itens'} · {cat.share}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#1C222D] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#C8A86B]/85 transition-all duration-300"
                        style={{ width: `${Math.max(4, cat.share)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-[#232A36] grid grid-cols-3 gap-3 text-center">
            <button
              type="button"
              disabled={!allowTab('baixa')}
              onClick={() => onNavigate('baixa')}
              className={`py-2.5 px-2 rounded-lg bg-[#0A0C10] border border-[#232A36] transition-colors ${
                allowTab('baixa') ? 'hover:border-[#374152] cursor-pointer' : 'cursor-default'
              }`}
            >
              <p className="text-lg font-mono font-semibold text-[#F1F3F6] tabular-nums">
                {reqSummary.writeOffPending}
              </p>
              <p className="text-[10px] text-[#8E97A8] mt-0.5">Baixa pend.</p>
            </button>
            <button
              type="button"
              disabled={!allowTab('baixa')}
              onClick={() => onNavigate('baixa')}
              className={`py-2.5 px-2 rounded-lg bg-[#0A0C10] border border-[#232A36] transition-colors ${
                allowTab('baixa') ? 'hover:border-[#EF4444]/40 cursor-pointer' : 'cursor-default'
              }`}
            >
              <p className={`text-lg font-mono font-semibold tabular-nums ${reqSummary.writeOffInerte > 0 ? 'text-[#FCA5A5]' : 'text-[#F1F3F6]'}`}>
                {reqSummary.writeOffInerte}
              </p>
              <p className="text-[10px] text-[#8E97A8] mt-0.5">Inertes (5d+)</p>
            </button>
            <button
              type="button"
              disabled={!allowTab('baixa')}
              onClick={() => onNavigate('baixa')}
              className={`py-2.5 px-2 rounded-lg bg-[#0A0C10] border border-[#232A36] transition-colors ${
                allowTab('baixa') ? 'hover:border-[#22C55E]/40 cursor-pointer' : 'cursor-default'
              }`}
            >
              <p className="text-lg font-mono font-semibold text-[#86EFAC] tabular-nums">
                {reqSummary.writeOffDone}
              </p>
              <p className="text-[10px] text-[#8E97A8] mt-0.5">Baixa feita</p>
            </button>
          </div>
        </section>
      </div>

      {/* Row 3: Pending Requisitions + ONBOX Position */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Pending Requisitions */}
        <section className="lg:col-span-6 corp-panel rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#232A36] flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#F1F3F6]">Solicitações pendentes</h3>
              <p className="text-xs text-[#8E97A8] mt-0.5">
                Últimas requisições aguardando análise ou atendimento
              </p>
            </div>
            {allowTab('requisicoes') && (
              <button
                type="button"
                onClick={() => onNavigate('requisicoes')}
                className="text-[11px] font-medium text-[#C8A86B] hover:text-[#DEC28A] cursor-pointer whitespace-nowrap"
              >
                Abrir requisições
              </button>
            )}
          </div>

          {reqSummary.pendingItems.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-xs text-[#8E97A8]">Nenhuma requisição pendente no momento.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#1D232E]">
              {reqSummary.pendingItems.map((req) => (
                <div
                  key={req.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#161A22]/60 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#F1F3F6] truncate">
                      {req.materialName}
                    </p>
                    <p className="text-[11px] text-[#8E97A8] truncate mt-0.5">
                      <span className="font-mono text-[#C8A86B]">{req.number}</span>
                      {' · '}
                      {req.requesterName}
                      {' · '}
                      {req.usageLocation}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-mono font-semibold text-[#F1F3F6] tabular-nums">
                      {formatQuantity(req.quantity, req.unit)}
                    </p>
                    <p className="text-[10px] text-[#8E97A8] mt-0.5">
                      {formatTimestamp(req.createdAt)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ONBOX Weekly Position */}
        <section className="lg:col-span-6 corp-panel rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#232A36] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[#F1F3F6]">Posição das solicitações no ONBOX</h3>
              <p className="text-xs text-[#8E97A8] mt-0.5 truncate">{currentPeriod.periodLabel}</p>
            </div>
            {allowTab('solicitacao_onbox') && (
              <button
                type="button"
                onClick={() => onNavigate('solicitacao_onbox')}
                className="text-[11px] font-medium text-[#C8A86B] hover:text-[#DEC28A] cursor-pointer whitespace-nowrap shrink-0"
              >
                Ver períodos
              </button>
            )}
          </div>

          <div className="px-5 py-3.5 border-b border-[#1D232E] grid grid-cols-3 gap-3 text-xs bg-[#0E1117]">
            <div>
              <p className="text-[#8E97A8]">Período atual</p>
              <p className="font-mono text-[#F1F3F6] font-semibold mt-0.5 tabular-nums">
                {onboxSummary.currentPeriodCount} {onboxSummary.currentPeriodCount === 1 ? 'item' : 'itens'}
              </p>
            </div>
            <div>
              <p className="text-[#8E97A8]">Novos sem código</p>
              <p className="font-mono text-[#DEC28A] font-semibold mt-0.5 tabular-nums">
                {onboxSummary.newMaterialCount}
              </p>
            </div>
            <div>
              <p className="text-[#8E97A8]">Total histórico</p>
              <p className="font-mono text-[#C6CDD8] font-semibold mt-0.5 tabular-nums">
                {onboxSummary.totalAll}
              </p>
            </div>
          </div>

          {onboxSummary.recentItems.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-xs text-[#8E97A8]">
                Nenhum item enviado para o ONBOX neste período ainda.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#1D232E]">
              {onboxSummary.recentItems.map((item) => (
                <div
                  key={item.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#161A22]/60 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#F1F3F6] truncate">
                      {item.materialName}
                    </p>
                    <p className="text-[11px] text-[#8E97A8] truncate mt-0.5">
                      <span className="font-mono text-[#C8A86B]">{item.number}</span>
                      {' · '}
                      {item.isNewMaterial || !item.materialCode ? 'Novo sem código' : item.materialCode}
                      {' · '}
                      {item.requesterName}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-mono font-semibold text-[#F1F3F6] tabular-nums">
                      {formatQuantity(item.quantity, item.unit)}
                    </p>
                    <p className="text-[10px] text-[#8E97A8] mt-0.5">{item.status}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Row 4: Recent Activities and Movements */}
      <section className="corp-panel rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#232A36] flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#F1F3F6]">Atividades e movimentações recentes</h3>
            <p className="text-xs text-[#8E97A8] mt-0.5">
              Registro cronológico sincronizado em tempo real
            </p>
          </div>
          {allowTab('historico') && (
            <button
              type="button"
              onClick={() => onNavigate('historico')}
              className="text-[11px] font-medium text-[#C8A86B] hover:text-[#DEC28A] cursor-pointer whitespace-nowrap"
            >
              Histórico completo
            </button>
          )}
        </div>

        {recentMovements.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-xs text-[#8E97A8]">Nenhuma movimentação registrada ainda.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-[#232A36] text-[11px] text-[#8E97A8]">
                  <th className="py-2.5 px-5 font-medium">Data e hora</th>
                  <th className="py-2.5 px-4 font-medium">Tipo</th>
                  <th className="py-2.5 px-4 font-medium">Material</th>
                  <th className="py-2.5 px-4 font-medium text-right">Quantidade</th>
                  <th className="py-2.5 px-4 font-medium">Motivo</th>
                  <th className="py-2.5 px-5 font-medium">Responsável</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D232E] text-xs">
                {recentMovements.map((mv) => {
                  const typeLabel =
                    mv.type === 'entrada'
                      ? 'Entrada'
                      : mv.type === 'saida'
                      ? 'Saída'
                      : mv.type === 'transferencia'
                      ? 'Transferência'
                      : 'Ajuste';
                  const typeTone =
                    mv.type === 'entrada'
                      ? 'text-[#DEC28A]'
                      : mv.type === 'saida'
                      ? 'text-[#C6CDD8]'
                      : 'text-[#8E97A8]';
                  return (
                    <tr key={mv.id} className="hover:bg-[#161A22]/55 transition-colors">
                      <td className="py-3 px-5 font-mono text-[#8E97A8] tabular-nums whitespace-nowrap">
                        {formatTimestamp(mv.createdAt)}
                      </td>
                      <td className={`py-3 px-4 font-medium whitespace-nowrap ${typeTone}`}>
                        {typeLabel}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-medium text-[#F1F3F6]">{mv.materialName}</span>
                        <span className="text-[#8E97A8] font-mono text-[11px] ml-2">
                          {mv.materialCode}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#F1F3F6] tabular-nums whitespace-nowrap">
                        {formatQuantity(mv.quantity, mv.unit)}
                      </td>
                      <td className="py-3 px-4 text-[#C6CDD8]">{mv.reason}</td>
                      <td className="py-3 px-5 text-[#8E97A8] whitespace-nowrap">
                        {mv.responsibleName}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
