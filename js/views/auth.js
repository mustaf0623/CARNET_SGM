/* js/views/auth.js — Écran de connexion / inscription Supabase */

/* ================= AUTH (Supabase) ================= */
let authMode = 'login'; // 'login' | 'signup'
let authRecoveryRequest = false;
const AUTH_RECOVERY_STORAGE_KEY = 'carnet-password-recovery';
let authRecoveryMode = false;
let authEmailDraft = '';
try {
  authRecoveryMode = sessionStorage.getItem(AUTH_RECOVERY_STORAGE_KEY) === 'true';
} catch (error) {
  console.error('Carnet SGM — impossible de restaurer le mode de récupération:', error);
}

function setAuthRecoveryMode(enabled) {
  authRecoveryMode = enabled;
  try {
    if (enabled) sessionStorage.setItem(AUTH_RECOVERY_STORAGE_KEY, 'true');
    else sessionStorage.removeItem(AUTH_RECOVERY_STORAGE_KEY);
  } catch (error) {
    console.error('Carnet SGM — impossible d’enregistrer le mode de récupération:', error);
  }
}

function renderAuthScreen(errorMsg, isSuccess) {
  const canGoBack = !supabaseConfigured()
    && !!(state.data && (state.data.programmes.length || state.data.membres.length || state.data.sessions.length));
  const isRecoveryRequest = authMode === 'login' && authRecoveryRequest;
  document.getElementById('app').innerHTML = `
  <div class="onboard-overlay" style="position:fixed;">
    <div class="onboard-card" style="position:relative;">
      ${canGoBack ? `<button id="authBackBtn" title="Retour à l’app" style="position:absolute;top:14px;right:14px;width:30px;height:30px;border-radius:50%;border:1px solid var(--line);background:var(--card-2);color:var(--ink-dim);font-size:16px;line-height:1;cursor:pointer;">×</button>` : ''}
      <div class="onboard-mark">${ICONS.mark}</div>
      <h2>${isRecoveryRequest ? 'Réinitialiser le mot de passe' : authMode === 'login' ? 'Se connecter' : 'Créer un compte'}</h2>
      <p>${isRecoveryRequest
        ? 'Saisissez l’adresse e-mail associée au compte. Si un compte existe, un lien de réinitialisation lui sera envoyé.'
        : authMode === 'login'
          ? 'Connectez-vous pour retrouver les mêmes données sur tous vos appareils.'
          : 'Comment devons-nous vous appeler ? Ce nom apparaîtra comme signataire sur vos rapports générés.'}</p>
      ${errorMsg ? `<p role="${isSuccess ? 'status' : 'alert'}" style="color:${isSuccess ? 'var(--emerald-dim)' : 'var(--terracotta)'};font-size:12.5px;margin-top:-10px;">${escapeHtml(errorMsg)}</p>` : ''}
      ${authMode === 'signup' ? '<input type="text" id="authName" placeholder="Votre nom complet" autocomplete="name" style="margin-bottom:10px;" />' : ''}
      <input type="email" id="authEmail" placeholder="Adresse e-mail" autocomplete="email" value="${escapeHtml(authEmailDraft)}" style="margin-bottom:10px;" />
      ${isRecoveryRequest ? '' : '<input type="password" id="authPassword" placeholder="Mot de passe" autocomplete="current-password" />'}
      <button class="btn btn-primary" id="authSubmitBtn" style="width:100%;justify-content:center;margin-top:14px;margin-bottom:10px;">${isRecoveryRequest ? 'Envoyer le lien' : authMode === 'login' ? 'Se connecter' : 'Créer le compte'}</button>
      ${isRecoveryRequest
        ? '<button class="btn btn-ghost" id="authRecoveryBackBtn" style="width:100%;justify-content:center;">Retour à la connexion</button>'
        : `<button class="btn btn-ghost" id="authToggleBtn" style="width:100%;justify-content:center;">${authMode === 'login' ? 'Pas encore de compte ? En créer un' : 'Déjà un compte ? Se connecter'}</button>`
      }
      ${authMode === 'login' && !isRecoveryRequest && sb ? '<button class="btn btn-ghost" id="authForgotBtn" style="width:100%;justify-content:center;margin-top:4px;">Mot de passe oublié ?</button>' : ''}
      ${canGoBack ? `<button class="btn btn-ghost" id="authBackBtn2" style="width:100%;justify-content:center;margin-top:6px;color:var(--ink-faint);">Continuer sans se connecter</button>` : ''}
    </div>
  </div>`;
  const emailInput = document.getElementById('authEmail');
  emailInput.addEventListener('input', event => { authEmailDraft = event.target.value; });
  document.getElementById('authSubmitBtn').addEventListener('click', submitAuth);
  const passwordInput = document.getElementById('authPassword');
  if (passwordInput) passwordInput.addEventListener('keydown', e => { if (e.key === 'Enter') submitAuth(); });
  const authToggle = document.getElementById('authToggleBtn');
  if (authToggle) authToggle.addEventListener('click', () => {
    authRecoveryRequest = false;
    authMode = authMode === 'login' ? 'signup' : 'login';
    renderAuthScreen();
  });
  const forgotButton = document.getElementById('authForgotBtn');
  if (forgotButton) forgotButton.addEventListener('click', () => {
    authRecoveryRequest = true;
    renderAuthScreen();
  });
  const recoveryBackButton = document.getElementById('authRecoveryBackBtn');
  if (recoveryBackButton) recoveryBackButton.addEventListener('click', () => {
    authRecoveryRequest = false;
    renderAuthScreen();
  });
  if (canGoBack) {
    document.getElementById('authBackBtn').addEventListener('click', render);
    document.getElementById('authBackBtn2').addEventListener('click', render);
  }
}

