import React, { useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Download, FileSpreadsheet } from 'lucide-react';
import {
  Company,
  LowStockAlert,
  Material,
  RolePermissions,
  StockMovement,
  formatLocation,
  formatTimestamp,
  toDateObject,
} from '../types/almox';

interface ReportsViewProps {
  company: Company;
  materials: Material[];
  movements: StockMovement[];
  alerts: LowStockAlert[];
  permissions: RolePermissions;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  company,
  materials,
  movements,
  alerts,
  permissions,
}) => {
  const metrics = useMemo(() => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const totalItems = materials.length;
    const totalStock = materials.reduce((acc, m) => acc + Number(m.quantity || 0), 0);
    const outOfStock = materials.filter((m) => m.quantity <= 0).length;
    const lowStock = alerts.length;

    let monthEntries = 0;
    let monthExits = 0;
    const exitRanking: Record<string, { name: string; code: string; total: number; unit: string }> = {};

    for (const mv of movements) {
      const dt = toDateObject(mv.createdAt);
      if (dt && dt >= monthStart) {
        if (mv.type === 'entrada') monthEntries += mv.quantity;
        if (mv.type === 'saida') {
          monthExits += mv.quantity;
          if (!exitRanking[mv.materialId]) {
            exitRanking[mv.materialId] = {
              name: mv.materialName,
              code: mv.materialCode,
              total: 0,
              unit: mv.unit,
            };
          }
          exitRanking[mv.materialId].total += mv.quantity;
        }
      }
    }

    const ranking = Object.values(exitRanking)
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);

    return { totalItems, totalStock, outOfStock, lowStock, monthEntries, monthExits, ranking };
  }, [materials, movements, alerts]);

  const exportExcel = () => {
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
      Requisição: mv.requisitionNumber || '',
    }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(matRows), 'Estoque');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(movRows), 'Movimentações');
    XLSX.writeFile(wb, `ALMOX_${company.name.replace(/\s+/g, '_')}_Relatorio.xlsx`);
  };

  const exportCSV = () => {
    const rows = materials.map((m) => ({
      Codigo: m.code,
      Material: m.name,
      Categoria: m.category,
      Unidade: m.unit,
      Quantidade: m.quantity,
      Minimo: m.minQuantity,
      Localizacao: formatLocation(m),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ALMOX_${company.name.replace(/\s+/g, '_')}_Estoque.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F2F4F7]">Dashboard e Relatórios</h2>
          <p className="text-xs text-[#8C95A6] mt-0.5">
            Indicadores consolidados em tempo real e exportação para Excel ou CSV
          </p>
        </div>

        {permissions.canExportReports && (
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={exportCSV}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#181C24] border border-[#242934] text-xs font-medium text-[#F2F4F7] hover:border-[#C9A45C]/60 cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#C9A45C]" />
              Exportar CSV
            </button>
            <button
              type="button"
              onClick={exportExcel}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9A45C] text-[#090B0E] text-xs font-semibold hover:bg-[#DDBB73] cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Exportar Excel (.xlsx)
            </button>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        {[
          { label: 'Total de materiais', value: metrics.totalItems },
          { label: 'Unidades em estoque', value: Number(metrics.totalStock.toFixed(2)) },
          { label: 'Estoque baixo', value: metrics.lowStock, highlight: metrics.lowStock > 0 ? 'amber' : '' },
          { label: 'Sem estoque', value: metrics.outOfStock, highlight: metrics.outOfStock > 0 ? 'red' : '' },
          { label: 'Entradas no mês', value: Number(metrics.monthEntries.toFixed(2)) },
          { label: 'Saídas no mês', value: Number(metrics.monthExits.toFixed(2)) },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-[#12151B] border border-[#242934] rounded-xl p-4"
          >
            <p className="text-[11px] text-[#8C95A6] mb-1.5">{kpi.label}</p>
            <p
              className={`text-2xl font-mono font-semibold tabular-nums ${
                kpi.highlight === 'red'
                  ? 'text-[#EF4444]'
                  : kpi.highlight === 'amber'
                  ? 'text-[#E5A93C]'
                  : 'text-[#F2F4F7]'
              }`}
            >
              {kpi.value.toLocaleString('pt-BR')}
            </p>
          </div>
        ))}
      </div>

      {/* Monthly Comparison Chart & Ranking */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-[#12151B] border border-[#242934] rounded-xl p-5">
          <h3 className="text-sm font-semibold text-[#F2F4F7] mb-4">
            Materiais mais retirados no mês
          </h3>
          {metrics.ranking.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-[#8C95A6]">
              Nenhuma saída registrada neste mês ainda.
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.ranking} margin={{ top: 8, right: 12, left: 0, bottom: 28 }}>
                  <CartesianGrid stroke="#1E232E" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="code"
                    stroke="#8C95A6"
                    tick={{ fill: '#8C95A6', fontSize: 11 }}
                    axisLine={{ stroke: '#242934' }}
                  />
                  <YAxis
                    stroke="#8C95A6"
                    tick={{ fill: '#8C95A6', fontSize: 11 }}
                    axisLine={{ stroke: '#242934' }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#181C24',
                      border: '1px solid #242934',
                      borderRadius: '8px',
                      color: '#F2F4F7',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="total" name="Retiradas" fill="#C9A45C" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-[#12151B] border border-[#242934] rounded-xl p-5">
          <h3 className="text-sm font-semibold text-[#F2F4F7] mb-4">Ranking mensal</h3>
          {metrics.ranking.length === 0 ? (
            <p className="text-xs text-[#8C95A6]">Aguardando movimentações de saída neste mês.</p>
          ) : (
            <div className="divide-y divide-[#1E232E]">
              {metrics.ranking.map((item, idx) => (
                <div key={item.code} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex items-center gap-3">
                    <span className="font-mono text-xs text-[#C9A45C] w-5 shrink-0 tabular-nums">
                      {idx + 1}.
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F2F4F7] truncate">{item.name}</p>
                      <p className="text-xs font-mono text-[#8C95A6]">{item.code}</p>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold text-[#DDBB73] tabular-nums shrink-0">
                    {item.total.toLocaleString('pt-BR')} {item.unit}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
