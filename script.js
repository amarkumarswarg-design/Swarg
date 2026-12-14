// SWARG v4.0 PRO — Zero-Knowledge AES-256-GCM Text & File Encryption

class SwargExpiredError extends Error {
  constructor(message = 'Expired! This encrypted message has passed its time limit.') {
    super(message);
    this.name = 'SwargExpiredError';
  }
}

function uint8ToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000; // Prevents stack overflow on large text/files
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8(base64) {
  const clean = String(base64 || '').trim().replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

class AES256Encryptor {
  constructor() {
    this.encoder = new TextEncoder();
    this.decoder = new TextDecoder();
  }

  async generateKeyFromPassword(password, salt) {
    const importedKey = await crypto.subtle.importKey(
      'raw',
      this.encoder.encode(password),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations: 100000,
        hash: 'SHA-256'
      },
      importedKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async encryptBytes(plainBytes, password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await this.generateKeyFromPassword(password, salt);
    const encryptedBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBytes);
    const encryptedArray = new Uint8Array(encryptedBuffer);
    const combined = new Uint8Array(salt.length + iv.length + encryptedArray.length);
    combined.set(salt, 0);
    combined.set(iv, salt.length);
    combined.set(encryptedArray, salt.length + iv.length);
    return combined;
  }

  async decryptBytes(combined, password) {
    if (combined.length < 29) {
      throw new Error('Corrupted or incomplete encrypted data.');
    }
    const salt = combined.slice(0, 16);
    const iv = combined.slice(16, 28);
    const encryptedData = combined.slice(28);
    const key = await this.generateKeyFromPassword(password, salt);
    const decryptedBuffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, encryptedData);
    return new Uint8Array(decryptedBuffer);
  }

  async encryptText(text, password, expiryMs = 1800000) {
    if (!text || !password) throw new Error('Text and password are required.');
    const payload = JSON.stringify({
      t: text,
      e: expiryMs > 0 ? Date.now() + expiryMs : 0
    });
    const combined = await this.encryptBytes(this.encoder.encode(payload), password);
    return uint8ToBase64(combined);
  }

  async decryptText(encryptedBase64, password) {
    if (!encryptedBase64 || !password) throw new Error('Encrypted text and password are required.');
    let plainBytes;
    try {
      const combined = base64ToUint8(encryptedBase64);
      plainBytes = await this.decryptBytes(combined, password);
    } catch {
      throw new Error('Decryption failed. Wrong password or corrupted text.');
    }

    let parsed;
    try {
      parsed = JSON.parse(this.decoder.decode(plainBytes));
    } catch {
      return this.decoder.decode(plainBytes);
    }

    if (parsed && typeof parsed.e === 'number' && parsed.e > 0 && Date.now() > parsed.e) {
      throw new SwargExpiredError('Expired! This encrypted message has passed its time limit.');
    }
    return parsed && typeof parsed.t === 'string' ? parsed.t : this.decoder.decode(plainBytes);
  }
}

class SwargSoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('swarg_muted') === '1';
  }

  getCtx() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('swarg_muted', this.muted ? '1' : '0');
    return this.muted;
  }

  playTone(type) {
    if (this.muted) return;
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    try {
      if (type === 'click') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(620, now);
        osc.frequency.exponentialRampToValueAtTime(340, now + 0.04);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.045);
      } else if (type === 'encrypt') {
        [440, 660, 880].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.06);
          gain.gain.setValueAtTime(0.08, now + idx * 0.06);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.14);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.06);
          osc.stop(now + idx * 0.06 + 0.14);
        });
      } else if (type === 'decrypt') {
        [784, 587, 988].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now + idx * 0.07);
          gain.gain.setValueAtTime(0.08, now + idx * 0.07);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.16);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.07);
          osc.stop(now + idx * 0.07 + 0.16);
        });
      }
    } catch {}
  }
}

class SwargEncryptionApp {
  constructor() {
    this.encryptor = new AES256Encryptor();
    this.sound = new SwargSoundEngine();
    this.expiryTimer = null;
    this.toastTimer = null;
    this.deferredPrompt = null;
    this.selectedFile = null;
    this.init();
  }

  init() {
    this.updateSoundIcon();
    this.bindEvents();
    this.handleUrlState();
    this.registerServiceWorker();
    this.setupPWAInstall();
  }

