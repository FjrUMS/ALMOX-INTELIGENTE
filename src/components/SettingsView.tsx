import React, { useEffect, useState } from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { AuditLog, Company, formatTimestamp } from '../types/almox';
import { updateCompanySettings } from '../lib/almoxService';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  company: Company;
  auditLogs: AuditLog[];
  memberCount: number;
  canSeeMemberCount?: boolean;
  materialCount: number;
  canEdit: boolean;
  canViewAudit: boolean;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  company,
  auditLogs,
  memberCount,
  canSeeMemberCount = true,
  materialCount,
  canEdit,
  canViewAudit,
}) => {
  const [name, setName] = useState(company.name);
  const [cnpj, setCnpj] = useState(company.cnpj || '');
  const [primaryColor, setPrimaryColor] = useState(company.primaryColor || '#C9A45C');
  const [alertEmail, setAlertEmail] = useState(company.alertEmail || '');
  const [aislePrefix, setAislePrefix] = useState(company.aislePrefix || 'Corredor');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setName(company.name);
    setCnpj(company.cnpj || '');
    setPrimaryColor(company.primaryColor || '#C9A45C');
    setAlertEmail(company.alertEmail || '');
    setAislePrefix(company.aislePrefix || 'Corredor');
  }, [company.id, company.name, company.cnpj, company.primaryColor, company.alertEmail, company.aislePrefix]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setErrorMsg('');
    try {
      await updateCompanySettings(company.id, {
        name: name.trim() || company.name,
        cnpj: cnpj.trim(),
        primaryColor,
        alertEmail: alertEmail.trim(),
        aislePrefix: aislePrefix.trim() || 'Corredor',
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3500);
    } catch (err) {
      setErrorMsg(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para editar as configurações da empresa.',
          fallbackMessage: 'Não foi possível salvar as configurações.',
        })
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-xl font-semibold text-[#F2F4F7]">Configurações da Empresa</h2>
          <p className="text-xs text-[#8C95A6] mt-0.5">
            Personalização visual, plano SaaS e trilha de auditoria LGPD
          </p>
        </div>
        <div className="max-w-[200px]">
          <PWAInstallButton />
        </div>
      </div>

      {/* Commercial Plan Overview */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-[#12151B] border border-[#242934] rounded-xl p-4">
          <p className="text-xs text-[#8C95A6]">Plano atual</p>
          <p className="text-lg font-semibold text-[#DDBB73] mt-1">{company.plan}</p>
        </div>
        <div className="bg-[#12151B] border border-[#242934] rounded-xl p-4">
          <p className="text-xs text-[#8C95A6]">Limite de usuários</p>
          <p className="text-lg font-mono font-semibold text-[#F2F4F7] tabular-nums mt-1">
            {canSeeMemberCount ? memberCount : '—'} / {company.maxUsers}
          </p>
        </div>
        <div className="bg-[#12151B] border border-[#242934] rounded-xl p-4">
          <p className="text-xs text-[#8C95A6]">Limite de materiais</p>
          <p className="text-lg font-mono font-semibold text-[#F2F4F7] tabular-nums mt-1">
            {materialCount} / {company.maxMaterials.toLocaleString('pt-BR')}
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-[#12151B] border border-[#242934] rounded-xl p-6 space-y-5"
      >
        {saved && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs text-[#86EFAC]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            Configurações atualizadas e sincronizadas para todos os dispositivos.
          </div>
        )}
        {errorMsg && (
          <div className="p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
            {errorMsg}
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
              Nome empresarial
            </label>
            <input
              type="text"
              required
              disabled={!canEdit}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[42px] px-3.5 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7] disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">CNPJ</label>
            <input
              type="text"
              disabled={!canEdit}
              value={cnpj}
              onChange={(e) => setCnpj(e.target.value)}
              className="w-full min-h-[42px] px-3.5 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-sm font-mono text-[#F2F4F7] disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
              E-mail para alertas de estoque baixo
            </label>
            <input
              type="email"
              disabled={!canEdit}
              value={alertEmail}
              onChange={(e) => setAlertEmail(e.target.value)}
              className="w-full min-h-[42px] px-3.5 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7] disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
              Identificação padrão dos corredores
            </label>
            <input
              type="text"
              disabled={!canEdit}
              value={aislePrefix}
              onChange={(e) => setAislePrefix(e.target.value)}
              placeholder="Corredor, Rua, Ala…"
              className="w-full min-h-[42px] px-3.5 py-2 rounded-lg bg-[#090B0E] border border-[#242934] text-sm text-[#F2F4F7] disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
              Cor de destaque da empresa
            </label>
            <div className="flex items-center gap-3">
              <input
                type="color"
                disabled={!canEdit}
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
                className="w-12 h-[42px] rounded-lg bg-[#090B0E] border border-[#242934] cursor-pointer"
              />
              <span className="font-mono text-xs text-[#C3C9D4]">{primaryColor}</span>
            </div>
          </div>
        </div>

        {canEdit && (
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-6 py-2.5 rounded-lg bg-[#C9A45C] text-[#090B0E] text-sm font-semibold hover:bg-[#DDBB73] disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Salvando…' : 'Salvar configurações'}
          </button>
        )}
      </form>

      {/* Immutable LGPD Audit Log */}
      {canViewAudit && (
        <div className="bg-[#12151B] border border-[#242934] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#F2F4F7] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#C9A45C]" />
            Auditoria de atividades ({auditLogs.length})
          </h3>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-[#8C95A6]">Nenhum evento auditado ainda.</p>
          ) : (
            <div className="divide-y divide-[#1E232E] max-h-72 overflow-y-auto text-xs">
              {auditLogs.slice(0, 40).map((log) => (
                <div key={log.id} className="py-2.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-[#F2F4F7]">{log.summary}</p>
                    <p className="text-[#8C95A6] mt-0.5">
                      {log.actorName} · <span className="font-mono">{log.action}</span>
                    </p>
                  </div>
                  <span className="font-mono text-[#8C95A6] shrink-0 tabular-nums">
                    {formatTimestamp(log.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
