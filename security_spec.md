# Especificação de Segurança — ALMOX Inteligente

## 1. Invariantes de Dados (Master Source of Truth)
1. **Isolamento Multiempresa**: Todos os dados operacionais pertencem a `/companies/{companyId}`. Nenhum usuário pode ler ou gravar em subcoleções de uma empresa na qual não tenha `/companies/{companyId}/members/{request.auth.uid}` com `status == 'approved'`.
2. **Aprovação Obrigatória**: Um usuário que solicita entrada via `inviteCodes/{code}` só pode criar seu próprio registro de membro com `status: 'pending'` e `role: 'consulta'`. Somente um `admin` aprovado da empresa pode aprovar ou elevar privilégios.
3. **Unicidade de Código**: Códigos manuais de materiais são únicos dentro de cada empresa através de `/companies/{companyId}/materialCodes/{normalizedCode}`.
4. **Integridade de Estoque**: Movimentações são imutáveis (`allow update, delete: if false`) e o saldo (`quantity`) de um material nunca pode ser negativo (`>= 0`).
5. **Requisições Desacopladas**: Toda requisição vincula-se a um `materialId` existente, registra `requesterUid == request.auth.uid` imutável e inicia obrigatoriamente com `status: 'Pendente'`. Enviar requisição não altera saldo.
6. **PII e E-mails Verificados**: Todas as escritas exigem `request.auth.token.email_verified == true`. `/userDirectory/{uid}` é estritamente privado do dono.
7. **Admin da Plataforma**: `almoxums@gmail.com` (com `email_verified == true`) possui permissão administrativa global somente para suporte e gestão SaaS.

## 2. Dirty Dozen — Payloads de Ataque Bloqueados
1. Cross-tenant read em `/companies/empresa-b/materials` por membro da `empresa-a` -> `PERMISSION_DENIED`.
2. Auto-promoção de membro criando `/members/{uid}` com `role: 'admin'` e `status: 'approved'` via convite -> `PERMISSION_DENIED`.
3. Shadow update injetando `isAdmin: true` em `/userDirectory/{uid}` -> `PERMISSION_DENIED`.
4. Estoque negativo atualizando `quantity: -5` em `/materials/{id}` -> `PERMISSION_DENIED`.
5. Spoof de `requesterUid` em `/requisitions/{id}` apontando para outro usuário -> `PERMISSION_DENIED`.
6. Criação de requisição já com `status: 'Atendida'` -> `PERMISSION_DENIED`.
7. Alteração/exclusão retroativa de `/movements/{id}` -> `PERMISSION_DENIED`.
8. Alteração/exclusão retroativa de `/auditLogs/{id}` -> `PERMISSION_DENIED`.
9. Injeção de ID malicioso com > 128 chars em `materialId` -> `PERMISSION_DENIED`.
10. Escrita com `email_verified: false` -> `PERMISSION_DENIED`.
11. Criação de timestamp forjado no passado (`createdAt != request.time`) -> `PERMISSION_DENIED`.
12. Lista global sem filtro em `/userDirectory` ou `/companies` por usuário comum -> `PERMISSION_DENIED`.
