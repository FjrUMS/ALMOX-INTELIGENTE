import React, { useState } from 'react';
import { AlertTriangle, Check, Mail, MapPin } from 'lucide-react';
import {
  Company,
  LowStockAlert,
  Material,
  RolePermissions,
  formatLocation,
  formatQuantity,
  formatTimestamp,
} from '../types/almox';
import { acknowledgeAlert } from '../lib/almoxService';
import { auth, formatFirestoreErrorMessage } from '../lib/firebase';

interface LowStockViewProps {
  company: Company;
  alerts: LowStockAlert[];
  materials: Material[];
  permissions?: RolePermissions;
  actorUid?: string;
  actorName?: string;
  onLocateMaterial: (material: Material) => void;
  onOpenMovement: (material: Material) => void;
}

export const LowStockView: React.FC<LowStockViewProps> = ({
  company,
  alerts,
  materials,
  permissions,
  actorUid,
  actorName,
  onLocateMaterial,
  onOpenMovement,
}) => {
  const [sendingEmail, setSendingEmail] = useState(false);
  const [notifyFeedback, setNotifyFeedback] = useState('');
  const [ackError, setAckError] = useState('');

  const handleAcknowledge = async (alertId: string) => {
    setAckError('');
    try {
      const targetAlert = alerts.find((a) => a.id === alertId);
      await acknowledgeAlert(
        company.id,
        alertId,
        actorUid && actorName
          ? {
              uid: actorUid,
              name: actorName,
              materialLabel: targetAlert
                ? `${targetAlert.materialCode} — ${targetAlert.materialName}`
                : undefined,
            }
          : undefined
      );
    } catch (err) {
      setAckError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Você não tem permissão para reconhecer alertas.',
          fallbackMessage: 'Não foi possível marcar o alerta como visto.',
        })
      );
    }
  };

  const handleNotifyEmail = async () => {
    setSendingEmail(true);
    setNotifyFeedback('');
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        setNotifyFeedback('Sessão expirada. Faça login novamente para enviar notificações.');
        return;
      }
      const res = await fetch('/api/notifications/low-stock', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          recipientEmail: company.alertEmail || '',
          companyName: company.name,
          alerts: alerts.filter((a) => !a.acknowledged),
        }),
      });
      const data = await res.json();
      setNotifyFeedback(data.message || data.error || 'Notificação processada.');
    } catch {
      setNotifyFeedback('Não foi possível contatar o servidor de notificações.');
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F2F4F7]">Alertas de Estoque Baixo</h2>
          <p className="text-xs text-[#8C95A6] mt-0.5 tabular-nums">
            {alerts.length} alertas ativos sem duplicação · Destinatário:{' '}
            <span className="font-mono text-[#C3C9D4]">
              {company.alertEmail || 'não configurado'}
            </span>
          </p>
        </div>
        {alerts.length > 0 && company.alertEmail && (
          <button
            type="button"
            disabled={sendingEmail}
            onClick={handleNotifyEmail}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#181C24] border border-[#C9A45C]/50 text-xs font-semibold text-[#DDBB73] hover:bg-[#C9A45C]/15 cursor-pointer"
          >
            <Mail className="w-4 h-4" />
            {sendingEmail ? 'Enviando…' : 'Notificar almoxarife por e-mail'}
          </button>
        )}
      </div>

      {notifyFeedback && (
        <div className="p-3.5 rounded-lg bg-[#C9A45C]/10 border border-[#C9A45C]/30 text-xs text-[#DDBB73]">
          {notifyFeedback}
        </div>
      )}
      {ackError && (
        <div className="p-3.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
          {ackError}
        </div>
      )}

      {alerts.length === 0 ? (
        <div className="bg-[#12151B] border border-[#242934] rounded-xl p-12 text-center">
          <Check className="w-9 h-9 text-[#22C55E] mx-auto mb-3" />
          <h3 className="text-base font-semibold text-[#F2F4F7]">Estoque em níveis nominais</h3>
          <p className="text-sm text-[#8C95A6] mt-1">
            Nenhum material está abaixo da quantidade mínima cadastrada.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {alerts.map((al) => {
            const mat = materials.find((m) => m.id === al.materialId);
            const critColor =
              al.criticality === 'Zerado'
                ? 'text-[#EF4444]'
                : al.criticality === 'Crítico'
                ? 'text-[#F97316]'
                : 'text-[#E5A93C]';

            return (
              <div
                key={al.id}
                className="bg-[#12151B] border border-[#242934] rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <AlertTriangle className={`w-3.5 h-3.5 shrink-0 ${critColor}`} />
                      <span className={`font-semibold ${critColor}`}>{al.criticality}</span>
                      <span className="text-[#5C6475]">·</span>
                      <span className="font-mono text-[#DDBB73]">{al.materialCode}</span>
                    </div>
                    <h3 className="text-base font-semibold text-[#F2F4F7] mt-1">
                      {al.materialName}
                    </h3>
                    <p className="text-xs text-[#8C95A6] mt-0.5">
                      {al.location || (mat ? formatLocation(mat) : '—')} · Atualizado{' '}
                      {formatTimestamp(al.updatedAt)}
                    </p>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <p className={`text-lg font-semibold ${critColor}`}>
                      {formatQuantity(al.currentQuantity, al.unit || 'un')}
                    </p>
                    <p className="text-[11px] text-[#8C95A6]">
                      mín. {formatQuantity(al.minQuantity, al.unit || 'un')}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#1E232E]">
                  {mat && (
                    <>
                      {(!permissions || permissions.canMoveStock) && (
                        <button
                          type="button"
                          onClick={() => onOpenMovement(mat)}
                          className="px-3.5 py-2 rounded-lg bg-[#C9A45C] text-[#090B0E] text-xs font-semibold hover:bg-[#DDBB73] cursor-pointer"
                        >
                          Repor estoque
                        </button>
                      )}
                      {(!permissions || permissions.canViewMap) && (
                        <button
                          type="button"
                          onClick={() => onLocateMaterial(mat)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#181C24] border border-[#242934] text-xs text-[#F2F4F7] cursor-pointer"
                        >
                          <MapPin className="w-3.5 h-3.5 text-[#C9A45C]" />
                          Mapa
                        </button>
                      )}
                    </>
                  )}
                  {!al.acknowledged ? (
                    <button
                      type="button"
                      onClick={() => handleAcknowledge(al.id)}
                      className="ml-auto px-3 py-2 rounded-lg text-xs text-[#8C95A6] hover:text-[#F2F4F7] cursor-pointer"
                    >
                      Marcar como visto
                    </button>
                  ) : (
                    <span className="ml-auto text-[11px] text-[#8C95A6]">Visualizado</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
