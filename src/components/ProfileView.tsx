import React, { useEffect, useRef, useState } from 'react';
import {
  EmailAuthProvider,
  User as FirebaseUser,
  reauthenticateWithCredential,
  updatePassword,
  verifyBeforeUpdateEmail,
} from 'firebase/auth';
import {
  Camera,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  Phone,
  Save,
  Shield,
  Trash2,
  User,
  Briefcase,
  AlertCircle,
} from 'lucide-react';
import { AccessLevel, Company, CompanyMember, LEVEL_DESCRIPTIONS } from '../types/almox';
import { updateOwnProfile } from '../lib/almoxService';
import { formatFirestoreErrorMessage } from '../lib/firebase';

interface ProfileViewProps {
  company: Company;
  member: CompanyMember;
  user: FirebaseUser;
  actorLevel: AccessLevel;
}

const MAX_PHOTO_DATA_URL_LENGTH = 180000;

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

async function compressImageToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecione um arquivo de imagem válido (JPG, PNG ou WebP).');
  }
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Formato de imagem não suportado pelo navegador.'));
    image.src = rawUrl;
  });

  const maxSide = 320;
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Não foi possível processar a imagem no navegador.');
  }
  ctx.fillStyle = '#11141B';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.82;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > MAX_PHOTO_DATA_URL_LENGTH && quality > 0.35) {
    quality -= 0.1;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  if (dataUrl.length > MAX_PHOTO_DATA_URL_LENGTH) {
    throw new Error('A imagem ficou muito grande mesmo após compressão. Escolha uma foto mais leve.');
  }
  return dataUrl;
}