function renderPasswordResetScreen(errorMsg) {
  document.getElementById('app').innerHTML = `
    <div class="onboard-overlay" style="position:fixed;">
      <div class="onboard-card">
        <div class="onboard-mark">${ICONS.mark}</div>
        <h2>Nouveau mot de passe</h2>
        <p>Choisissez un nouveau mot de passe d’au moins 8 caractères.</p>
        ${errorMsg ? `<p style="color:var(--terracotta);font-size:12.5px;margin-top:-10px;">${escapeHtml(errorMsg)}</p>` : ''}
        <input type="password" id="newAuthPassword" placeholder="Nouveau mot de passe" autocomplete="new-password" />
        <input type="password" id="confirmAuthPassword" placeholder="Confirmer le mot de passe" autocomplete="new-password" />
        <button class="btn btn-primary" id="saveAuthPasswordBtn" style="width:100%;justify-content:center;margin-top:8px;margin-bottom:8px;">Enregistrer le mot de passe</button>
        <button class="btn btn-ghost" id="cancelAuthPasswordResetBtn" style="width:100%;justify-content:center;">Annuler et se déconnecter</button>
      </div>
    </div>`;
  document.getElementById('saveAuthPasswordBtn').addEventListener('click', submitPasswordReset);
  document.getElementById('confirmAuthPassword').addEventListener('keydown', event => {
    if (event.key === 'Enter') submitPasswordReset();
  });
  document.getElementById('cancelAuthPasswordResetBtn').addEventListener('click', cancelPasswordReset);
}

function handleSupabaseAuthEvent(event) {
  if (event !== 'PASSWORD_RECOVERY') return false;
  setAuthRecoveryMode(true);
  renderPasswordResetScreen();
  return true;
}

async function submitPasswordReset() {
  const password = document.getElementById('newAuthPassword').value;
  const confirmation = document.getElementById('confirmAuthPassword').value;
  if (password.length < 8) {
    renderPasswordResetScreen('Le mot de passe doit contenir au moins 8 caractères.');
    return;
  }
  if (password !== confirmation) {
    renderPasswordResetScreen('Les deux mots de passe ne correspondent pas.');
    return;
  }
  const button = document.getElementById('saveAuthPasswordBtn');
  button.disabled = true;
  button.textContent = 'Enregistrement…';
  try {
    const { data, error } = await sb.auth.updateUser({ password });
    if (error) {
      renderPasswordResetScreen(error.message);
      return;
    }
    setAuthRecoveryMode(false);
    authRecoveryRequest = false;
    authEmailDraft = '';
    sbUser = data.user;
    await startApp();
  } catch (error) {
    renderPasswordResetScreen('Impossible de modifier le mot de passe. Vérifiez votre connexion et réessayez.');
  } finally {
    if (button.isConnected) {
      button.disabled = false;
      button.textContent = 'Enregistrer le mot de passe';
    }
  }
}

