// UI Controller: manages title screen, minimal in-flight HUD, Gear/Routes/Controls/Settings drawers,
// landing stamp, and white-out crash veil.
import { GEAR_ITEMS, ROUTES } from '../config.js';
import { isGearUnlocked, persistSave } from '../storage.js';

export class UIController {
  constructor(save, callbacks) {
    this.save = save;
    this.cb = callbacks;

    this.titleScreen = document.getElementById('title-screen');
    this.titleBestVal = document.getElementById('title-best-val');
    this.hud = document.getElementById('hud');
    this.hudAlt = document.getElementById('hud-alt');
    this.hudAltVal = document.getElementById('hud-alt-val');
    this.hudTelemetry = document.getElementById('hud-telemetry');
    this.hudAltBar = document.getElementById('hud-alt-bar');
    this.hudMonAlt = document.getElementById('hud-mon-alt');
    this.hudMonVs = document.getElementById('hud-mon-vs');
    this.hudMonSpd = document.getElementById('hud-mon-spd');
    this.hudMonMode = document.getElementById('hud-mon-mode');
    this.hudMonLz = document.getElementById('hud-mon-lz');
    this.hudPrompt = document.getElementById('hud-prompt');
    this.hudSlow = document.getElementById('hud-slow');
    this.pauseScreen = document.getElementById('pause-screen');
    this.pauseRouteTag = document.getElementById('pause-route-tag');
    this.landingBanner = document.getElementById('landing-banner');
    this.landingHeight = document.getElementById('landing-height');
    this.landingSub = document.getElementById('landing-sub');
    this.landingRoute = document.getElementById('landing-route');
    this.whiteFlash = document.getElementById('white-flash');
    this.bootLoader = document.getElementById('boot-loader');
    this.bootStatus = document.getElementById('boot-status');

    this.modalGear = document.getElementById('modal-gear');
    this.modalRoutes = document.getElementById('modal-routes');
    this.modalControls = document.getElementById('modal-controls');
    this.modalSettings = document.getElementById('modal-settings');
    this.gearList = document.getElementById('gear-list');
    this.routesList = document.getElementById('routes-list');

    this.optReduced = document.getElementById('opt-reduced-motion');
    this.optInvert = document.getElementById('opt-invert-pitch');
    this.optSlowMo = document.getElementById('opt-slow-mo');
    this.optQuality = document.getElementById('opt-quality');
    this.optVolume = document.getElementById('opt-volume');

    this._bindEvents();
    this.syncSettingsUI();
    this.refreshTitleBest();
  }

  setBootStatus(msg) {
    if (this.bootStatus) this.bootStatus.textContent = msg;
  }

  hideBootLoader() {
    if (!this.bootLoader) return;
    this.bootLoader.classList.add('fade-out');
    setTimeout(() => this.bootLoader?.classList.add('hidden'), 380);
  }

