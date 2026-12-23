import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  runTransaction,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  ACCESS_LEVELS,
  AccessLevel,
  Company,
  CompanyMember,
  CustomRole,
  DEFAULT_LEVEL_PERMISSIONS,
  LEVEL_ROLE_IDS,
  MAX_STOCK_QUANTITY,
  MapElement,
  Material,
  MovementType,
  PERMISSION_LABELS,
  RequisitionStatus,
  RolePermissions,
  SYSTEM_ROLES,
  computeCriticality,
  formatLocation,
  getAccessLevelFromRole,
  inferJobTitleFromLegacyRole,
  isLegacyRoleId,
  makeSafeId,
  normalizeCode,
  roleIdForLevel,
  sanitizeAllowedCategories,
  sanitizeAllowedScreens,
} from '../types/almox';
import { computeOnboxPeriod } from './onboxPeriod';

function generateInviteCode(name: string): string {
  const base = name
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4)
    .padEnd(4, 'X');
  const suffix = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5).padEnd(5, '0');
  return `${base}-${suffix}`;
}

export async function recordAuditLog(
  companyId: string,
  actorUid: string,
  actorName: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string
): Promise<void> {
  const logId = makeSafeId('log');
  const path = `companies/${companyId}/auditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'companies', companyId, 'auditLogs', logId), {
      id: logId,
      companyId,
      actorUid,
      actorName: actorName.slice(0, 120),
      action: action.slice(0, 80),
      entityType: entityType.slice(0, 48),
      entityId: entityId.slice(0, 128),
      summary: summary.slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Audit log write failed:', path, err);
  }
}

export async function createCompanyWorkspace(params: {
  ownerUid: string;
  ownerName: string;
  ownerEmail: string;
  companyName: string;
  cnpj?: string;
  alertEmail?: string;
  primaryColor?: string;
  aislePrefix?: string;
}): Promise<Company> {
  const companyId = makeSafeId('emp');
  const inviteCode = generateInviteCode(params.companyName);
  const companyData = {
    id: companyId,
    name: params.companyName.trim().slice(0, 120),
    cnpj: (params.cnpj || '').trim().slice(0, 32),
    inviteCode,
    plan: 'Enterprise' as const,
    maxUsers: 100,
    maxMaterials: 50000,
    primaryColor: (params.primaryColor || '#C9A45C').slice(0, 24),
    logoUrl: '',
    alertEmail: (params.alertEmail || params.ownerEmail).trim().slice(0, 180),
    aislePrefix: (params.aislePrefix || 'Corredor').trim().slice(0, 24),
    mapWidth: 1200,
    mapHeight: 720,
    ownerUid: params.ownerUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    // 1. Create company first so isCompanyOwner() rules pass on subcollections
    await setDoc(doc(db, 'companies', companyId), companyData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `companies/${companyId}`);
  }

  // 2. Batch create owner member, system roles, invite pointer, and userDirectory
  const batch = writeBatch(db);
  batch.set(doc(db, 'companies', companyId, 'members', params.ownerUid), {
    uid: params.ownerUid,
    companyId,
    displayName: params.ownerName.slice(0, 120) || 'Coordenador',
    email: params.ownerEmail.slice(0, 180),
    role: 'nivel_1',
    accessLevel: 1,
    status: 'approved',
    jobTitle: 'Coordenador',
    department: 'Coordenação',
    allowedCategories: [],
    allowedScreens: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const role of SYSTEM_ROLES) {
    batch.set(doc(db, 'companies', companyId, 'roles', role.id), {
      id: role.id,
      name: role.name,
      description: role.description || '',
      permissions: role.permissions,
      allowedCategories: sanitizeAllowedCategories(role.allowedCategories),
      isSystem: true,
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'inviteCodes', inviteCode), {
    inviteCode,
    companyId,
    companyName: companyData.name,
    ownerUid: params.ownerUid,
    createdAt: serverTimestamp(),
  });

  const dirRef = doc(db, 'userDirectory', params.ownerUid);
  let existingIds: string[] = [];
  try {
    const dirSnap = await getDoc(dirRef);
    if (dirSnap.exists()) {
      existingIds = Array.isArray(dirSnap.data().companyIds) ? dirSnap.data().companyIds : [];
    }
  } catch {
    existingIds = [];
  }
  const merged = Array.from(new Set([...existingIds, companyId])).slice(0, 10);
  batch.set(dirRef, {
    uid: params.ownerUid,
    displayName: params.ownerName.slice(0, 120) || 'Usuário',
    email: params.ownerEmail.slice(0, 180),
    activeCompanyId: companyId,
    companyIds: merged,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `companies/${companyId}/bootstrap`);
  }

  await recordAuditLog(
    companyId,
    params.ownerUid,
    params.ownerName,
    'EMPRESA_CRIADA',
    'company',
    companyId,
    `Empresa "${companyData.name}" criada com código de convite ${inviteCode}.`
  );

  return {
    ...companyData,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export async function requestCompanyAccess(params: {
  uid: string;
  displayName: string;
  email: string;
  inviteCode: string;
  department?: string;
}): Promise<{ companyId: string; companyName: string }> {
  const code = params.inviteCode.trim().toUpperCase();
  if (!code || code.length < 4) {
    throw new Error('Informe um código de convite válido.');
  }
  const inviteSnap = await getDoc(doc(db, 'inviteCodes', code));
  if (!inviteSnap.exists()) {
    throw new Error('Código de convite não encontrado. Verifique com o administrador da empresa.');
  }
  const { companyId, companyName } = inviteSnap.data() as { companyId: string; companyName: string };

  const memberRef = doc(db, 'companies', companyId, 'members', params.uid);
  const existingMember = await getDoc(memberRef);
  if (!existingMember.exists()) {
    try {
      await setDoc(memberRef, {
        uid: params.uid,
        companyId,
        displayName: params.displayName.slice(0, 120) || 'Usuário',
        email: params.email.slice(0, 180),
        role: 'nivel_6',
        accessLevel: 6,
        status: 'pending',
        jobTitle: (params.department || 'Solicitante').slice(0, 100),
        department: (params.department || 'Operação').slice(0, 80),
        allowedCategories: [],
        allowedScreens: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `companies/${companyId}/members/${params.uid}`);
    }
  }

  const dirRef = doc(db, 'userDirectory', params.uid);
  const dirSnap = await getDoc(dirRef);
  const existingIds =
    dirSnap.exists() && Array.isArray(dirSnap.data().companyIds) ? dirSnap.data().companyIds : [];
  const merged = Array.from(new Set([...existingIds, companyId])).slice(0, 10);
  try {
    await setDoc(dirRef, {
      uid: params.uid,
      displayName: params.displayName.slice(0, 120) || 'Usuário',
      email: params.email.slice(0, 180),
      activeCompanyId: companyId,
      companyIds: merged,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `userDirectory/${params.uid}`);
  }

  return { companyId, companyName };
}

export async function createStarterWarehouseMap(
  companyId: string,
  prefix = 'Corredor',
  floorId = 'terreo'
): Promise<void> {
  const starterElements: Omit<MapElement, 'updatedAt'>[] = [
    { id: makeSafeId('el'), companyId, floorId, type: 'entrance', label: 'Entrada Principal', code: 'ENT-01', x: 40, y: 310, width: 70, height: 100, color: '#22C55E' },
    { id: makeSafeId('el'), companyId, floorId, type: 'receiving', label: 'Recebimento', code: 'REC-01', x: 150, y: 50, width: 220, height: 110, color: '#3B82F6' },
    { id: makeSafeId('el'), companyId, floorId, type: 'shipping', label: 'Expedição', code: 'EXP-01', x: 150, y: 550, width: 220, height: 110, color: '#8B5CF6' },
    { id: makeSafeId('el'), companyId, floorId, type: 'wall', label: 'Muro Divisório', code: 'MUR-01', x: 410, y: 20, width: 18, height: 220, color: '#6B7280' },
    { id: makeSafeId('el'), companyId, floorId, type: 'aisle', label: `${prefix} A`, code: 'A', x: 450, y: 90, width: 120, height: 540, color: '#C9A45C', aisleName: 'A', shelvesCount: 4, positionsCount: 16 },
    { id: makeSafeId('el'), companyId, floorId, type: 'rack', label: 'Estante A1', code: 'A1', x: 462, y: 120, width: 96, height: 140, color: '#2C3340', aisleName: 'A', shelvesCount: 4, positionsCount: 8 },
    { id: makeSafeId('el'), companyId, floorId, type: 'rack', label: 'Estante A2', code: 'A2', x: 462, y: 290, width: 96, height: 140, color: '#2C3340', aisleName: 'A', shelvesCount: 4, positionsCount: 8 },
    { id: makeSafeId('el'), companyId, floorId, type: 'rack', label: 'Estante A3', code: 'A3', x: 462, y: 460, width: 96, height: 140, color: '#2C3340', aisleName: 'A', shelvesCount: 4, positionsCount: 8 },
    { id: makeSafeId('el'), companyId, floorId, type: 'aisle', label: `${prefix} B`, code: 'B', x: 700, y: 90, width: 120, height: 540, color: '#C9A45C', aisleName: 'B', shelvesCount: 4, positionsCount: 16 },
    { id: makeSafeId('el'), companyId, floorId, type: 'rack', label: 'Estante B1', code: 'B1', x: 712, y: 120, width: 96, height: 140, color: '#2C3340', aisleName: 'B', shelvesCount: 4, positionsCount: 8 },
    { id: makeSafeId('el'), companyId, floorId, type: 'rack', label: 'Estante B2', code: 'B2', x: 712, y: 290, width: 96, height: 140, color: '#2C3340', aisleName: 'B', shelvesCount: 4, positionsCount: 8 },
    { id: makeSafeId('el'), companyId, floorId, type: 'rack', label: 'Estante B3', code: 'B3', x: 712, y: 460, width: 96, height: 140, color: '#2C3340', aisleName: 'B', shelvesCount: 4, positionsCount: 8 },
    { id: makeSafeId('el'), companyId, floorId, type: 'storage', label: 'Área de Armazenagem Pesada', code: 'ARM-01', x: 920, y: 90, width: 210, height: 240, color: '#374151' },
    { id: makeSafeId('el'), companyId, floorId, type: 'obstacle', label: 'Coluna Estrutural', code: 'OBS-01', x: 920, y: 390, width: 90, height: 90, color: '#EF4444' },
  ];

  const batch = writeBatch(db);
  for (const el of starterElements) {
    batch.set(doc(db, 'companies', companyId, 'mapElements', el.id), {
      ...el,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `companies/${companyId}/mapElements`);
  }
}

export async function saveMapElement(
  companyId: string,
  el: Omit<MapElement, 'updatedAt'>
): Promise<void> {
  const path = `companies/${companyId}/mapElements/${el.id}`;
  try {
    await setDoc(doc(db, 'companies', companyId, 'mapElements', el.id), {
      id: el.id,
      companyId,
      type: el.type,
      label: el.label.trim().slice(0, 80),
      code: (el.code || '').trim().slice(0, 32),
      floorId: (el.floorId || 'terreo').trim().slice(0, 64),
      x: Number.isFinite(el.x) ? Math.max(0, Math.min(6000, Math.round(el.x))) : 0,
      y: Number.isFinite(el.y) ? Math.max(0, Math.min(4000, Math.round(el.y))) : 0,
      width: Number.isFinite(el.width) ? Math.max(8, Math.min(6000, Math.round(el.width))) : 80,
      height: Number.isFinite(el.height) ? Math.max(8, Math.min(4000, Math.round(el.height))) : 80,
      color: (el.color || '#6B7280').trim().slice(0, 24),
      aisleName: (el.aisleName || '').trim().slice(0, 48),
      shelvesCount: Number.isFinite(el.shelvesCount) ? Math.max(0, Math.min(200, Math.round(el.shelvesCount!))) : 0,
      positionsCount: Number.isFinite(el.positionsCount) ? Math.max(0, Math.min(2000, Math.round(el.positionsCount!))) : 0,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateMapElementFields(
  companyId: string,
  elementId: string,
  fields: Partial<Omit<MapElement, 'id' | 'companyId' | 'updatedAt'>>
): Promise<void> {
  const path = `companies/${companyId}/mapElements/${elementId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (fields.type !== undefined) payload.type = fields.type;
  if (fields.label !== undefined) {
    const cleanLabel = fields.label.trim().slice(0, 80);
    if (cleanLabel.length >= 1) payload.label = cleanLabel;
  }
  if (fields.code !== undefined) payload.code = fields.code.trim().slice(0, 32);
  if (fields.floorId !== undefined) payload.floorId = (fields.floorId || 'terreo').trim().slice(0, 64);
  if (fields.aisleName !== undefined) payload.aisleName = fields.aisleName.trim().slice(0, 48);
  if (fields.color !== undefined) {
    const cleanColor = fields.color.trim().slice(0, 24);
    if (cleanColor.length >= 4) payload.color = cleanColor;
  }
  if (fields.x !== undefined && Number.isFinite(fields.x)) {
    payload.x = Math.max(0, Math.min(6000, Math.round(fields.x)));
  }
  if (fields.y !== undefined && Number.isFinite(fields.y)) {
    payload.y = Math.max(0, Math.min(4000, Math.round(fields.y)));
  }
  if (fields.width !== undefined && Number.isFinite(fields.width)) {
    payload.width = Math.max(8, Math.min(6000, Math.round(fields.width)));
  }
  if (fields.height !== undefined && Number.isFinite(fields.height)) {
    payload.height = Math.max(8, Math.min(4000, Math.round(fields.height)));
  }
  if (fields.shelvesCount !== undefined && Number.isFinite(fields.shelvesCount)) {
    payload.shelvesCount = Math.max(0, Math.min(200, Math.round(fields.shelvesCount)));
  }
  if (fields.positionsCount !== undefined && Number.isFinite(fields.positionsCount)) {
    payload.positionsCount = Math.max(0, Math.min(2000, Math.round(fields.positionsCount)));
  }

  try {
    await updateDoc(doc(db, 'companies', companyId, 'mapElements', elementId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeMapElement(companyId: string, elementId: string): Promise<void> {
  const path = `companies/${companyId}/mapElements/${elementId}`;
  try {
    await deleteDoc(doc(db, 'companies', companyId, 'mapElements', elementId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createMaterialWithUniqueCode(params: {
  companyId: string;
  actorUid: string;
  actorName: string;
  name: string;
  code: string;
  description?: string;
  category: string;
  unit: string;
  allowDecimal: boolean;
  initialQuantity: number;
  minQuantity: number;
  aisle?: string;
  rack?: string;
  shelf?: string;
  position?: string;
  mapElementId?: string;
  responsibleName: string;
}): Promise<string> {
  const cleanName = params.name.trim();
  const cleanCode = params.code.trim();
  const cleanUnit = params.unit.trim();
  if (!cleanName) throw new Error('Nome do material é obrigatório.');
  if (!cleanCode) throw new Error('Código personalizado é obrigatório.');
  if (!cleanUnit) throw new Error('Unidade de medida é obrigatória.');
  const normCode = normalizeCode(cleanCode).slice(0, 48);
  if (!normCode) throw new Error('Código personalizado inválido. Use letras ou números.');
  if (!Number.isFinite(params.initialQuantity) || params.initialQuantity < 0) {
    throw new Error('A quantidade inicial não pode ser negativa.');
  }
  if (params.initialQuantity > MAX_STOCK_QUANTITY) {
    throw new Error(`A quantidade inicial excede o limite máximo permitido (${MAX_STOCK_QUANTITY.toLocaleString('pt-BR')}).`);
  }
  if (!Number.isFinite(params.minQuantity) || params.minQuantity < 0) {
    throw new Error('A quantidade mínima não pode ser negativa.');
  }
  if (params.minQuantity > MAX_STOCK_QUANTITY) {
    throw new Error(`A quantidade mínima excede o limite máximo permitido (${MAX_STOCK_QUANTITY.toLocaleString('pt-BR')}).`);
  }
  if (!params.allowDecimal && (!Number.isInteger(params.initialQuantity) || !Number.isInteger(params.minQuantity))) {
    throw new Error('Este material não aceita quantidades decimais. Informe números inteiros.');
  }

  const materialId = makeSafeId('mat');
  const codeRef = doc(db, 'companies', params.companyId, 'materialCodes', normCode);
  const matRef = doc(db, 'companies', params.companyId, 'materials', materialId);
  const qrCodeValue = `ALMOX:${params.companyId}:${materialId}`;
  let failingPath = `companies/${params.companyId}/materials/${materialId}`;
  let failingOp: OperationType = OperationType.WRITE;

  try {
    await runTransaction(db, async (tx) => {
      failingPath = `companies/${params.companyId}/materialCodes/${normCode}`;
      failingOp = OperationType.GET;
      const codeSnap = await tx.get(codeRef);
      if (codeSnap.exists()) {
        throw new Error(`DUPLICATE_CODE:${cleanCode}`);
      }

      failingOp = OperationType.WRITE;
      tx.set(codeRef, {
        materialId,
        code: cleanCode.slice(0, 48),
        createdAt: serverTimestamp(),
      });

      failingPath = `companies/${params.companyId}/materials/${materialId}`;
      tx.set(matRef, {
        id: materialId,
        companyId: params.companyId,
        name: cleanName.slice(0, 140),
        code: cleanCode.slice(0, 48),
        normalizedCode: normCode,
        description: (params.description || '').trim().slice(0, 500),
        category: (params.category || 'Geral').trim().slice(0, 80),
        unit: cleanUnit.slice(0, 32),
        allowDecimal: params.allowDecimal,
        quantity: Number(params.initialQuantity),
        minQuantity: Number(params.minQuantity),
        aisle: (params.aisle || '').trim().slice(0, 48),
        rack: (params.rack || '').trim().slice(0, 48),
        shelf: (params.shelf || '').trim().slice(0, 48),
        position: (params.position || '').trim().slice(0, 48),
        mapElementId: (params.mapElementId || '').trim().slice(0, 128),
        qrCodeValue,
        responsibleName: (params.responsibleName.trim() || params.actorName.trim() || 'Responsável').slice(0, 120),
        createdByUid: params.actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (params.initialQuantity > 0) {
        const movId = makeSafeId('mov');
        failingPath = `companies/${params.companyId}/movements/${movId}`;
        const loc = formatLocation(params);
        tx.set(doc(db, 'companies', params.companyId, 'movements', movId), {
          id: movId,
          companyId: params.companyId,
          materialId,
          materialName: cleanName.slice(0, 140),
          materialCode: cleanCode.slice(0, 48),
          unit: cleanUnit.slice(0, 32),
          type: 'entrada',
          quantity: Number(params.initialQuantity),
          previousBalance: 0,
          newBalance: Number(params.initialQuantity),
          reason: 'Recebimento',
          responsibleName: (params.actorName.trim() || 'Responsável').slice(0, 120),
          responsibleUid: params.actorUid,
          previousLocation: '',
          newLocation: loc.slice(0, 160),
          notes: 'Saldo inicial no cadastro do material',
          createdAt: serverTimestamp(),
        });
      }

      const crit = computeCriticality(params.initialQuantity, params.minQuantity);
      if (crit) {
        failingPath = `companies/${params.companyId}/alerts/${materialId}`;
        tx.set(doc(db, 'companies', params.companyId, 'alerts', materialId), {
          id: materialId,
          companyId: params.companyId,
          materialId,
          materialName: cleanName.slice(0, 140),
          materialCode: cleanCode.slice(0, 48),
          unit: cleanUnit.slice(0, 32),
          currentQuantity: Number(params.initialQuantity),
          minQuantity: Number(params.minQuantity),
          location: formatLocation(params).slice(0, 160),
          criticality: crit,
          acknowledged: false,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('DUPLICATE_CODE:')) {
      throw new Error(`Já existe um material cadastrado com o código "${cleanCode}".`);
    }
    handleFirestoreError(err, failingOp, failingPath);
  }

  await recordAuditLog(
    params.companyId,
    params.actorUid,
    params.actorName,
    'MATERIAL_CADASTRADO',
    'material',
    materialId,
    `Material ${params.code} - ${params.name} cadastrado com ${params.initialQuantity} ${params.unit}.`
  );

  return materialId;
}

export async function updateMaterialRecord(params: {
  companyId: string;
  actorUid: string;
  actorName: string;
  material: Material;
  updates: {
    name: string;
    code: string;
    description?: string;
    category: string;
    unit: string;
    allowDecimal: boolean;
    minQuantity: number;
    aisle?: string;
    rack?: string;
    shelf?: string;
    position?: string;
    mapElementId?: string;
    responsibleName: string;
  };
}): Promise<void> {
  const cleanCode = params.updates.code.trim();
  const cleanName = params.updates.name.trim();
  const cleanUnit = params.updates.unit.trim();
  if (!cleanName) throw new Error('Nome do material é obrigatório.');
  if (!cleanCode) throw new Error('Código personalizado é obrigatório.');
  if (!cleanUnit) throw new Error('Unidade de medida é obrigatória.');
  if (!Number.isFinite(params.updates.minQuantity) || params.updates.minQuantity < 0) {
    throw new Error('A quantidade mínima não pode ser negativa.');
  }
  if (params.updates.minQuantity > MAX_STOCK_QUANTITY) {
    throw new Error(`A quantidade mínima excede o limite máximo permitido (${MAX_STOCK_QUANTITY.toLocaleString('pt-BR')}).`);
  }
  if (!params.updates.allowDecimal && !Number.isInteger(params.updates.minQuantity)) {
    throw new Error('Este material não aceita quantidades decimais. Informe um número inteiro para a quantidade mínima.');
  }

  const newNorm = normalizeCode(cleanCode).slice(0, 48);
  if (!newNorm) throw new Error('Código personalizado inválido. Use letras ou números.');
  const matRef = doc(db, 'companies', params.companyId, 'materials', params.material.id);

  try {
    await runTransaction(db, async (tx) => {
      const matSnap = await tx.get(matRef);
      if (!matSnap.exists()) {
        throw new Error('MATERIAL_NOT_FOUND');
      }
      const current = matSnap.data() as Material;
      const oldNorm = (current.normalizedCode || normalizeCode(current.code || '')).slice(0, 48);

      if (newNorm !== oldNorm) {
        const newCodeRef = doc(db, 'companies', params.companyId, 'materialCodes', newNorm);
        const snap = await tx.get(newCodeRef);
        if (snap.exists() && snap.data().materialId !== params.material.id) {
          throw new Error(`DUPLICATE_CODE:${cleanCode}`);
        }
        tx.set(newCodeRef, {
          materialId: params.material.id,
          code: cleanCode.slice(0, 48),
          createdAt: serverTimestamp(),
        });
        if (oldNorm) {
          tx.delete(doc(db, 'companies', params.companyId, 'materialCodes', oldNorm));
        }
      }

      const freshQty = Number(current.quantity);
      const safeResponsible =
        (params.updates.responsibleName.trim() || current.responsibleName || params.actorName.trim() || 'Responsável').slice(0, 120);

      tx.update(matRef, {
        name: cleanName.slice(0, 140),
        code: cleanCode.slice(0, 48),
        normalizedCode: newNorm,
        description: (params.updates.description || '').trim().slice(0, 500),
        category: (params.updates.category || 'Geral').trim().slice(0, 80),
        unit: cleanUnit.slice(0, 32),
        allowDecimal: params.updates.allowDecimal,
        minQuantity: Number(params.updates.minQuantity),
        aisle: (params.updates.aisle || '').trim().slice(0, 48),
        rack: (params.updates.rack || '').trim().slice(0, 48),
        shelf: (params.updates.shelf || '').trim().slice(0, 48),
        position: (params.updates.position || '').trim().slice(0, 48),
        mapElementId: (params.updates.mapElementId || '').trim().slice(0, 128),
        responsibleName: safeResponsible,
        updatedAt: serverTimestamp(),
      });

      const crit = computeCriticality(freshQty, params.updates.minQuantity);
      const alertRef = doc(db, 'companies', params.companyId, 'alerts', params.material.id);
      if (crit) {
        tx.set(alertRef, {
          id: params.material.id,
          companyId: params.companyId,
          materialId: params.material.id,
          materialName: cleanName.slice(0, 140),
          materialCode: cleanCode.slice(0, 48),
          unit: cleanUnit.slice(0, 32),
          currentQuantity: freshQty,
          minQuantity: Number(params.updates.minQuantity),
          location: formatLocation(params.updates).slice(0, 160),
          criticality: crit,
          acknowledged: false,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.delete(alertRef);
      }
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('DUPLICATE_CODE:')) {
      throw new Error(`Já existe outro material com o código "${cleanCode}".`);
    }
    if (err instanceof Error && err.message === 'MATERIAL_NOT_FOUND') {
      throw new Error('Material não encontrado no cadastro.');
    }
    handleFirestoreError(err, OperationType.UPDATE, `companies/${params.companyId}/materials/${params.material.id}`);
  }

  await recordAuditLog(
    params.companyId,
    params.actorUid,
    params.actorName,
    'MATERIAL_ATUALIZADO',
    'material',
    params.material.id,
    `Material ${params.updates.code} - ${params.updates.name} atualizado.`
  );
}

export async function assignMaterialToMapElement(params: {
  companyId: string;
  actorUid: string;
  actorName: string;
  material: Material;
  element: MapElement;
}): Promise<void> {
  const prevLoc = formatLocation(params.material);
  const newAisle = params.element.aisleName || params.element.code || params.element.label;
  const newRack = params.element.type === 'rack' || params.element.type === 'shelf' ? params.element.code || params.element.label : params.material.rack || '';
  const newLoc = formatLocation({
    aisle: newAisle,
    rack: newRack,
    shelf: params.material.shelf,
    position: params.material.position,
  });

  const movId = makeSafeId('mov');
  const matRef = doc(db, 'companies', params.companyId, 'materials', params.material.id);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(matRef);
      if (!snap.exists()) throw new Error('Material não encontrado.');
      const current = snap.data() as Material;

      tx.update(matRef, {
        aisle: newAisle.slice(0, 48),
        rack: newRack.slice(0, 48),
        mapElementId: params.element.id,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'companies', params.companyId, 'movements', movId), {
        id: movId,
        companyId: params.companyId,
        materialId: params.material.id,
        materialName: current.name,
        materialCode: current.code,
        unit: current.unit,
        type: 'transferencia',
        quantity: 0,
        previousBalance: current.quantity,
        newBalance: current.quantity,
        reason: 'Transferência',
        responsibleName: params.actorName.slice(0, 120),
        responsibleUid: params.actorUid,
        previousLocation: prevLoc.slice(0, 160),
        newLocation: newLoc.slice(0, 160),
        notes: `Material movido no mapa para ${params.element.label}`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `companies/${params.companyId}/materials/${params.material.id}`);
  }

  await recordAuditLog(
    params.companyId,
    params.actorUid,
    params.actorName,
    'MATERIAL_MOVIDO_MAPA',
    'material',
    params.material.id,
    `Material ${params.material.code} - ${params.material.name} movido no mapa de "${prevLoc}" para "${params.element.label}" (${newLoc}).`
  );
}

export async function executeStockMovement(params: {
  companyId: string;
  actorUid: string;
  actorName: string;
  materialId: string;
  type: MovementType;
  quantity: number;
  reason: string;
  responsibleName: string;
  newLocation?: { aisle?: string; rack?: string; shelf?: string; position?: string; mapElementId?: string };
  requisitionId?: string;
  requisitionNumber?: string;
  notes?: string;
}): Promise<{ movementId: string; previousBalance: number; newBalance: number }> {
  if (params.type !== 'transferencia') {
    if (!Number.isFinite(params.quantity) || params.quantity <= 0) {
      throw new Error('Informe uma quantidade maior que zero.');
    }
    if (params.quantity > MAX_STOCK_QUANTITY) {
      throw new Error(`A quantidade excede o limite máximo permitido (${MAX_STOCK_QUANTITY.toLocaleString('pt-BR')}).`);
    }
  }

  const matRef = doc(db, 'companies', params.companyId, 'materials', params.materialId);
  const movId = makeSafeId('mov');
  const movRef = doc(db, 'companies', params.companyId, 'movements', movId);

  let previousBalance = 0;
  let newBalance = 0;
  let materialName = '';
  let materialCode = '';
  let materialUnit = '';

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(matRef);
      if (!snap.exists()) throw new Error('MATERIAL_NOT_FOUND');
      const mat = snap.data() as Material;

      let reqRef = null;
      if (params.requisitionId) {
        reqRef = doc(db, 'companies', params.companyId, 'requisitions', params.requisitionId);
        const reqSnap = await tx.get(reqRef);
        if (!reqSnap.exists()) throw new Error('REQ_NOT_FOUND');
        const currentStatus = String(reqSnap.data().status || '');
        if (currentStatus === 'Atendida' || currentStatus === 'Recusada' || currentStatus === 'Cancelada') {
          throw new Error(`REQ_ALREADY_FINALIZED:${currentStatus}`);
        }
      }

      if (params.type !== 'transferencia' && !mat.allowDecimal && !Number.isInteger(params.quantity)) {
        throw new Error(`DECIMAL_NOT_ALLOWED:${mat.name}:${mat.unit}`);
      }

      previousBalance = Number(mat.quantity);
      materialName = mat.name;
      materialCode = mat.code;
      materialUnit = mat.unit;

      if (params.type === 'entrada') {
        newBalance = Number((previousBalance + params.quantity).toFixed(4));
      } else if (params.type === 'saida') {
        if (params.quantity > previousBalance) {
          throw new Error(`INSUFFICIENT_STOCK:${previousBalance}:${mat.unit}`);
        }
        newBalance = Number((previousBalance - params.quantity).toFixed(4));
      } else if (params.type === 'ajuste') {
        newBalance = Number(params.quantity.toFixed(4));
      } else {
        newBalance = previousBalance;
      }

      if (newBalance < 0) {
        throw new Error(`INSUFFICIENT_STOCK:${previousBalance}:${mat.unit}`);
      }
      if (newBalance > MAX_STOCK_QUANTITY) {
        throw new Error('BALANCE_EXCEEDS_MAX');
      }

      const prevLoc = formatLocation(mat);
      const nextAisle = params.newLocation?.aisle ?? mat.aisle ?? '';
      const nextRack = params.newLocation?.rack ?? mat.rack ?? '';
      const nextShelf = params.newLocation?.shelf ?? mat.shelf ?? '';
      const nextPos = params.newLocation?.position ?? mat.position ?? '';
      const nextMapId = params.newLocation?.mapElementId ?? mat.mapElementId ?? '';
      const nextLoc = formatLocation({ aisle: nextAisle, rack: nextRack, shelf: nextShelf, position: nextPos });

      if (params.type === 'transferencia' && params.newLocation) {
        tx.update(matRef, {
          aisle: nextAisle.slice(0, 48),
          rack: nextRack.slice(0, 48),
          shelf: nextShelf.slice(0, 48),
          position: nextPos.slice(0, 48),
          mapElementId: nextMapId.slice(0, 128),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(matRef, {
          quantity: newBalance,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(movRef, {
        id: movId,
        companyId: params.companyId,
        materialId: params.materialId,
        materialName: mat.name,
        materialCode: mat.code,
        unit: mat.unit,
        type: params.type,
        quantity: params.type === 'transferencia' ? 0 : Number(params.quantity),
        previousBalance,
        newBalance,
        reason: params.reason.slice(0, 80),
        responsibleName: params.responsibleName.slice(0, 120),
        responsibleUid: params.actorUid,
        previousLocation: prevLoc.slice(0, 160),
        newLocation: nextLoc.slice(0, 160),
        requisitionId: (params.requisitionId || '').slice(0, 128),
        requisitionNumber: (params.requisitionNumber || '').slice(0, 48),
        notes: (params.notes || '').trim().slice(0, 400),
        createdAt: serverTimestamp(),
      });

      if (params.requisitionId) {
        const reqRef = doc(db, 'companies', params.companyId, 'requisitions', params.requisitionId);
        tx.update(reqRef, {
          status: 'Atendida',
          linkedMovementId: movId,
          handledByUid: params.actorUid,
          handledByName: params.actorName.slice(0, 120),
          statusNote: `Baixa realizada em estoque (${params.quantity} ${mat.unit}).`,
          updatedAt: serverTimestamp(),
        });
      }

      const alertRef = doc(db, 'companies', params.companyId, 'alerts', params.materialId);
      const crit = computeCriticality(newBalance, mat.minQuantity);
      if (crit) {
        tx.set(alertRef, {
          id: params.materialId,
          companyId: params.companyId,
          materialId: params.materialId,
          materialName: mat.name,
          materialCode: mat.code,
          unit: mat.unit,
          currentQuantity: newBalance,
          minQuantity: mat.minQuantity,
          location: nextLoc.slice(0, 160),
          criticality: crit,
          acknowledged: false,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.delete(alertRef);
      }
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('INSUFFICIENT_STOCK:')) {
      const [, avail, unit] = err.message.split(':');
      throw new Error(`Estoque insuficiente. Saldo disponível: ${avail} ${unit}. Não é permitido estoque negativo.`);
    }
    if (err instanceof Error && err.message.startsWith('REQ_ALREADY_FINALIZED:')) {
      const [, st] = err.message.split(':');
      throw new Error(`Esta requisição já foi finalizada (${st}) por outro usuário e não pode receber nova baixa.`);
    }
    if (err instanceof Error && err.message === 'REQ_NOT_FOUND') {
      throw new Error('Requisição não encontrada.');
    }
    if (err instanceof Error && err.message.startsWith('DECIMAL_NOT_ALLOWED:')) {
      const [, mName, mUnit] = err.message.split(':');
      throw new Error(`O material "${mName}" (${mUnit}) aceita apenas quantidades inteiras.`);
    }
    if (err instanceof Error && err.message === 'BALANCE_EXCEEDS_MAX') {
      throw new Error(`O saldo resultante excede o limite máximo permitido (${MAX_STOCK_QUANTITY.toLocaleString('pt-BR')}).`);
    }
    if (err instanceof Error && err.message === 'MATERIAL_NOT_FOUND') {
      throw new Error('Material não encontrado no cadastro.');
    }
    handleFirestoreError(err, OperationType.WRITE, `companies/${params.companyId}/movements/${movId}`);
  }

  await recordAuditLog(
    params.companyId,
    params.actorUid,
    params.actorName,
    `MOV_${params.type.toUpperCase()}`,
    'movement',
    movId,
    `${params.type} de ${params.quantity} ${materialUnit} em ${materialCode} (${materialName}). Saldo: ${previousBalance} -> ${newBalance}.`
  );

  return { movementId: movId, previousBalance, newBalance };
}

export async function createMaterialRequisition(params: {
  companyId: string;
  requesterUid: string;
  requesterName: string;
  material?: Material;
  newMaterial?: { name: string; unit: string };
  quantity: number;
  usageLocation: string;
  notes?: string;
}): Promise<{ id: string; number: string }> {
  if (!Number.isFinite(params.quantity) || params.quantity <= 0) {
    throw new Error('Informe uma quantidade solicitada maior que zero.');
  }
  if (params.quantity > MAX_STOCK_QUANTITY) {
    throw new Error(`A quantidade solicitada excede o limite máximo permitido (${MAX_STOCK_QUANTITY.toLocaleString('pt-BR')}).`);
  }
  if (params.material && !params.material.allowDecimal && !Number.isInteger(params.quantity)) {
    throw new Error(`O material "${params.material.name}" (${params.material.unit}) aceita apenas quantidades inteiras.`);
  }
  if (!params.usageLocation.trim() || params.usageLocation.trim().length < 2) {
    throw new Error('Informe onde o material será utilizado.');
  }
  if (!params.material && (!params.newMaterial || !params.newMaterial.name.trim())) {
    throw new Error('Selecione um material cadastrado ou informe o nome do novo material.');
  }

  const isNew = !params.material;
  const matId = params.material ? params.material.id : '';
  const matName = (params.material ? params.material.name : params.newMaterial!.name).trim().slice(0, 140);
  const matCode = params.material ? params.material.code.slice(0, 48) : '';
  const matUnit = (params.material ? params.material.unit : params.newMaterial!.unit || 'un').trim().slice(0, 32) || 'un';

  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  const number = `REQ-${ymd}-${rand}`;
  const reqId = makeSafeId('req');

  try {
    await setDoc(doc(db, 'companies', params.companyId, 'requisitions', reqId), {
      id: reqId,
      companyId: params.companyId,
      number,
      materialId: matId,
      materialName: matName,
      materialCode: matCode,
      isNewMaterial: isNew,
      unit: matUnit,
      quantity: Number(params.quantity),
      usageLocation: params.usageLocation.trim().slice(0, 240),
      notes: (params.notes || '').trim().slice(0, 500),
      requesterUid: params.requesterUid,
      requesterName: params.requesterName.slice(0, 120),
      status: 'Pendente' as RequisitionStatus,
      statusNote: '',
      linkedMovementId: '',
      handledByUid: '',
      handledByName: '',
      writeOffStatus: 'pendente',
      writeOffNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `companies/${params.companyId}/requisitions/${reqId}`);
  }

  await recordAuditLog(
    params.companyId,
    params.requesterUid,
    params.requesterName,
    'REQUISICAO_CRIADA',
    'requisition',
    reqId,
    isNew
      ? `Requisição ${number} (novo material sem código): ${params.quantity} ${matUnit} de "${matName}" para "${params.usageLocation}".`
      : `Requisição ${number}: ${params.quantity} ${matUnit} de ${matCode} (${matName}) para "${params.usageLocation}".`
  );

  return { id: reqId, number };
}

export async function updateRequisitionDetails(params: {
  companyId: string;
  requisitionId: string;
  requisitionNumber: string;
  actorUid: string;
  actorName: string;
  materialId: string;
  materialName: string;
  materialCode: string;
  isNewMaterial: boolean;
  unit: string;
  quantity: number;
  usageLocation: string;
  notes?: string;
  status: RequisitionStatus;
  statusNote?: string;
}): Promise<void> {
  if (!Number.isFinite(params.quantity) || params.quantity <= 0) {
    throw new Error('Informe uma quantidade maior que zero.');
  }
  if (!params.materialName.trim()) {
    throw new Error('Informe o nome do material.');
  }
  if (!params.usageLocation.trim() || params.usageLocation.trim().length < 2) {
    throw new Error('Informe o local de uso.');
  }
  const cleanCode = params.materialCode.trim().slice(0, 48);
  const cleanMatId = params.materialId.trim().slice(0, 128);
  const isNew = params.isNewMaterial || !cleanMatId || !cleanCode;

  const path = `companies/${params.companyId}/requisitions/${params.requisitionId}`;
  try {
    await updateDoc(doc(db, 'companies', params.companyId, 'requisitions', params.requisitionId), {
      materialId: cleanMatId,
      materialName: params.materialName.trim().slice(0, 140),
      materialCode: cleanCode,
      isNewMaterial: isNew,
      unit: (params.unit.trim() || 'un').slice(0, 32),
      quantity: Number(params.quantity),
      usageLocation: params.usageLocation.trim().slice(0, 240),
      notes: (params.notes || '').trim().slice(0, 500),
      status: params.status,
      statusNote: (params.statusNote || '').trim().slice(0, 300),
      handledByUid: params.actorUid,
      handledByName: params.actorName.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  await recordAuditLog(
    params.companyId,
    params.actorUid,
    params.actorName,
    'REQUISICAO_EDITADA',
    'requisition',
    params.requisitionId,
    `Requisição ${params.requisitionNumber} editada: "${params.materialName.trim()}" (${cleanCode || 'sem código'}), ${params.quantity} ${params.unit}, status="${params.status}".`
  );
}

export async function updateRequisitionStatus(params: {
  companyId: string;
  requisitionId: string;
  requisitionNumber: string;
  actorUid: string;
  actorName: string;
  status: RequisitionStatus;
  statusNote?: string;
}): Promise<void> {
  const path = `companies/${params.companyId}/requisitions/${params.requisitionId}`;
  try {
    await updateDoc(doc(db, 'companies', params.companyId, 'requisitions', params.requisitionId), {
      status: params.status,
      statusNote: (params.statusNote || '').trim().slice(0, 300),
      handledByUid: params.actorUid,
      handledByName: params.actorName.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  await recordAuditLog(
    params.companyId,
    params.actorUid,
    params.actorName,
    'REQUISICAO_STATUS',
    'requisition',
    params.requisitionId,
    `Requisição ${params.requisitionNumber} atualizada para "${params.status}".`
  );
}

export async function cancelOwnRequisition(params: {
  companyId: string;
  requisitionId: string;
  requisitionNumber?: string;
  actorUid?: string;
  actorName?: string;
  reason?: string;
}): Promise<void> {
  const path = `companies/${params.companyId}/requisitions/${params.requisitionId}`;
  try {
    await updateDoc(doc(db, 'companies', params.companyId, 'requisitions', params.requisitionId), {
      status: 'Cancelada',
      statusNote: (params.reason || 'Cancelada pelo solicitante.').trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  if (params.actorUid && params.actorName) {
    await recordAuditLog(
      params.companyId,
      params.actorUid,
      params.actorName,
      'REQUISICAO_CANCELADA',
      'requisition',
      params.requisitionId,
      `Requisição ${params.requisitionNumber || params.requisitionId} cancelada pelo solicitante.`
    );
  }
}

export async function updateRequisitionWriteOffStatus(params: {
  companyId: string;
  requisitionId: string;
  requisitionNumber: string;
  actorUid: string;
  actorName: string;
  writeOffStatus: 'pendente' | 'realizada';
  writeOffNote?: string;
}): Promise<void> {
  const path = `companies/${params.companyId}/requisitions/${params.requisitionId}`;
  const payload: Record<string, unknown> = {
    writeOffStatus: params.writeOffStatus,
    writeOffByUid: params.actorUid,
    writeOffByName: params.actorName.slice(0, 120),
    writeOffNote: (params.writeOffNote || '').trim().slice(0, 300),
    updatedAt: serverTimestamp(),
  };
  if (params.writeOffStatus === 'realizada') {
    payload.writeOffAt = serverTimestamp();
  }
  try {
    await updateDoc(doc(db, 'companies', params.companyId, 'requisitions', params.requisitionId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  await recordAuditLog(
    params.companyId,
    params.actorUid,
    params.actorName,
    params.writeOffStatus === 'realizada' ? 'BAIXA_REALIZADA' : 'BAIXA_REABERTA',
    'requisition',
    params.requisitionId,
    params.writeOffStatus === 'realizada'
      ? `Requisição ${params.requisitionNumber} marcada como "Baixa realizada"${params.writeOffNote ? ` (${params.writeOffNote.trim()})` : ''}.`
      : `Requisição ${params.requisitionNumber} reaberta para pendência de baixa.`
  );
}

export async function createOnboxRequest(params: {
  companyId: string;
  requesterUid: string;
  requesterName: string;
  material?: Material;
  newMaterial?: { name: string; unit: string };
  quantity: number;
  usageLocation: string;
  notes?: string;
}): Promise<{ id: string; number: string; periodLabel: string; periodShortLabel: string; deferredAfterCutoff: boolean }> {
  if (!Number.isFinite(params.quantity) || params.quantity <= 0) {
    throw new Error('Informe uma quantidade solicitada maior que zero.');
  }
  if (params.quantity > MAX_STOCK_QUANTITY) {
    throw new Error(`A quantidade solicitada excede o limite máximo permitido (${MAX_STOCK_QUANTITY.toLocaleString('pt-BR')}).`);
  }
  if (params.material && !params.material.allowDecimal && !Number.isInteger(params.quantity)) {
    throw new Error(`O material "${params.material.name}" (${params.material.unit}) aceita apenas quantidades inteiras.`);
  }
  if (!params.usageLocation.trim() || params.usageLocation.trim().length < 2) {
    throw new Error('Informe onde o material será utilizado / justificativa de compra.');
  }
  if (!params.material && (!params.newMaterial || !params.newMaterial.name.trim())) {
    throw new Error('Selecione um material cadastrado ou informe o nome do novo item.');
  }

  const isNew = !params.material;
  const matId = params.material ? params.material.id : '';
  const matName = (params.material ? params.material.name : params.newMaterial!.name).trim().slice(0, 140);
  const matCode = params.material ? params.material.code.slice(0, 48) : '';
  const matUnit = (params.material ? params.material.unit : params.newMaterial!.unit || 'un').trim().slice(0, 32) || 'un';

  const now = new Date();
  const period = computeOnboxPeriod(now);
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  const number = `ONB-${ymd}-${rand}`;
  const requestId = makeSafeId('onb');

  try {
    await setDoc(doc(db, 'companies', params.companyId, 'onboxRequests', requestId), {
      id: requestId,
      companyId: params.companyId,
      number,
      materialId: matId,
      materialName: matName,
      materialCode: matCode,
      isNewMaterial: isNew,
      unit: matUnit,
      quantity: Number(params.quantity),
      usageLocation: params.usageLocation.trim().slice(0, 240),
      notes: (params.notes || '').trim().slice(0, 500),
      requesterUid: params.requesterUid,
      requesterName: params.requesterName.slice(0, 120),
      status: 'Pendente' as RequisitionStatus,
      statusNote: '',
      handledByUid: '',
      handledByName: '',
      periodKey: period.periodKey,
      periodStart: period.periodStart,
      periodEnd: period.periodEnd,
      periodLabel: period.periodLabel,
      periodShortLabel: period.periodShortLabel,
      deferredAfterCutoff: period.deferredAfterCutoff,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `companies/${params.companyId}/onboxRequests/${requestId}`);
  }

  await recordAuditLog(
    params.companyId,
    params.requesterUid,
    params.requesterName,
    'ONBOX_CRIADO',
    'onbox',
    requestId,
    `Solicitação ONBOX ${number} (${period.periodShortLabel}): ${params.quantity} ${matUnit} de "${matName}".`
  );

  return {
    id: requestId,
    number,
    periodLabel: period.periodLabel,
    periodShortLabel: period.periodShortLabel,
    deferredAfterCutoff: period.deferredAfterCutoff,
  };
}

export async function updateOnboxRequestDetails(params: {
  companyId: string;
  requestId: string;
  requestNumber: string;
  actorUid: string;
  actorName: string;
  materialId: string;
  materialName: string;
  materialCode: string;
  isNewMaterial: boolean;
  unit: string;
  quantity: number;
  usageLocation: string;
  notes?: string;
  status: RequisitionStatus;
  statusNote?: string;
}): Promise<void> {
  if (!Number.isFinite(params.quantity) || params.quantity <= 0) {
    throw new Error('Informe uma quantidade maior que zero.');
  }
  if (!params.materialName.trim()) {
    throw new Error('Informe o nome do material.');
  }
  if (!params.usageLocation.trim() || params.usageLocation.trim().length < 2) {
    throw new Error('Informe o local de uso / justificativa.');
  }
  const cleanCode = params.materialCode.trim().slice(0, 48);
  const cleanMatId = params.materialId.trim().slice(0, 128);
  const isNew = params.isNewMaterial || !cleanMatId || !cleanCode;

  const path = `companies/${params.companyId}/onboxRequests/${params.requestId}`;
  try {
    await updateDoc(doc(db, 'companies', params.companyId, 'onboxRequests', params.requestId), {
      materialId: cleanMatId,
      materialName: params.materialName.trim().slice(0, 140),
      materialCode: cleanCode,
      isNewMaterial: isNew,
      unit: (params.unit.trim() || 'un').slice(0, 32),
      quantity: Number(params.quantity),
      usageLocation: params.usageLocation.trim().slice(0, 240),
      notes: (params.notes || '').trim().slice(0, 500),
      status: params.status,
      statusNote: (params.statusNote || '').trim().slice(0, 300),
      handledByUid: params.actorUid,
      handledByName: params.actorName.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  await recordAuditLog(
    params.companyId,
    params.actorUid,
    params.actorName,
    'ONBOX_EDITADO',
    'onbox',
    params.requestId,
    `Solicitação ONBOX ${params.requestNumber} editada: "${params.materialName.trim()}" (${cleanCode || 'sem código'}), ${params.quantity} ${params.unit}, status="${params.status}".`
  );
}

export async function updateOnboxRequestStatus(params: {
  companyId: string;
  requestId: string;
  requestNumber: string;
  actorUid: string;
  actorName: string;
  status: RequisitionStatus;
  statusNote?: string;
}): Promise<void> {
  const path = `companies/${params.companyId}/onboxRequests/${params.requestId}`;
  try {
    await updateDoc(doc(db, 'companies', params.companyId, 'onboxRequests', params.requestId), {
      status: params.status,
      statusNote: (params.statusNote || '').trim().slice(0, 300),
      handledByUid: params.actorUid,
      handledByName: params.actorName.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  await recordAuditLog(
    params.companyId,
    params.actorUid,
    params.actorName,
    'ONBOX_STATUS',
    'onbox',
    params.requestId,
    `Solicitação ONBOX ${params.requestNumber} atualizada para "${params.status}".`
  );
}

export async function cancelOwnOnboxRequest(params: {
  companyId: string;
  requestId: string;
  requestNumber?: string;
  actorUid?: string;
  actorName?: string;
  reason?: string;
}): Promise<void> {
  const path = `companies/${params.companyId}/onboxRequests/${params.requestId}`;
  try {
    await updateDoc(doc(db, 'companies', params.companyId, 'onboxRequests', params.requestId), {
      status: 'Cancelada',
      statusNote: (params.reason || 'Cancelada pelo solicitante.').trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  if (params.actorUid && params.actorName) {
    await recordAuditLog(
      params.companyId,
      params.actorUid,
      params.actorName,
      'ONBOX_CANCELADA',
      'onbox',
      params.requestId,
      `Solicitação ONBOX ${params.requestNumber || params.requestId} cancelada pelo solicitante.`
    );
  }
}

export function isLevel1PermissionError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err || '');
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
  return code === 'permission-denied' || /Missing or insufficient permissions/i.test(raw);
}

export async function updateOwnProfile(params: {
  companyId: string;
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  jobTitle?: string;
  department?: string;
  photoUrl?: string;
}): Promise<void> {
  const path = `companies/${params.companyId}/members/${params.uid}`;
  const cleanName = params.displayName.trim().slice(0, 120);
  const cleanEmail = params.email.trim().toLowerCase().slice(0, 180);
  if (!cleanName) {
    throw new Error('Informe seu nome para atualizar o perfil.');
  }
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Informe um e-mail válido.');
  }
  const cleanJobTitle = (params.jobTitle ?? '').trim().slice(0, 100);
  const cleanDept = (params.department ?? cleanJobTitle).trim().slice(0, 80);
  const cleanPhone = (params.phone ?? '').trim().slice(0, 40);
  const cleanPhoto = (params.photoUrl ?? '').trim().slice(0, 200000);

  const payload: Record<string, unknown> = {
    displayName: cleanName,
    email: cleanEmail,
    jobTitle: cleanJobTitle,
    department: cleanDept,
    phone: cleanPhone,
    photoUrl: cleanPhoto,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'companies', params.companyId, 'members', params.uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateMemberRecord(params: {
  companyId: string;
  member: CompanyMember;
  status: CompanyMember['status'];
  role: string;
  jobTitle?: string;
  department?: string;
  allowedCategories?: string[];
  allowedScreens?: string[];
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const path = `companies/${params.companyId}/members/${params.member.uid}`;
  const prevLevel = getAccessLevelFromRole(params.member.role, { accessLevel: params.member.accessLevel });
  const nextLevel = getAccessLevelFromRole(params.role);
  const canonicalRole = roleIdForLevel(nextLevel);
  const nextJobTitle = (params.jobTitle ?? params.member.jobTitle ?? params.member.department ?? '').trim().slice(0, 100);
  const nextDepartment = (params.department ?? params.member.department ?? nextJobTitle).trim().slice(0, 80);

  const isPromotingToLevel1 = prevLevel !== 1 && nextLevel === 1;
  const isDemotingFromLevel1 = prevLevel === 1 && nextLevel !== 1;
  const crossesLevel1Boundary = isPromotingToLevel1 || isDemotingFromLevel1;
  const levelChanged = prevLevel !== nextLevel;

  if (params.member.uid === params.actorUid) {
    if (prevLevel !== 1) {
      throw new Error('Apenas usuários Nível 1 podem alterar o próprio nível.');
    }
    if (params.status !== params.member.status) {
      throw new Error('Você não pode alterar o próprio status de aprovação.');
    }
  }

  if (isPromotingToLevel1 && params.status !== 'approved') {
    throw new Error('Apenas usuários aprovados podem ser promovidos a Nível 1.');
  }

  const payload: Record<string, unknown> = {
    status: params.status,
    role: canonicalRole,
    accessLevel: nextLevel,
    jobTitle: nextJobTitle,
    department: nextDepartment,
    updatedAt: serverTimestamp(),
  };
  if (params.allowedCategories !== undefined) {
    payload.allowedCategories = sanitizeAllowedCategories(params.allowedCategories);
  }
  if (params.allowedScreens !== undefined) {
    payload.allowedScreens = sanitizeAllowedScreens(params.allowedScreens);
  }

  const batch = writeBatch(db);
  const memberRef = doc(db, 'companies', params.companyId, 'members', params.member.uid);
  batch.update(memberRef, payload);

  if (levelChanged) {
    const logId = makeSafeId('lvl');
    batch.set(doc(db, 'companies', params.companyId, 'levelChangeLogs', logId), {
      id: logId,
      companyId: params.companyId,
      changedByUid: params.actorUid,
      changedByName: params.actorName.trim().slice(0, 120) || 'Usuário',
      targetUid: params.member.uid,
      targetName: params.member.displayName.trim().slice(0, 120) || 'Usuário',
      previousLevel: prevLevel,
      newLevel: nextLevel,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    if (crossesLevel1Boundary && isLevel1PermissionError(err)) {
      throw new Error(
        'Apenas usuários Nível 1 podem promover alguém a Nível 1 ou rebaixar um usuário Nível 1.'
      );
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  const changes: string[] = [];
  if (prevLevel !== nextLevel || params.member.role !== canonicalRole) {
    changes.push(`nível: Nível ${prevLevel} → Nível ${nextLevel}`);
  }
  if (params.status !== params.member.status) {
    changes.push(`status: ${params.member.status} → ${params.status}`);
  }
  if (params.jobTitle !== undefined && nextJobTitle !== (params.member.jobTitle || '')) {
    changes.push(`cargo: "${nextJobTitle || '—'}"`);
  }
  if (params.allowedCategories !== undefined) {
    const cleanCats = sanitizeAllowedCategories(params.allowedCategories);
    changes.push(cleanCats.length > 0 ? `categorias: ${cleanCats.join(', ')}` : 'categorias: TODAS');
  }
  if (params.allowedScreens !== undefined) {
    const cleanScreens = sanitizeAllowedScreens(params.allowedScreens);
    changes.push(cleanScreens.length > 0 ? `telas: ${cleanScreens.join(', ')}` : 'telas: padrão do nível');
  }

  const action =
    prevLevel !== nextLevel ? 'USUARIO_NIVEL_ALTERADO' : 'USUARIO_ATUALIZADO';

  await recordAuditLog(
    params.companyId,
    params.actorUid,
    params.actorName,
    action,
    'member',
    params.member.uid,
    `${params.member.displayName}: ${changes.length > 0 ? changes.join(' · ') : `Nível ${nextLevel}`}.`
  );
}

export async function createCompanyMemberRecord(params: {
  companyId: string;
  uid?: string;
  displayName: string;
  email: string;
  role: string;
  status: CompanyMember['status'];
  jobTitle?: string;
  department?: string;
  allowedCategories?: string[];
  allowedScreens?: string[];
  actorUid: string;
  actorName: string;
}): Promise<string> {
  const memberUid = (params.uid || makeSafeId('usr')).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  const cleanName = params.displayName.trim().slice(0, 120);
  const cleanEmail = params.email.trim().toLowerCase().slice(0, 180);
  const level = getAccessLevelFromRole(params.role);
  if (level === 1) {
    throw new Error('Não é possível criar um usuário diretamente como Nível 1. Cadastre como Nível 2–6 e depois promova para Nível 1 na tabela de usuários.');
  }
  const canonicalRole = roleIdForLevel(level);
  const cleanJobTitle = (params.jobTitle || params.department || '').trim().slice(0, 100);
  const cleanDept = (params.department || cleanJobTitle).trim().slice(0, 80);
  const cleanCats = sanitizeAllowedCategories(params.allowedCategories);
  const cleanScreens = sanitizeAllowedScreens(params.allowedScreens);
  const path = `companies/${params.companyId}/members/${memberUid}`;

  try {
    await setDoc(doc(db, 'companies', params.companyId, 'members', memberUid), {
      uid: memberUid,
      companyId: params.companyId,
      displayName: cleanName || 'Usuário',
      email: cleanEmail,
      role: canonicalRole,
      accessLevel: level,
      status: params.status,
      jobTitle: cleanJobTitle,
      department: cleanDept,
      allowedCategories: cleanCats,
      allowedScreens: cleanScreens,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  await recordAuditLog(
    params.companyId,
    params.actorUid,
    params.actorName,
    'USUARIO_CRIADO',
    'member',
    memberUid,
    `Usuário "${cleanName}" (${cleanEmail}) criado · Cargo: "${cleanJobTitle || '—'}" · Nível ${level}${cleanCats.length > 0 ? ` · Categorias: ${cleanCats.join(', ')}` : ''}.`
  );

  return memberUid;
}

export async function deleteCompanyMemberRecord(params: {
  companyId: string;
  member: CompanyMember;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const path = `companies/${params.companyId}/members/${params.member.uid}`;
  const prevLevel = getAccessLevelFromRole(params.member.role, { accessLevel: params.member.accessLevel });
  try {
    await deleteDoc(doc(db, 'companies', params.companyId, 'members', params.member.uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }

  await recordAuditLog(
    params.companyId,
    params.actorUid,
    params.actorName,
    'USUARIO_REMOVIDO',
    'member',
    params.member.uid,
    `Usuário "${params.member.displayName}" (${params.member.email}, Nível ${prevLevel}) removido da empresa.`
  );
}

export async function saveCustomRole(
  companyId: string,
  role: CustomRole,
  audit?: { actorUid: string; actorName: string; summary?: string; action?: string }
): Promise<void> {
  const path = `companies/${companyId}/roles/${role.id}`;
  try {
    await setDoc(doc(db, 'companies', companyId, 'roles', role.id), {
      id: role.id,
      name: role.name.trim().slice(0, 64),
      description: (role.description || '').trim().slice(0, 240),
      permissions: role.permissions,
      allowedCategories: sanitizeAllowedCategories(role.allowedCategories),
      isSystem: role.isSystem,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }

  if (audit) {
    await recordAuditLog(
      companyId,
      audit.actorUid,
      audit.actorName,
      audit.action || 'PERMISSAO_ALTERADA',
      'role',
      role.id,
      audit.summary || `Permissões de ${role.name} atualizadas.`
    );
  }
}

export async function updateLevelPermissionToggle(params: {
  companyId: string;
  role: CustomRole;
  level: AccessLevel;
  permissionKey: keyof RolePermissions;
  nextValue: boolean;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  if (params.level === 1) {
    throw new Error('O Nível 1 mantém todas as permissões ativadas permanentemente.');
  }
  const roleId = roleIdForLevel(params.level);
  const basePerms: RolePermissions = {
    ...DEFAULT_LEVEL_PERMISSIONS[params.level],
    ...(params.role.permissions || {}),
    [params.permissionKey]: params.nextValue,
  };
  const nextRole: CustomRole = {
    id: roleId,
    name: `Nível ${params.level}`,
    description: params.role.description || '',
    permissions: basePerms,
    allowedCategories: sanitizeAllowedCategories(params.role.allowedCategories),
    isSystem: true,
  };
  const label = PERMISSION_LABELS[params.permissionKey] || params.permissionKey;
  await saveCustomRole(params.companyId, nextRole, {
    actorUid: params.actorUid,
    actorName: params.actorName,
    action: 'PERMISSAO_ALTERADA',
    summary: `Nível ${params.level} — "${label}": ${params.nextValue ? 'Ligado' : 'Desligado'}.`,
  });
}

export async function resetLevelPermissionsToDefault(params: {
  companyId: string;
  actorLevel: AccessLevel;
  existingRoles: CustomRole[];
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const levelsToReset: AccessLevel[] = [2, 3, 4, 5, 6];
  const batch = writeBatch(db);
  for (const level of levelsToReset) {
    const id = LEVEL_ROLE_IDS[level];
    const currentRole = params.existingRoles.find((r) => r.id === id);
    const nextPerms: RolePermissions = { ...DEFAULT_LEVEL_PERMISSIONS[level] };
    // Only Nível 1 may alter canManageLevel2
    if (params.actorLevel !== 1 && currentRole?.permissions) {
      nextPerms.canManageLevel2 = Boolean(currentRole.permissions.canManageLevel2);
    }
    batch.set(doc(db, 'companies', params.companyId, 'roles', id), {
      id,
      name: `Nível ${level}`,
      description: SYSTEM_ROLES.find((r) => r.id === id)?.description || '',
      permissions: nextPerms,
      allowedCategories: [],
      isSystem: true,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `companies/${params.companyId}/roles`);
  }
  await recordAuditLog(
    params.companyId,
    params.actorUid,
    params.actorName,
    'PERMISSOES_RESTAURADAS',
    'role',
    'niveis_2_6',
    'Permissões dos Níveis 2 a 6 restauradas para o padrão inicial.'
  );
}

export async function initializeDefaultLevelRoles(companyId: string): Promise<void> {
  const batch = writeBatch(db);
  for (const level of ACCESS_LEVELS) {
    const id = LEVEL_ROLE_IDS[level];
    const ref = doc(db, 'companies', companyId, 'roles', id);
    batch.set(ref, {
      id,
      name: `Nível ${level}`,
      description: SYSTEM_ROLES.find((r) => r.id === id)?.description || '',
      permissions: { ...DEFAULT_LEVEL_PERMISSIONS[level] },
      allowedCategories: [],
      isSystem: true,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `companies/${companyId}/roles`);
  }
}

export async function migrateLegacyMembersAndRoles(params: {
  company: Company;
  members: CompanyMember[];
  existingRoles: CustomRole[];
  actorUid: string;
  actorName: string;
}): Promise<{ migratedUsers: number }> {
  const batch = writeBatch(db);
  let migratedUsers = 0;

  // Ensure nivel_1..nivel_6 role documents exist in Firestore
  for (const level of ACCESS_LEVELS) {
    const id = LEVEL_ROLE_IDS[level];
    const alreadyExists = params.existingRoles.some((r) => r.id === id && r.name === `Nível ${level}`);
    if (!alreadyExists) {
      batch.set(doc(db, 'companies', params.company.id, 'roles', id), {
        id,
        name: `Nível ${level}`,
        description: SYSTEM_ROLES.find((r) => r.id === id)?.description || '',
        permissions: { ...DEFAULT_LEVEL_PERMISSIONS[level] },
        allowedCategories: [],
        isSystem: true,
        updatedAt: serverTimestamp(),
      });
    }
  }

  for (const m of params.members) {
    if (m.uid === params.actorUid) continue;
    const isOwner = m.uid === params.company.ownerUid;
    const needsRoleMigration = isLegacyRoleId(m.role);
    const needsLevelField = m.accessLevel === undefined || m.accessLevel === null;
    if (!needsRoleMigration && !needsLevelField) continue;

    const targetLevel = getAccessLevelFromRole(m.role, { isOwner, accessLevel: m.accessLevel });
    const targetRole = roleIdForLevel(targetLevel);
    const inferredJob =
      (m.jobTitle && m.jobTitle.trim()) ||
      (isOwner ? 'Coordenador' : inferJobTitleFromLegacyRole(m.role, m.department));

    const updatePayload: Record<string, unknown> = {
      role: targetRole,
      accessLevel: targetLevel,
      jobTitle: inferredJob.slice(0, 100),
      updatedAt: serverTimestamp(),
    };

    // Preserve legacy DP (Eventos) / Técnica de Segurança (EPI) categories
    const existingCats = sanitizeAllowedCategories(m.allowedCategories);
    if (existingCats.length === 0) {
      if (m.role === 'departamento_pessoal') updatePayload.allowedCategories = ['Eventos'];
      if (m.role === 'tecnica_seguranca') updatePayload.allowedCategories = ['EPI'];
    } else {
      updatePayload.allowedCategories = existingCats;
    }

    batch.update(doc(db, 'companies', params.company.id, 'members', m.uid), updatePayload);
    migratedUsers += 1;
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `companies/${params.company.id}/migration`);
  }

  await recordAuditLog(
    params.company.id,
    params.actorUid,
    params.actorName,
    'MIGRACAO_NIVEIS',
    'role',
    'nivel_1_6',
    `Migração concluída: ${migratedUsers} usuário(s) convertido(s) para o padrão Nível 1 a Nível 6.`
  );

  return { migratedUsers };
}

export async function acknowledgeAlert(
  companyId: string,
  alertId: string,
  actor?: { uid: string; name: string; materialLabel?: string }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'companies', companyId, 'alerts', alertId), {
      acknowledged: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `companies/${companyId}/alerts/${alertId}`);
  }

  if (actor?.uid && actor?.name) {
    await recordAuditLog(
      companyId,
      actor.uid,
      actor.name,
      'ALERTA_RECONHECIDO',
      'alert',
      alertId,
      `Alerta de estoque baixo marcado como visto${actor.materialLabel ? `: ${actor.materialLabel}` : ''}.`
    );
  }
}

export async function updateCompanySettings(
  companyId: string,
  fields: Partial<
    Pick<
      Company,
      | 'name'
      | 'cnpj'
      | 'primaryColor'
      | 'logoUrl'
      | 'backgroundUrl'
      | 'alertEmail'
      | 'aislePrefix'
      | 'mapWidth'
      | 'mapHeight'
      | 'mapFloors'
    >
  >
): Promise<void> {
  try {
    await updateDoc(doc(db, 'companies', companyId), {
      ...fields,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `companies/${companyId}`);
  }
}

export async function updateCompanyBackgroundImage(params: {
  companyId: string;
  backgroundUrl: string;
  actorUid: string;
  actorName: string;
  detail?: string;
}): Promise<void> {
  const cleanUrl = params.backgroundUrl.trim();
  if (cleanUrl.length > 260000) {
    throw new Error('A imagem otimizada ainda excedeu o limite permitido pelo servidor.');
  }

  try {
    await updateDoc(doc(db, 'companies', params.companyId), {
      backgroundUrl: cleanUrl,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `companies/${params.companyId}`);
  }

  await recordAuditLog(
    params.companyId,
    params.actorUid,
    params.actorName,
    cleanUrl ? 'FUNDO_ALTERADO' : 'FUNDO_REMOVIDO',
    'company',
    params.companyId,
    cleanUrl
      ? `Imagem de fundo do aplicativo alterada${params.detail ? ` (${params.detail})` : ''}.`
      : 'Imagem de fundo do aplicativo removida (retorno ao visual padrão).'
  );
}

export async function updateCompanyInviteCode(params: {
  company: Company;
  newInviteCode: string;
  actorUid: string;
  actorName: string;
}): Promise<string> {
  const cleanCode = params.newInviteCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');

  if (cleanCode.length < 4 || cleanCode.length > 24 || !/^[A-Z0-9-]+$/.test(cleanCode)) {
    throw new Error('Use entre 4 e 24 caracteres (apenas letras, números e hífen).');
  }

  const oldCode = (params.company.inviteCode || '').trim().toUpperCase();
  if (cleanCode === oldCode) {
    return cleanCode;
  }

  const newRef = doc(db, 'inviteCodes', cleanCode);
  const companyRef = doc(db, 'companies', params.company.id);

  try {
    await runTransaction(db, async (tx) => {
      const existingNew = await tx.get(newRef);
      if (existingNew.exists() && existingNew.data().companyId !== params.company.id) {
        throw new Error(`O código "${cleanCode}" já está sendo usado por outra empresa. Escolha outro.`);
      }
      tx.set(newRef, {
        inviteCode: cleanCode,
        companyId: params.company.id,
        companyName: params.company.name.slice(0, 120),
        ownerUid: params.company.ownerUid,
        createdAt: serverTimestamp(),
      });
      tx.update(companyRef, {
        inviteCode: cleanCode,
        updatedAt: serverTimestamp(),
      });
      if (oldCode && oldCode !== cleanCode) {
        tx.delete(doc(db, 'inviteCodes', oldCode));
      }
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('já está sendo usado por outra empresa')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `inviteCodes/${cleanCode}`);
  }

  await recordAuditLog(
    params.company.id,
    params.actorUid,
    params.actorName,
    'CODIGO_CONVITE_ALTERADO',
    'company',
    params.company.id,
    `Código de convite alterado de "${oldCode || '—'}" para "${cleanCode}".`
  );

  return cleanCode;
}

export async function updateOwnPresence(companyId: string, uid: string): Promise<void> {
  try {
    await setDoc(doc(db, 'companies', companyId, 'presence', uid), {
      uid,
      companyId,
      lastSeenAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-blocking heartbeat: never crash UI on transient network loss
    console.warn('Presence heartbeat skipped:', err);
  }
}

export async function getTutorialState(
  companyId: string,
  uid: string
): Promise<{ completedLevels: number[]; lastKnownLevel: AccessLevel | null }> {
  try {
    const snap = await getDoc(doc(db, 'companies', companyId, 'tutorialState', uid));
    if (!snap.exists()) return { completedLevels: [], lastKnownLevel: null };
    const data = snap.data() as { completedLevels?: unknown; lastKnownLevel?: unknown };
    const completedLevels = Array.isArray(data.completedLevels)
      ? data.completedLevels
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= 6)
      : [];
    const rawLevel = Number(data.lastKnownLevel);
    const lastKnownLevel: AccessLevel | null =
      Number.isInteger(rawLevel) && rawLevel >= 1 && rawLevel <= 6
        ? (rawLevel as AccessLevel)
        : null;
    return { completedLevels, lastKnownLevel };
  } catch (err) {
    console.warn('Could not read tutorialState:', err);
    return { completedLevels: [], lastKnownLevel: null };
  }
}

export async function saveTutorialState(
  companyId: string,
  uid: string,
  level: AccessLevel,
  existingLevels: number[],
  markCompleted: boolean
): Promise<{ completedLevels: number[]; lastKnownLevel: AccessLevel }> {
  const nextCompleted = markCompleted
    ? Array.from(new Set([...existingLevels, level])).filter(
        (n) => Number.isInteger(n) && n >= 1 && n <= 6
      )
    : existingLevels.filter((n) => Number.isInteger(n) && n >= 1 && n <= 6);
  try {
    await setDoc(doc(db, 'companies', companyId, 'tutorialState', uid), {
      uid,
      companyId,
      completedLevels: nextCompleted,
      lastKnownLevel: level,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not persist tutorialState:', err);
  }
  return { completedLevels: nextCompleted, lastKnownLevel: level };
}

export async function markTutorialCompleted(
  companyId: string,
  uid: string,
  level: AccessLevel,
  existingLevels: number[]
): Promise<number[]> {
  const res = await saveTutorialState(companyId, uid, level, existingLevels, true);
  return res.completedLevels;
}