async function cancelPasswordReset() {
  const button = document.getElementById('cancelAuthPasswordResetBtn');
  button.disabled = true;
  try {
    const { error } = await sb.auth.signOut();
    if (error) {
      renderPasswordResetScreen(error.message);
      return;
    }
    setAuthRecoveryMode(false);
    authMode = 'login';
    sbUser = null;
    renderAuthScreen();
  } catch (error) {
    renderPasswordResetScreen('Impossible de se déconnecter. Vérifiez votre connexion et réessayez.');
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

function renderAccountAccessScreen(title, message) {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="onboard-overlay">
      <div class="onboard-card">
        <div class="onboard-mark">${ICONS.mark}</div>
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(message)}</p>
        <button class="btn btn-primary" id="accessRetryBtn" style="width:100%;justify-content:center;margin-bottom:8px;">Vérifier à nouveau</button>
        <button class="btn btn-ghost" id="accessSignOutBtn" style="width:100%;justify-content:center;">Se déconnecter</button>
      </div>
    </div>`;
  document.getElementById('accessRetryBtn').addEventListener('click', async event => {
    event.currentTarget.disabled = true;
    await startApp();
  });
  document.getElementById('accessSignOutBtn').addEventListener('click', signOutSupabase);
}

async function requestPasswordReset(email) {
  const emailInput = document.getElementById('authEmail');
  if (!email || !emailInput.checkValidity()) {
    renderAuthScreen('Saisissez une adresse e-mail valide.');
    return;
  }
  const button = document.getElementById('authSubmitBtn');
  button.disabled = true;
  button.textContent = 'Envoi…';
  try {
    const redirectTo = window.location.origin + window.location.pathname;
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) {
      renderAuthScreen(error.message);
      return;
    }
    renderAuthScreen('Si un compte est associé à cette adresse, un lien de réinitialisation lui sera envoyé.', true);
  } catch (error) {
    renderAuthScreen('Impossible d’envoyer le lien. Vérifiez votre connexion et réessayez.');
  } finally {
    if (button.isConnected) {
      button.disabled = false;
      button.textContent = 'Envoyer le lien';
    }
  }
}

async function submitAuth() {
  const name = authMode === 'signup' ? document.getElementById('authName').value.trim() : '';
  const email = document.getElementById('authEmail').value.trim();
  authEmailDraft = email;
  if (authMode === 'login' && authRecoveryRequest) {
    await requestPasswordReset(email);
    return;
  }
  const password = document.getElementById('authPassword').value;
  if (authMode === 'signup' && !name) { renderAuthScreen('Merci de renseigner le nom à afficher.'); return; }
  if (!email || !password) { renderAuthScreen('Merci de renseigner un e-mail et un mot de passe.'); return; }
  const btn = document.getElementById('authSubmitBtn');
  btn.disabled = true; btn.textContent = 'Un instant…';
  try {
    // On indique explicitement où revenir après confirmation de l'e-mail :
    // sans ça, Supabase utilise l'URL par défaut configurée dans son
    // tableau de bord (souvent restée sur un localhost de développement),
    // ce qui casse le lien reçu par e-mail sur tout autre appareil.
    const redirectTo = window.location.origin + window.location.pathname;
    const fn = authMode === 'login'
      ? () => sb.auth.signInWithPassword({ email, password })
      : () => sb.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: redirectTo, data: { name } },
      });
    const { data, error } = await fn();
    if (error) { renderAuthScreen(error.message); return; }
    if (authMode === 'signup' && !data.session) {
      renderAuthScreen('Compte créé — vérifiez votre e-mail pour confirmer, puis connectez-vous.');
      authMode = 'login';
      return;
    }
    sbUser = data.user;
    await startApp();
  } catch (e) {
    renderAuthScreen('Connexion impossible. Vérifiez votre réseau et réessayez.');
  } finally {
    btn.disabled = false; btn.textContent = authMode === 'login' ? 'Se connecter' : 'Créer le compte';
  }
}
async function signOutSupabase() {
  if (!sb) return;
  openConfirm(
    'Se déconnecter ?',
    'Il faudra une connexion internet pour se reconnecter et retrouver l’accès à l’app sur cet appareil.',
    async () => {
      const signedOutUserId = sbUser && sbUser.id;
      try { await sb.auth.signOut(); } catch (e) { /* on nettoie quand même localement */ }
      if (signedOutUserId) clearCachedAccountAccess(signedOutUserId);
      sbUser = null;
      state.account = null;
      try { await idbDelete('carnet-data'); } catch (e) { /* noop */ }
      try { await idbDelete(SYNC_STATE_KEY); } catch (e) { /* noop */ }
      try { localStorage.removeItem(LOCAL_BACKUP_KEY); } catch (e) { /* noop */ }
      try { localStorage.removeItem(SYNC_STATE_BACKUP_KEY); } catch (e) { /* noop */ }
      location.reload();
    },
    'Se déconnecter'
  );
}