  _bindEvents() {
    document.getElementById('btn-play')?.addEventListener('click', () => this.cb.onPlay?.(0));
    document.getElementById('btn-pause')?.addEventListener('click', () => this.cb.onTogglePause?.());
    document.getElementById('btn-resume')?.addEventListener('click', () => this.cb.onTogglePause?.());
    document.getElementById('btn-restart-route')?.addEventListener('click', () => this.cb.onRestartRoute?.());
    document.getElementById('btn-back-title')?.addEventListener('click', () => this.cb.onBackTitle?.());
    document.getElementById('btn-pause-settings')?.addEventListener('click', () => this.openModal(this.modalSettings));

    document.getElementById('btn-open-gear')?.addEventListener('click', () => {
      this.renderGearList();
      this.openModal(this.modalGear);
    });
    document.getElementById('btn-open-routes')?.addEventListener('click', () => {
      this.renderRoutesList();
      this.openModal(this.modalRoutes);
    });
    document.getElementById('btn-open-controls')?.addEventListener('click', () => this.openModal(this.modalControls));
    document.getElementById('btn-open-settings')?.addEventListener('click', () => {
      this.syncSettingsUI();
      this.openModal(this.modalSettings);
    });

    document.querySelectorAll('.modal-close').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.close;
        document.getElementById(id)?.classList.add('hidden');
      });
    });

    // Click outside card to close
    [this.modalGear, this.modalRoutes, this.modalControls, this.modalSettings].forEach((m) => {
      m?.addEventListener('click', (e) => {
        if (e.target === m) m.classList.add('hidden');
      });
    });

    // Settings bindings
    this.optReduced?.addEventListener('change', () => {
      this.save.settings.reducedMotion = this.optReduced.checked;
      persistSave(this.save);
      this.cb.onSettingsChanged?.();
    });
    this.optInvert?.addEventListener('change', () => {
      this.save.settings.invertPitch = this.optInvert.checked;
      persistSave(this.save);
    });
    this.optSlowMo?.addEventListener('change', () => {
      this.cb.onSetQuarterSpeed?.(this.optSlowMo.checked);
    });
    this.optQuality?.addEventListener('change', () => {
      this.save.settings.quality = this.optQuality.value;
      persistSave(this.save);
      this.cb.onSettingsChanged?.();
    });
    this.optVolume?.addEventListener('input', () => {
      this.save.settings.volume = parseFloat(this.optVolume.value);
      persistSave(this.save);
      this.cb.onSettingsChanged?.();
    });
  }

  openModal(el) {
    [this.modalGear, this.modalRoutes, this.modalControls, this.modalSettings].forEach((m) => {
      if (m && m !== el) m.classList.add('hidden');
    });
    el?.classList.remove('hidden');
  }

  closeAllModals() {
    [this.modalGear, this.modalRoutes, this.modalControls, this.modalSettings].forEach((m) => m?.classList.add('hidden'));
  }

  hasOpenModal() {
    return [this.modalGear, this.modalRoutes, this.modalControls, this.modalSettings].some(
      (m) => m && !m.classList.contains('hidden')
    );
  }

  syncSettingsUI() {
    if (this.optReduced) this.optReduced.checked = Boolean(this.save.settings.reducedMotion);
    if (this.optInvert) this.optInvert.checked = Boolean(this.save.settings.invertPitch);
    if (this.optQuality) this.optQuality.value = this.save.settings.quality || 'high';
    if (this.optVolume) this.optVolume.value = String(this.save.settings.volume ?? 0.75);
  }

  setQuarterSpeedBadge(active) {
    if (this.optSlowMo) this.optSlowMo.checked = active;
    this.hudSlow?.classList.toggle('hidden', !active);
  }

  refreshTitleBest() {
    if (!this.titleBestVal) return;
    this.titleBestVal.textContent = typeof this.save.bestOpening === 'number'
      ? `${this.save.bestOpening} m`
      : '— m';
  }

  renderGearList() {
    if (!this.gearList) return;
    this.gearList.innerHTML = '';
    for (const item of GEAR_ITEMS) {
      const unlocked = isGearUnlocked(this.save, item.id);
      const equipped = this.save.equippedGear === item.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `gear-item${unlocked ? '' : ' locked'}${equipped ? ' equipped' : ''}`;
      btn.innerHTML = `
        <div class="gear-swatch">
          <span style="background:${item.suit}"></span>
          <span style="background:${item.panel}"></span>
          <span style="background:${item.trim}"></span>
          <span style="background:${item.visor}"></span>
        </div>
        <div class="gear-name">${item.name}${equipped ? ' · ON' : ''}</div>
        <div class="gear-req">${unlocked ? 'Unlocked' : item.unlockText}</div>
      `;
      if (unlocked) {
        btn.addEventListener('click', () => {
          this.save.equippedGear = item.id;
          persistSave(this.save);
          this.cb.onGearChanged?.(item);
          this.renderGearList();
        });
      }
      this.gearList.appendChild(btn);
    }
  }

  renderRoutesList() {
    if (!this.routesList) return;
    this.routesList.innerHTML = '';
    ROUTES.forEach((r, idx) => {
      const best = this.save.bestByRoute[r.id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'route-card';
      btn.innerHTML = `
        <div class="route-idx">${r.code} / ${r.name}</div>
        <div class="route-title">${r.fullName}</div>
        <div class="route-desc">${r.desc}</div>
        <div class="route-best">Best opening: ${typeof best === 'number' ? `${best} m` : '— m'}</div>
      `;
      btn.addEventListener('click', () => {
        this.closeAllModals();
        this.cb.onPlay?.(idx);
      });
      this.routesList.appendChild(btn);
    });
  }

  setMode(mode, routeMeta = null) {
    this.titleScreen?.classList.toggle('hidden', mode !== 'title');
    this.hud?.classList.toggle('hidden', mode === 'title');
    this.pauseScreen?.classList.toggle('hidden', mode !== 'paused');
    if (routeMeta && this.pauseRouteTag) {
      this.pauseRouteTag.textContent = `${routeMeta.code} / ${routeMeta.name}`;
    }
    if (mode !== 'landing') {
      this.landingBanner?.classList.add('hidden');
    }
    if (mode === 'title') {
      this.refreshTitleBest();
      this.hudAlt?.classList.add('hidden');
      this.hudTelemetry?.classList.add('hidden');
      this.hudPrompt?.classList.add('hidden');
    }
  }

  // Big altitude number appears AFTER pack catch; side telemetry monitor stays live in ALL flight states!
  updateHud(agl, showAlt, promptText = '', telemetry = null) {
    this.hudAlt?.classList.toggle('hidden', !showAlt);
    const rounded = Math.max(0, Math.round(agl));
    if (showAlt && this.hudAltVal) {
      this.hudAltVal.textContent = String(rounded);
      this.hudAlt?.classList.toggle('low-warn', rounded < 90);
    }

    const showTel = Boolean(telemetry && telemetry.visible);
    this.hudTelemetry?.classList.toggle('hidden', !showTel);
    if (showTel) {
      const vs = telemetry.verticalSpeed ?? 0;
      const hs = telemetry.horizontalSpeed ?? 0;
      const exitAlt = telemetry.exitAlt || 900;
      const pct = Math.max(0, Math.min(1, agl / exitAlt)) * 100;
      if (this.hudAltBar) this.hudAltBar.style.height = `${pct.toFixed(1)}%`;
      if (this.hudMonAlt) this.hudMonAlt.textContent = `${rounded} m`;
      if (this.hudMonVs) this.hudMonVs.textContent = `${vs <= -0.1 ? '↓' : vs >= 0.1 ? '↑' : '→'} ${Math.abs(vs).toFixed(1)} m/s`;
      if (this.hudMonSpd) this.hudMonSpd.textContent = `${Math.round(hs * 3.6)} km/h`;
      if (this.hudMonMode) this.hudMonMode.textContent = telemetry.postureLabel || 'GLIDE';
      if (this.hudMonLz) {
        this.hudMonLz.textContent = typeof telemetry.lzDist === 'number'
          ? `LZ ${Math.round(telemetry.lzDist)} m`
          : 'LZ —';
      }
      this.hudTelemetry?.classList.toggle('is-diving', vs < -35);
      this.hudTelemetry?.classList.toggle('is-low', rounded < 90);
    }

    if (promptText && this.hudPrompt) {
      this.hudPrompt.textContent = promptText;
      this.hudPrompt.classList.remove('hidden');
    } else {
      this.hudPrompt?.classList.add('hidden');
    }
  }

  showLandingStamp(heightM, isNewBest, routeMeta, landingInfo = null) {
    this.landingHeight.textContent = `${heightM} m`;
    if (landingInfo?.noChuteStunt && landingInfo.cushionType === 'net') {
      this.landingSub.textContent = 'NO-CHUTE NET CATCH!';
    } else if (landingInfo?.noChuteStunt && landingInfo.cushionType === 'airbag') {
      this.landingSub.textContent = 'NO-CHUTE AIRBAG STUNT!';
    } else if (landingInfo?.cushionType === 'net') {
      this.landingSub.textContent = landingInfo.zone?.name && landingInfo.surface === 'temp_lz'
        ? `NET · ${landingInfo.zone.name.toUpperCase()}`
        : 'SOFT NET DECELERATION';
    } else if (landingInfo?.cushionType === 'airbag') {
      this.landingSub.textContent = landingInfo.zone?.name && landingInfo.surface === 'temp_lz'
        ? `AIRBAG · ${landingInfo.zone.name.toUpperCase()}`
        : 'SOFT AIRBAG LANDING';
    } else if (landingInfo?.surface === 'temp_lz' && landingInfo.zone?.name) {
      this.landingSub.textContent = `TEMP LZ · ${landingInfo.zone.name.toUpperCase()}`;
    } else if (landingInfo?.flared) {
      this.landingSub.textContent = isNewBest ? 'NEW RECORD · BUTTER FLARE' : 'SOFT FLARE LANDING';
    } else {
      this.landingSub.textContent = isNewBest ? 'NEW RECORD · LOW OPENING' : 'LANDED';
    }
    this.landingRoute.textContent = `${routeMeta.code} / ${routeMeta.fullName}`;
    this.landingBanner?.classList.remove('hidden');
    this.refreshTitleBest();
  }

  setFlash(alpha) {
    if (this.whiteFlash) {
      this.whiteFlash.style.opacity = String(Math.max(0, Math.min(1, alpha)));
    }
  }
}