  bindEvents() {
    document.querySelectorAll('.tab').forEach((tab) => {
      tab.addEventListener('click', (e) => {
        this.switchTab(e.currentTarget.dataset.tab);
        this.sound.playTone('click');
      });
    });

    document.querySelectorAll('.toggle-password').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const targetId = e.currentTarget.dataset.target;
        const input = document.getElementById(targetId);
        const icon = e.currentTarget.querySelector('i');
        if (!input || !icon) return;
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        icon.className = show ? 'fas fa-eye-slash' : 'fas fa-eye';
      });
    });

    document.getElementById('soundToggleBtn')?.addEventListener('click', () => {
      const muted = this.sound.toggleMute();
      this.updateSoundIcon();
      this.showToast(muted ? 'Sounds muted' : 'Sounds enabled', 'success');
    });

    const encText = document.getElementById('encryptText');
    encText?.addEventListener('input', () => {
      const counter = document.getElementById('encryptCharCount');
      if (counter) counter.textContent = `${encText.value.length} chars`;
    });

    document.getElementById('encryptPassword')?.addEventListener('input', (e) => {
      this.updatePasswordStrength(e.target.value);
    });

    document.getElementById('genPassBtn')?.addEventListener('click', () => {
      const pwd = this.generateStrongPassword(16);
      const input = document.getElementById('encryptPassword');
      if (input) {
        input.value = pwd;
        input.type = 'text';
        const toggleIcon = document.querySelector('.toggle-password[data-target="encryptPassword"] i');
        if (toggleIcon) toggleIcon.className = 'fas fa-eye-slash';
        this.updatePasswordStrength(pwd);
      }
      this.sound.playTone('click');
      this.showToast('Strong 16-char password generated!', 'success');
    });

    document.getElementById('encryptBtn')?.addEventListener('click', () => this.handleEncryption());
    document.getElementById('decryptBtn')?.addEventListener('click', () => this.handleDecryption());
    document.getElementById('clearEncryptBtn')?.addEventListener('click', () => this.clearEncrypt());
    document.getElementById('clearDecryptBtn')?.addEventListener('click', () => this.clearDecrypt());
    document.getElementById('copyEncryptBtn')?.addEventListener('click', () => this.copyText('encryptedOutput', 'Ciphertext copied!'));
    document.getElementById('copyDecryptBtn')?.addEventListener('click', () => this.copyText('decryptedOutput', 'Decrypted text copied!'));
    document.getElementById('shareLinkBtn')?.addEventListener('click', () => this.copySecretLink());

    // File Vault events
    const dz = document.getElementById('fileDropzone');
    const fi = document.getElementById('vaultFileInput');
    dz?.addEventListener('click', () => fi?.click());
    dz?.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
    dz?.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz?.addEventListener('drop', (e) => {
      e.preventDefault();
      dz.classList.remove('dragover');
      if (e.dataTransfer?.files?.[0]) this.setVaultFile(e.dataTransfer.files[0]);
    });
    fi?.addEventListener('change', (e) => {
      if (e.target.files?.[0]) this.setVaultFile(e.target.files[0]);
    });
    document.getElementById('encryptFileBtn')?.addEventListener('click', () => this.handleFileEncrypt());
    document.getElementById('decryptFileBtn')?.addEventListener('click', () => this.handleFileDecrypt());
  }

  updateSoundIcon() {
    const btn = document.getElementById('soundToggleBtn');
    const icon = document.getElementById('soundToggleIcon');
    if (!btn || !icon) return;
    btn.classList.toggle('muted', this.sound.muted);
    icon.className = this.sound.muted ? 'fas fa-volume-mute' : 'fas fa-volume-up';
  }

  switchTab(tabId) {
    if (!['encrypt', 'decrypt', 'files'].includes(tabId)) return;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tabId));
    document.querySelectorAll('.tab-content').forEach((c) => c.classList.toggle('active', c.id === `${tabId}-tab`));
  }

  handleUrlState() {
    const params = new URLSearchParams(window.location.search);
    const sharedData = params.get('d');
    if (sharedData) {
      this.switchTab('decrypt');
      const decInput = document.getElementById('decryptText');
      if (decInput) decInput.value = sharedData;
      this.showToast('Encrypted link loaded — enter password to unlock.', 'success');
      return;
    }
    const hash = window.location.hash.replace('#', '').toLowerCase();
    if (['encrypt', 'decrypt', 'files'].includes(hash)) {
      this.switchTab(hash);
    }
  }

  generateStrongPassword(len = 16) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_';
    const arr = new Uint32Array(len);
    crypto.getRandomValues(arr);
    let out = '';
    for (let i = 0; i < len; i++) out += chars[arr[i] % chars.length];
    return out;
  }

  updatePasswordStrength(pwd) {
    const bar = document.getElementById('passStrengthBar');
    const lbl = document.getElementById('passStrengthLabel');
    if (!bar || !lbl) return;
    if (!pwd) {
      bar.style.width = '0%';
      lbl.textContent = 'Enter a strong password';
      return;
    }
    let score = 0;
    if (pwd.length >= 8) score++;
    if (pwd.length >= 12) score++;
    if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score++;
    if (/[0-9]/.test(pwd)) score++;
    if (/[^A-Za-z0-9]/.test(pwd)) score++;

    const levels = [
      { w: '20%', c: '#ef4444', t: 'Too weak' },
      { w: '40%', c: '#f59e0b', t: 'Weak' },
      { w: '65%', c: '#eab308', t: 'Good' },
      { w: '85%', c: '#10b981', t: 'Strong' },
      { w: '100%', c: '#0ea5e9', t: 'Military-grade' }
    ];
    const lvl = levels[Math.max(0, Math.min(4, score - 1))];
    bar.style.width = lvl.w;
    bar.style.background = lvl.c;
    lbl.textContent = `Strength: ${lvl.t}`;
  }

  async handleEncryption() {
    const text = document.getElementById('encryptText')?.value || '';
    const password = document.getElementById('encryptPassword')?.value || '';
    const expiryMs = Number(document.getElementById('expirySelect')?.value || 1800000);

    if (!text.trim()) return this.showToast('Please enter text to encrypt.', 'error');
    if (password.length < 8) return this.showToast('Password must be at least 8 characters.', 'error');

    this.showLoading();
    try {
      const encrypted = await this.encryptor.encryptText(text, password, expiryMs);
      document.getElementById('encryptedOutput').textContent = encrypted;
      document.getElementById('encryptResult').classList.add('show');
      this.sound.playTone('encrypt');
      await this.copyText('encryptedOutput', 'Encrypted & copied to clipboard!', true);
      this.startExpiryCountdown(expiryMs);
    } catch (err) {
      this.showToast(err.message || 'Encryption failed.', 'error');
    } finally {
      this.hideLoading();
    }
  }

  async handleDecryption() {
    const encryptedText = document.getElementById('decryptText')?.value.trim() || '';
    const password = document.getElementById('decryptPassword')?.value || '';

    if (!encryptedText) return this.showToast('Paste encrypted text first.', 'error');
    if (!password) return this.showToast('Enter decryption password.', 'error');

    this.showLoading();
    try {
      const decrypted = await this.encryptor.decryptText(encryptedText, password);
      document.getElementById('decryptedOutput').textContent = decrypted;
      document.getElementById('decryptResult').classList.add('show');
      this.sound.playTone('decrypt');
      this.showToast('Decrypted successfully!', 'success');
    } catch (err) {
      const type = err.name === 'SwargExpiredError' ? 'warning' : 'error';
      this.showToast(err.message || 'Decryption failed.', type);
    } finally {
      this.hideLoading();
    }
  }

  startExpiryCountdown(expiryMs) {
    clearInterval(this.expiryTimer);
    const banner = document.getElementById('expiryBanner');
    const bannerText = document.getElementById('expiryBannerText');
    if (!banner || !bannerText) return;
    if (!expiryMs || expiryMs <= 0) {
      bannerText.innerHTML = 'No expiry — valid permanently with your password.';
      return;
    }
    let secs = Math.floor(expiryMs / 1000);
    const render = () => {
      if (secs <= 0) {
        clearInterval(this.expiryTimer);
        bannerText.innerHTML = '<strong>Expired!</strong> Output cleared for safety.';
        document.getElementById('encryptResult')?.classList.remove('show');
        return;
      }
      const h = Math.floor(secs / 3600);
      const m = Math.floor((secs % 3600) / 60);
      const s = secs % 60;
      const fmt = h > 0
        ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
        : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      bannerText.innerHTML = `Auto-expires in <strong>${fmt}</strong>`;
      secs--;
    };
    render();
    this.expiryTimer = setInterval(render, 1000);
  }

  clearEncrypt() {
    clearInterval(this.expiryTimer);
    document.getElementById('encryptText').value = '';
    document.getElementById('encryptPassword').value = '';
    document.getElementById('encryptCharCount').textContent = '0 chars';
    document.getElementById('encryptResult').classList.remove('show');
    this.updatePasswordStrength('');
    this.sound.playTone('click');
  }

  clearDecrypt() {
    document.getElementById('decryptText').value = '';
    document.getElementById('decryptPassword').value = '';
    document.getElementById('decryptResult').classList.remove('show');
    this.sound.playTone('click');
  }

  async copySecretLink() {
    const cipher = document.getElementById('encryptedOutput')?.textContent || '';
    if (!cipher) return;
    const url = `${window.location.origin}/?d=${encodeURIComponent(cipher)}`;
    if (url.length > 6000) {
      return this.showToast('Message too long for URL link — use Copy Text instead.', 'warning');
    }
    try {
      await navigator.clipboard.writeText(url);
      this.showToast('Secret decrypt link copied!', 'success');
    } catch {
      this.showToast('Could not copy link.', 'error');
    }
  }

  async copyText(elementId, successMsg = 'Copied!', silentFail = false) {
    const text = document.getElementById(elementId)?.textContent || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      this.showToast(successMsg, 'success');
    } catch {
      if (!silentFail) this.showToast('Clipboard permission denied.', 'warning');
    }
  }

  // ---- File Vault (.swarg binary format) ----
  setVaultFile(file) {
    this.selectedFile = file;
    const kb = (file.size / 1024).toFixed(1);
    document.getElementById('vaultFileName').textContent = file.name;
    document.getElementById('vaultFileMeta').textContent = `${kb} KB · Ready to lock or unlock`;
  }

  async handleFileEncrypt() {
    if (!this.selectedFile) return this.showToast('Select a file first.', 'error');
    const password = document.getElementById('filePassword')?.value || '';
    if (password.length < 8) return this.showToast('Password must be at least 8 characters.', 'error');

    this.showLoading();
    try {
      const fileBuf = new Uint8Array(await this.selectedFile.arrayBuffer());
      const meta = new TextEncoder().encode(JSON.stringify({
        name: this.selectedFile.name,
        type: this.selectedFile.type || 'application/octet-stream'
      }));
      const packed = new Uint8Array(4 + meta.length + fileBuf.length);
      new DataView(packed.buffer).setUint32(0, meta.length, false);
      packed.set(meta, 4);
      packed.set(fileBuf, 4 + meta.length);

      const encrypted = await this.encryptor.encryptBytes(packed, password);
      this.downloadBlob(new Blob([encrypted], { type: 'application/octet-stream' }), `${this.selectedFile.name}.swarg`);
      this.sound.playTone('encrypt');
      this.showToast('File locked & downloaded (.swarg)!', 'success');
    } catch (err) {
      this.showToast(err.message || 'File encryption failed.', 'error');
    } finally {
      this.hideLoading();
    }
  }

  async handleFileDecrypt() {
    if (!this.selectedFile) return this.showToast('Select a .swarg file first.', 'error');
    const password = document.getElementById('filePassword')?.value || '';
    if (!password) return this.showToast('Enter vault password.', 'error');

    this.showLoading();
    try {
      const encBytes = new Uint8Array(await this.selectedFile.arrayBuffer());
      const packed = await this.encryptor.decryptBytes(encBytes, password);
      const metaLen = new DataView(packed.buffer).getUint32(0, false);
      const metaJson = JSON.parse(new TextDecoder().decode(packed.slice(4, 4 + metaLen)));
      const fileBytes = packed.slice(4 + metaLen);
      this.downloadBlob(new Blob([fileBytes], { type: metaJson.type || 'application/octet-stream' }), metaJson.name || 'unlocked_file');
      this.sound.playTone('decrypt');
      this.showToast(`Unlocked ${metaJson.name}!`, 'success');
    } catch {
      this.showToast('Unlock failed. Wrong password or invalid .swarg file.', 'error');
    } finally {
      this.hideLoading();
    }
  }

  downloadBlob(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
  }

  showLoading() { document.getElementById('loadingOverlay')?.classList.add('show'); }
  hideLoading() { document.getElementById('loadingOverlay')?.classList.remove('show'); }

  showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    const icon = document.getElementById('toastIcon');
    const msg = document.getElementById('toastMessage');
    if (!toast || !icon || !msg) return;
    msg.textContent = message;
    toast.className = `toast show ${type}`;
    icon.className = type === 'error'
      ? 'fas fa-exclamation-circle'
      : type === 'warning'
        ? 'fas fa-exclamation-triangle'
        : 'fas fa-check-circle';
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => toast.classList.remove('show'), 3600);
  }

  registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      });
    }
  }

  setupPWAInstall() {
    const btn = document.getElementById('installAppBtn');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredPrompt = e;
      btn?.classList.remove('hidden');
    });
    btn?.addEventListener('click', async () => {
      if (!this.deferredPrompt) return;
      this.deferredPrompt.prompt();
      await this.deferredPrompt.userChoice;
      this.deferredPrompt = null;
      btn.classList.add('hidden');
    });
    window.addEventListener('appinstalled', () => {
      btn?.classList.add('hidden');
      this.showToast('SWARG app installed!', 'success');
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  new SwargEncryptionApp();
});