export const ProfileView: React.FC<ProfileViewProps> = ({ company, member, user, actorLevel }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [displayName, setDisplayName] = useState(member.displayName || user.displayName || '');
  const [email, setEmail] = useState(member.email || user.email || '');
  const [phone, setPhone] = useState(member.phone || '');
  const [jobTitle, setJobTitle] = useState(member.jobTitle || member.department || '');
  const [photoUrl, setPhotoUrl] = useState(member.photoUrl || '');

  const [savingProfile, setSavingProfile] = useState(false);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Password / auth email state (active only when Firebase account has password provider)
  const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [authFeedback, setAuthFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setDisplayName(member.displayName || user.displayName || '');
    setEmail(member.email || user.email || '');
    setPhone(member.phone || '');
    setJobTitle(member.jobTitle || member.department || '');
    setPhotoUrl(member.photoUrl || '');
  }, [member.uid, member.displayName, member.email, member.phone, member.jobTitle, member.department, member.photoUrl, user.displayName, user.email]);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessingPhoto(true);
    setProfileFeedback(null);
    try {
      const compressed = await compressImageToDataUrl(file);
      setPhotoUrl(compressed);
    } catch (err) {
      setProfileFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao processar a foto selecionada.',
      });
    } finally {
      setProcessingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileFeedback(null);
    const cleanName = displayName.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanName) {
      setProfileFeedback({ type: 'error', text: 'Informe seu nome completo.' });
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setProfileFeedback({ type: 'error', text: 'Informe um endereço de e-mail válido.' });
      return;
    }

    setSavingProfile(true);
    try {
      await updateOwnProfile({
        companyId: company.id,
        uid: member.uid,
        displayName: cleanName,
        email: cleanEmail,
        phone: phone.trim(),
        jobTitle: jobTitle.trim(),
        department: jobTitle.trim().slice(0, 80),
        photoUrl,
      });

      let extraNote = '';
      if (hasPasswordProvider && user.email && cleanEmail !== user.email.toLowerCase()) {
        extraNote =
          ' Para alterar também o e-mail de login, use o campo de senha atual abaixo e confirme pelo link enviado ao novo e-mail.';
      }
      setProfileFeedback({
        type: 'success',
        text: `Perfil atualizado com sucesso.${extraNote}`,
      });
    } catch (err) {
      setProfileFeedback({
        type: 'error',
        text: formatFirestoreErrorMessage(err),
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdateCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthFeedback(null);
    if (!hasPasswordProvider || !user.email) return;

    const wantsPasswordChange = newPassword.trim().length > 0 || confirmPassword.trim().length > 0;
    const cleanEmail = email.trim().toLowerCase();
    const wantsEmailChange = cleanEmail.length > 0 && cleanEmail !== user.email.toLowerCase();

    if (!wantsPasswordChange && !wantsEmailChange) {
      setAuthFeedback({
        type: 'error',
        text: 'Preencha uma nova senha ou altere o campo de e-mail acima antes de atualizar credenciais.',
      });
      return;
    }
    if (!currentPassword) {
      setAuthFeedback({
        type: 'error',
        text: 'Informe sua senha atual para confirmar a alteração.',
      });
      return;
    }
    if (wantsPasswordChange) {
      if (newPassword.length < 6) {
        setAuthFeedback({
          type: 'error',
          text: 'A nova senha deve ter pelo menos 6 caracteres.',
        });
        return;
      }
      if (newPassword !== confirmPassword) {
        setAuthFeedback({
          type: 'error',
          text: 'A confirmação da nova senha não confere.',
        });
        return;
      }
    }

    setSavingPassword(true);
    try {
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);

      const doneParts: string[] = [];
      if (wantsPasswordChange) {
        await updatePassword(user, newPassword);
        doneParts.push('senha do app atualizada');
      }
      if (wantsEmailChange) {
        await verifyBeforeUpdateEmail(user, cleanEmail);
        doneParts.push(`link de verificação enviado para ${cleanEmail}`);
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setAuthFeedback({
        type: 'success',
        text: `Concluído: ${doneParts.join(' e ')}.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      let friendly = 'Não foi possível atualizar suas credenciais. Verifique sua senha atual.';
      if (/wrong-password|invalid-credential/i.test(msg)) {
        friendly = 'Senha atual incorreta.';
      } else if (/requires-recent-login/i.test(msg)) {
        friendly = 'Por segurança, saia e entre novamente antes de alterar sua senha.';
      } else if (/email-already-in-use/i.test(msg)) {
        friendly = 'Este e-mail já está em uso por outra conta.';
      } else if (/weak-password/i.test(msg)) {
        friendly = 'Escolha uma senha mais forte (mínimo de 6 caracteres).';
      }
      setAuthFeedback({ type: 'error', text: friendly });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold text-[#F1F3F6]">Meu Perfil</h2>
        <p className="text-sm text-[#A5AEBD] mt-1">
          Edite apenas as informações da sua própria conta. Seu nível de permissão é protegido no servidor e não pode ser alterado aqui.
        </p>
      </div>

      {/* Read-only access level banner */}
      <div className="bg-[#11141B] border border-[#202632] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#C8A86B]/15 border border-[#C8A86B]/30 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-[#C8A86B]" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs uppercase tracking-wider font-semibold text-[#8A93A5]">
                Nível de acesso
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-lg bg-[#C8A86B]/15 text-[#E5C98E] border border-[#C8A86B]/30">
                <Shield className="w-3.5 h-3.5" />
                Nível {actorLevel}
              </span>
            </div>
            <p className="text-sm text-[#D6DBE4] mt-1">
              {LEVEL_DESCRIPTIONS[actorLevel]}
            </p>
            <p className="text-xs text-[#8A93A5] mt-1">
              Bloqueado para autoedição pela regra de segurança do banco de dados. Apenas outro usuário autorizado pode alterar níveis.
            </p>
          </div>
        </div>
      </div>

      {/* Main profile form */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-[#11141B] border border-[#202632] rounded-2xl p-6 space-y-6"
      >
        {/* Photo section */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-6 border-b border-[#202632]">
          <div className="relative w-20 h-20 rounded-2xl bg-[#1A202C] border border-[#2A3242] overflow-hidden flex items-center justify-center shrink-0">
            {photoUrl ? (
              <img
                src={photoUrl}
                alt={displayName || 'Foto de perfil'}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-xl font-bold text-[#C8A86B]">
                {getInitials(displayName || member.displayName || user.email || 'U')}
              </span>
            )}
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[#F1F3F6]">Foto do perfil</h3>
            <p className="text-xs text-[#8A93A5]">
              JPG, PNG ou WebP. A imagem é ajustada automaticamente antes de salvar.
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handlePhotoChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={processingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium bg-[#181D27] border border-[#2B3344] text-[#F1F3F6] hover:border-[#C8A86B]/50 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Camera className="w-3.5 h-3.5 text-[#C8A86B]" />
                {processingPhoto ? 'Processando...' : photoUrl ? 'Trocar foto' : 'Enviar foto'}
              </button>
              {photoUrl && (
                <button
                  type="button"
                  onClick={() => setPhotoUrl('')}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium bg-red-500/10 border border-red-500/25 text-red-300 hover:bg-red-500/20 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remover
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#A5AEBD] flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[#C8A86B]" />
              Nome
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Seu nome completo"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-[#262D3B] text-sm text-[#F1F3F6] focus:outline-none focus:border-[#C8A86B]/70"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#A5AEBD] flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-[#C8A86B]" />
              Cargo
            </label>
            <input
              type="text"
              maxLength={100}
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="Ex.: Almoxarife, Técnico, Encarregado..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-[#262D3B] text-sm text-[#F1F3F6] focus:outline-none focus:border-[#C8A86B]/70"
            />
            <p className="text-[11px] text-[#8A93A5]">
              Apenas título de exibição — não tem efeito nas permissões.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#A5AEBD] flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[#C8A86B]" />
              E-mail de contato
            </label>
            <input
              type="email"
              required
              maxLength={180}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@empresa.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-[#262D3B] text-sm text-[#F1F3F6] focus:outline-none focus:border-[#C8A86B]/70"
            />
            {!hasPasswordProvider && (
              <p className="text-[11px] text-[#8A93A5]">
                Seu login continua usando sua conta Google ({user.email}). Este campo atualiza o e-mail exibido no cadastro da empresa.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#A5AEBD] flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-[#C8A86B]" />
              Telefone
            </label>
            <input
              type="tel"
              maxLength={40}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(00) 00000-0000"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-[#262D3B] text-sm text-[#F1F3F6] focus:outline-none focus:border-[#C8A86B]/70"
            />
          </div>
        </div>

        {profileFeedback && (
          <div
            className={`rounded-xl px-4 py-3 text-sm flex items-start gap-2.5 border ${
              profileFeedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                : 'bg-red-500/10 border-red-500/30 text-red-200'
            }`}
          >
            {profileFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{profileFeedback.text}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile || processingPhoto}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#C8A86B] text-[#0B0D12] text-sm font-semibold hover:bg-[#D4B77C] transition-colors cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {savingProfile ? 'Salvando...' : 'Salvar perfil'}
          </button>
        </div>
      </form>

      {/* Password & login credentials section */}
      <div className="bg-[#11141B] border border-[#202632] rounded-2xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#1A202C] border border-[#2B3344] flex items-center justify-center shrink-0">
            <KeyRound className="w-4 h-4 text-[#C8A86B]" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#F1F3F6]">Senha do app</h3>
            <p className="text-xs text-[#8A93A5] mt-0.5">
              {hasPasswordProvider
                ? 'Confirme sua senha atual para alterar a senha do app ou solicitar a troca do e-mail de login.'
                : 'Esta conta está conectada via Login Google.'}
            </p>
          </div>
        </div>

        {hasPasswordProvider ? (
          <form onSubmit={handleUpdateCredentials} className="space-y-4 pt-2">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#A5AEBD]">Senha atual</label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-[#262D3B] text-sm text-[#F1F3F6] focus:outline-none focus:border-[#C8A86B]/70"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#A5AEBD]">Nova senha</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-[#262D3B] text-sm text-[#F1F3F6] focus:outline-none focus:border-[#C8A86B]/70"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#A5AEBD]">Confirmar nova senha</label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita a nova senha"
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-[#262D3B] text-sm text-[#F1F3F6] focus:outline-none focus:border-[#C8A86B]/70"
                />
              </div>
            </div>

            {authFeedback && (
              <div
                className={`rounded-xl px-4 py-3 text-sm flex items-start gap-2.5 border ${
                  authFeedback.type === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : 'bg-red-500/10 border-red-500/30 text-red-200'
                }`}
              >
                {authFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{authFeedback.text}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPassword}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#181D27] border border-[#2B3344] text-sm font-medium text-[#F1F3F6] hover:border-[#C8A86B]/60 transition-colors cursor-pointer disabled:opacity-50"
              >
                <KeyRound className="w-4 h-4 text-[#C8A86B]" />
                {savingPassword ? 'Atualizando...' : 'Atualizar credenciais'}
              </button>
            </div>
          </form>
        ) : (
          <div className="rounded-xl bg-[#0B0D12] border border-[#202632] px-4 py-3.5 text-xs text-[#A5AEBD] leading-relaxed">
            Como o aplicativo atualmente utiliza apenas <strong className="text-[#F1F3F6]">Login com Google</strong>, a senha e o e-mail de autenticação são gerenciados diretamente na sua conta Google. Para permitir senhas próprias dentro do app, é necessário ativar o provedor <strong className="text-[#F1F3F6]">E-mail/Senha</strong> no painel do Firebase Authentication.
          </div>
        )}
      </div>
    </div>
  );
};
