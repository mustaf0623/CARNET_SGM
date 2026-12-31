/* js/data/state.js — État global de l’app, chargement / sauvegarde / réinitialisation */

function emptyData() {
  return {
    profile: { name: '' }, programmes: [], membres: [], sessions: [], pointages: [],
    bureauMandats: [], bureauPostes: [], bureauMembres: [], bureauReunions: [], bureauPointages: [], bureauPresenceExtras: [],
    informations: [],
  };
}

let state = {
  data: null,
  account: null,
  userAccounts: [],
  userAccountsLoaded: false,
  userAccountsLoading: false,
  accountManagementError: '',
  tab: 'dashboard',
  absenceThreshold: 3,
  bureauView: 'reunions',
  bureauMandatId: null,
  bureauReunionId: null,
  bureauMemberDetailMembreId: null,
  bureauReunionSearch: '',
  informationDate: todayISO(),
  informationWeekStart: (() => {
    const date = new Date();
    date.setDate(date.getDate() - (date.getDay() + 6) % 7);
    return date.toISOString().slice(0, 10);
  })(),
  informationReminderEditId: null,
  dashProgFilter: 'global',
  dashYearFilter: 'toutes',
  membreSearch: '',
  membreSort: 'nom',
  pointageProgId: null,
  pointageSessionId: 'new',
  pointageDate: todayISO(),
  pointageLieu: '',
  pointageFastMode: true,
  // Brouillon des statuts cochés avant l'enregistrement du pointage, par id
  // de séance : { [sessionId]: { [membreId]: { statut, retard } } }. Permet
  // de retrouver une saisie en cours après être allé sur un autre onglet
  // (ex. Membres, pour ajouter un AP) puis être revenu sur Pointage — sans
  // ce brouillon, le changement d'onglet reconstruit l'écran depuis
  // d.pointages (encore vide tant que rien n'est enregistré) et perd tout.
  pointageDraft: {},
  importStep: 0,
  importRows: [],
  importHeaders: [],
  importMapping: {},
  renameModalOpen: false,
  confirmModalOpen: false,
  confirmTitle: '',
  confirmMessage: '',
  confirmLabel: 'Confirmer',
  memberDetailId: null,
  completeInfoQueue: [],
  reportScope: 'global',
  reportSessionId: 'toutes',
  reportType: 'presence',
  informationReportPeriod: 'toutes',
  supervisionProgFilter: 'global',
  supervisionPeriodFilter: 'all',
  supervisionDateFrom: '',
  supervisionDateTo: '',
  supervisionLieuA: '',
  supervisionLieuB: '',
};

function isPresidentReadOnly() {
  return state.account && state.account.role === 'president';
}
function canManageAccounts() {
  return !!(state.account && state.account.role === 'ca' && state.account.accountAdmin);
}
function canManageInformation() {
  return !!(isPresidentReadOnly() || canManageAccounts());
}
function accountCanAccessTab(tab) {
  if (!state.account) return false;
  if (state.account.role === 'ca') {
    return (tab !== 'comptes' || canManageAccounts())
      && (tab !== 'information' || canManageInformation());
  }
  if (state.account.role === 'president') {
    return ['dashboard', 'membres', 'rapports', 'supervision', 'bureau', 'information'].includes(tab);
  }
  return false;
}
function accountCanReadProgramme(programmeId) {
  if (!state.account || state.account.role !== 'president') return true;
  return !!state.account.scopeGlobal || (state.account.scopeProgrammeIds || []).includes(programmeId);
}
function accountCanReadReportScope(scope) {
  if (!state.account || state.account.role !== 'president') return true;
  return scope === 'global'
    ? !!state.account.scopeGlobal || !!(state.account.scopeProgrammeIds || []).length
    : accountCanReadProgramme(scope);
}

function ensureDataFields(data) {
  if (!data) return data;
  if (!Array.isArray(data.bureauMandats)) data.bureauMandats = [];
  if (!Array.isArray(data.bureauPostes)) data.bureauPostes = [];
  if (!Array.isArray(data.bureauMembres)) data.bureauMembres = [];
  if (!Array.isArray(data.bureauReunions)) data.bureauReunions = [];
  if (!Array.isArray(data.bureauPointages)) data.bureauPointages = [];
  if (!Array.isArray(data.bureauPresenceExtras)) data.bureauPresenceExtras = [];
  if (!Array.isArray(data.informations)) data.informations = [];
  return data;
}
async function loadData() {
  try { const v = await idbGet('carnet-data'); if (v) return ensureDataFields(v); } catch (e) { /* premier lancement */ }
  try { const backup = localStorage.getItem(LOCAL_BACKUP_KEY); return backup ? ensureDataFields(JSON.parse(backup)) : null; } catch (e) { /* noop */ }
  return null;
}
async function saveData(options = {}) {
  const presidentBureauCreation = isPresidentReadOnly() && options.presidentBureauCreation === true;
  const presidentInformationChange = isPresidentReadOnly() && options.presidentInformationChange === true;
  if (isPresidentReadOnly() && !presidentBureauCreation && !presidentInformationChange) {
    showToast('Votre compte est en lecture seule');
    return false;
  }
  // Copie synchrone avant toute attente : elle reste disponible même si l'app se ferme maintenant.
  try { localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(state.data)); } catch (e) { /* stockage indisponible */ }
  await saveSyncState(
    true,
    presidentBureauCreation || syncState.presidentBureauPending,
    presidentInformationChange || syncState.presidentInformationPending
  );
  try { localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(state.data)); } catch (e) { /* stockage indisponible */ }
  try { await idbSet('carnet-data', state.data); }
  catch (e) { showToast('Échec de la sauvegarde locale'); }
  if (sb && sbUser) {
    if (options.waitForSync || presidentBureauCreation || presidentInformationChange) return await pushToSupabase();
    pushToSupabase();
  }
  return true;
}

async function resetAppData() {
  if (isPresidentReadOnly()) {
    showToast('Votre compte est en lecture seule');
    return;
  }
  const keepName = state.data?.profile?.name || '';
  state.data = emptyData();
  state.data.profile.name = keepName;
  state.tab = 'dashboard';
  state.dashProgFilter = 'global';
  state.dashYearFilter = 'toutes';
  state.pointageProgId = null;
  state.pointageSessionId = 'new';
  state.pointageDate = todayISO();
  state.pointageLieu = '';
  state.pointageFastMode = true;
  state.importStep = 0;
  state.importRows = [];
  state.importHeaders = [];
  state.importMapping = {};
  state.renameModalOpen = false;
  state.confirmModalOpen = false;
  state.memberDetailId = null;
  state.reportScope = 'global';
  state.reportSessionId = 'toutes';
  pendingConfirmAction = null;
  snapshotMaps.programmes = new Map();
  snapshotMaps.membres = new Map();
  snapshotMaps.sessions = new Map();
  snapshotMaps.pointages = new Map();

  try { await idbDelete('carnet-data'); } catch (e) { /* noop */ }
  try { await idbDelete(SYNC_STATE_KEY); } catch (e) { /* noop */ }
  try { await idbSet('carnet-data', state.data); } catch (e) { /* noop */ }
  try { localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(state.data)); } catch (e) { /* noop */ }
  try { localStorage.removeItem(SYNC_STATE_BACKUP_KEY); } catch (e) { /* noop */ }

  render();
  showToast('Données locales réinitialisées');
}
