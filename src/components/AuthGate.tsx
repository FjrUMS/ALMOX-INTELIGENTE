import React, { useEffect, useState } from 'react';
import { Building2, Clock, KeyRound, LogOut, ShieldCheck, ArrowRight, AlertCircle } from 'lucide-react';
import { User } from 'firebase/auth';
import { createCompanyWorkspace, requestCompanyAccess } from '../lib/almoxService';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import { Company, CompanyMember } from '../types/almox';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthGateProps {
  user: User | null;
  authLoading: boolean;
  signingIn: boolean;
  authError: string;
  onGoogleSignIn: () => void;
  onSignOut: () => void;
  pendingCompanyName?: string;
  pendingMember?: CompanyMember | null;
  onCompanyReady: (company: Company) => void;
  onAccessRequested: (companyId: string, companyName: string) => void;
  hasNoCompany: boolean;
  missingMembership?: boolean;
  onResetCompany?: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  user,
  authLoading,
  signingIn,
  authError,
  onGoogleSignIn,
  onSignOut,
  pendingCompanyName,
  pendingMember,
  onCompanyReady,
  onAccessRequested,
  hasNoCompany,
  missingMembership = false,
  onResetCompany,
}) => {
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [companyName, setCompanyName] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [alertEmail, setAlertEmail] = useState(user?.email || '');
  const [inviteCode, setInviteCode] = useState('');
  const [department, setDepartment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (user?.email) {
      setAlertEmail((prev) => prev || user.email || '');
    }
  }, [user?.email]);

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (companyName.trim().length < 2) {
      setLocalError('Informe o nome da empresa (mínimo 2 caracteres).');
      return;
    }
    setSubmitting(true);
    setLocalError('');
    try {
      const company = await createCompanyWorkspace({
        ownerUid: user.uid,
        ownerName: user.displayName || user.email?.split('@')[0] || 'Administrador',
        ownerEmail: user.email || '',
        companyName: companyName.trim(),
        cnpj: cnpj.trim(),
        alertEmail: (alertEmail || user.email || '').trim(),
      });
      onCompanyReady(company);
    } catch (err) {
      setLocalError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Não foi possível criar a empresa com esta conta. Verifique se seu e-mail está verificado.',
          fallbackMessage: 'Falha ao criar empresa.',
        })
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitting(true);
    setLocalError('');
    try {
      const res = await requestCompanyAccess({
        uid: user.uid,
        displayName: user.displayName || user.email?.split('@')[0] || 'Usuário',
        email: user.email || '',
        inviteCode: inviteCode.trim().toUpperCase(),
        department: department.trim() || 'Operação',
      });
      onAccessRequested(res.companyId, res.companyName);
    } catch (err) {
      setLocalError(
        formatFirestoreErrorMessage(err, {
          permissionMessage: 'Não foi possível solicitar acesso com este código. Verifique seu login e tente novamente.',
          fallbackMessage: 'Falha ao solicitar acesso.',
        })
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#0A0C10] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <img
            src="/src/assets/images/almox_emblem_icon_1797879152334.jpg"
            alt="UM Studios — ALMOX Inteligente"
            className="w-14 h-14 rounded-xl object-cover border border-[#232A36]"
            referrerPolicy="no-referrer"
          />
          <div className="text-center">
            <p className="text-[11px] font-medium tracking-[0.18em] text-[#C8A86B]">UM STUDIOS</p>
            <p className="text-sm text-[#8E97A8] mt-1">Carregando ambiente seguro…</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#090B0E] text-[#F2F4F7] grid lg:grid-cols-12">
      {/* Left Brand Architectural Split */}
      <div className="relative hidden lg:flex lg:col-span-7 flex-col justify-between overflow-hidden border-r border-[#242934] min-h-screen">
        <img
          src="/src/assets/images/warehouse_obsidian_hero_1797879151720.jpg"
          alt="Almoxarifado industrial moderno em preto metálico e dourado"
          className="absolute inset-0 w-full h-full object-cover"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#090B0E] via-[#090B0E]/70 to-[#090B0E]/40" />

        <div className="relative z-10 p-10 flex items-center gap-3.5">
          <img
            src="/src/assets/images/almox_emblem_icon_1797879152334.jpg"
            alt="Emblema UM Studios ALMOX"
            className="w-10 h-10 rounded-lg object-cover border border-[#C8A86B]/35"
            referrerPolicy="no-referrer"
          />
          <div>
            <p className="text-[11px] font-semibold tracking-[0.16em] text-[#C8A86B]">UM STUDIOS</p>
            <p className="text-base font-semibold tracking-tight text-[#F1F3F6] leading-tight">
              ALMOX Inteligente
            </p>
          </div>
        </div>

        <div className="relative z-10 p-10 max-w-xl">
          <p className="text-xs font-medium tracking-wider text-[#C8A86B] mb-3">
            Gestão Industrial Multiempresa
          </p>
          <h1 className="text-4xl font-semibold leading-tight text-[#F2F4F7] text-balance mb-5">
            Controle total do almoxarifado no notebook, Android e iOS.
          </h1>
          <p className="text-sm text-[#C3C9D4] leading-relaxed mb-8 max-w-lg">
            Mapa interativo com rotas internas, etiquetas e leitura de QR Code pela câmera,
            requisições de materiais vinculadas ao cadastro real, histórico imutável e assistente
            de inteligência artificial com dados da sua empresa.
          </p>
          <div className="grid grid-cols-3 gap-6 pt-6 border-t border-white/10 text-xs">
            <div>
              <p className="font-mono text-[#C9A45C] font-semibold mb-1">Tempo real</p>
              <p className="text-[#A8B0BF]">Sincronização entre dispositivos</p>
            </div>
            <div>
              <p className="font-mono text-[#C9A45C] font-semibold mb-1">Isolamento</p>
              <p className="text-[#A8B0BF]">Ambiente exclusivo por empresa</p>
            </div>
            <div>
              <p className="font-mono text-[#C9A45C] font-semibold mb-1">PWA</p>
              <p className="text-[#A8B0BF]">Instalável em Android e iOS</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication / Onboarding Column */}
      <div className="lg:col-span-5 flex flex-col justify-between p-6 sm:p-10 lg:p-12 min-h-screen">
        <div className="flex items-center justify-between lg:hidden mb-8">
          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/almox_emblem_icon_1797879152334.jpg"
              alt="ALMOX"
              className="w-9 h-9 rounded-lg object-cover border border-[#C9A45C]/40"
              referrerPolicy="no-referrer"
            />
            <span className="text-base font-bold text-[#F2F4F7]">ALMOX Inteligente</span>
          </div>
          <PWAInstallButton compact />
        </div>

        <div className="my-auto w-full max-w-md mx-auto">
          {/* State 1: Not Signed In */}
          {!user && (
            <div>
              <h2 className="text-2xl font-semibold text-[#F2F4F7] mb-2">Acessar sua conta</h2>
              <p className="text-sm text-[#8C95A6] leading-relaxed mb-8">
                Entre com sua conta Google verificada. Sua sessão permanece ativa neste dispositivo
                até você sair manualmente.
              </p>

              {authError && (
                <div className="mb-5 flex items-start gap-2.5 p-3.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={signingIn}
                onClick={onGoogleSignIn}
                className="w-full min-h-[48px] flex items-center justify-center gap-3 px-5 py-3 rounded-lg bg-[#C9A45C] text-[#090B0E] font-semibold text-sm hover:bg-[#DDBB73] transition-colors disabled:opacity-60 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{signingIn ? 'Autenticando…' : 'Entrar com Google'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <div className="mt-8 pt-6 border-t border-[#242934] space-y-3 text-xs text-[#8C95A6]">
                <p>
                  Novos usuários podem criar um ambiente empresarial exclusivo ou solicitar acesso a
                  uma empresa existente via código de convite (sujeito à aprovação do administrador).
                </p>
                <div className="pt-2 hidden lg:block max-w-[220px]">
                  <PWAInstallButton />
                </div>
              </div>
            </div>
          )}

          {/* State 2: Signed In, Waiting Admin Approval */}
          {user && pendingMember && pendingMember.status === 'pending' && (
            <div className="space-y-6">
              <div className="w-12 h-12 rounded-xl bg-[#E5A93C]/10 border border-[#E5A93C]/30 flex items-center justify-center text-[#E5A93C]">
                <Clock className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-2xl font-semibold text-[#F2F4F7] mb-2">Aguardando aprovação</h2>
                <p className="text-sm text-[#8C95A6] leading-relaxed">
                  Seu e-mail <span className="text-[#F2F4F7] font-mono text-xs">{user.email}</span>{' '}
                  foi confirmado e sua solicitação de acesso para{' '}
                  <strong className="text-[#F2F4F7]">{pendingCompanyName || 'a empresa'}</strong>{' '}
                  está pendente de aprovação pelo administrador responsável.
                </p>
              </div>
              <div className="pt-4 border-t border-[#242934] flex items-center gap-3">
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#181C24] border border-[#242934] text-sm text-[#F2F4F7] hover:border-[#C9A45C]/50 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Sair da conta
                </button>
              </div>
            </div>
          )}

          {/* State 3: Suspended Member */}
          {user && pendingMember && pendingMember.status === 'suspended' && (
            <div className="space-y-6">
              <div className="w-12 h-12 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 flex items-center justify-center text-[#EF4444]">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-2xl font-semibold text-[#F2F4F7] mb-2">Acesso suspenso</h2>
                <p className="text-sm text-[#8C95A6] leading-relaxed">
                  Sua conta foi suspensa pelo administrador da empresa. Entre em contato com o
                  responsável pelo almoxarifado para reativação.
                </p>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#181C24] border border-[#242934] text-sm text-[#F2F4F7] hover:border-[#C9A45C]/50 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sair
              </button>
            </div>
          )}

          {/* State 3b: Signed In, Active Company ID present but membership record missing/removed */}
          {user && missingMembership && (
            <div className="space-y-6">
              <div className="w-12 h-12 rounded-xl bg-[#E5A93C]/10 border border-[#E5A93C]/30 flex items-center justify-center text-[#E5A93C]">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-2xl font-semibold text-[#F2F4F7] mb-2">Vínculo não encontrado</h2>
                <p className="text-sm text-[#8C95A6] leading-relaxed">
                  Não encontramos seu vínculo ativo na empresa selecionada para a conta{' '}
                  <span className="text-[#F2F4F7] font-mono text-xs">{user.email}</span>. Ele pode
                  ter sido removido pelo administrador ou ainda não foi concluído.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {onResetCompany && (
                  <button
                    type="button"
                    onClick={onResetCompany}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#C9A45C] text-[#090B0E] text-sm font-semibold hover:bg-[#DDBB73] cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    Usar outro código / Criar empresa
                  </button>
                )}
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#181C24] border border-[#242934] text-sm text-[#F2F4F7] hover:border-[#C9A45C]/50 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Sair
                </button>
              </div>
            </div>
          )}

          {/* State 4: Signed In, Needs to Create or Join a Company */}
          {user && hasNoCompany && (
            <div>
              <div className="flex items-center justify-between mb-6">
                <div>
                  <p className="text-xs text-[#C9A45C] font-medium mb-1">
                    {user.displayName || user.email}
                  </p>
                  <h2 className="text-2xl font-semibold text-[#F2F4F7]">Configurar empresa</h2>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="p-2 rounded-lg text-[#8C95A6] hover:text-[#F2F4F7] hover:bg-[#181C24] cursor-pointer"
                  title="Sair"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#12151B] border border-[#242934] rounded-lg mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setMode('create');
                    setLocalError('');
                  }}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'create'
                      ? 'bg-[#C9A45C] text-[#090B0E]'
                      : 'text-[#8C95A6] hover:text-[#F2F4F7]'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  Criar empresa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('join');
                    setLocalError('');
                  }}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'join'
                      ? 'bg-[#C9A45C] text-[#090B0E]'
                      : 'text-[#8C95A6] hover:text-[#F2F4F7]'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Entrar com código
                </button>
              </div>

              {localError && (
                <div className="mb-4 flex items-start gap-2.5 p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{localError}</span>
                </div>
              )}

              {mode === 'create' ? (
                <form onSubmit={handleCreateCompany} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
                      Nome da empresa *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Ex.: Metalúrgica Horizonte Ltda"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#12151B] border border-[#242934] text-sm text-[#F2F4F7] placeholder:text-[#5C6475] focus:border-[#C9A45C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
                      CNPJ ou identificação (opcional)
                    </label>
                    <input
                      type="text"
                      maxLength={32}
                      value={cnpj}
                      onChange={(e) => setCnpj(e.target.value)}
                      placeholder="00.000.000/0001-00"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#12151B] border border-[#242934] text-sm font-mono text-[#F2F4F7] placeholder:text-[#5C6475] focus:border-[#C9A45C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
                      E-mail para alertas de estoque baixo
                    </label>
                    <input
                      type="email"
                      maxLength={180}
                      value={alertEmail}
                      onChange={(e) => setAlertEmail(e.target.value)}
                      placeholder="almoxarifado@empresa.com.br"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#12151B] border border-[#242934] text-sm text-[#F2F4F7] placeholder:text-[#5C6475] focus:border-[#C9A45C] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[46px] mt-2 py-2.5 px-5 rounded-lg bg-[#C9A45C] text-[#090B0E] text-sm font-semibold hover:bg-[#DDBB73] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Criando ambiente isolado…' : 'Criar ambiente da empresa'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleJoinCompany} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
                      Código de convite da empresa *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={24}
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                      placeholder="Ex.: META-A9K2P"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#12151B] border border-[#242934] text-sm font-mono uppercase tracking-wider text-[#F2F4F7] placeholder:text-[#5C6475] focus:border-[#C9A45C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#8C95A6] mb-1.5">
                      Setor / Departamento
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="Ex.: Manutenção Mecânica"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#12151B] border border-[#242934] text-sm text-[#F2F4F7] placeholder:text-[#5C6475] focus:border-[#C9A45C] focus:outline-none"
                    />
                  </div>
                  <p className="text-xs text-[#8C95A6] leading-relaxed">
                    Após enviar, seu cadastro ficará pendente até a aprovação do administrador da
                    empresa.
                  </p>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[46px] mt-2 py-2.5 px-5 rounded-lg bg-[#C9A45C] text-[#090B0E] text-sm font-semibold hover:bg-[#DDBB73] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Enviando solicitação…' : 'Solicitar acesso à empresa'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        <footer className="mt-10 pt-4 border-t border-[#242934]/60 text-xs text-[#6B7280] flex items-center justify-between">
          <span>ALMOX Inteligente</span>
          <span>LGPD · Dados isolados por empresa</span>
        </footer>
      </div>
    </div>
  );
};
