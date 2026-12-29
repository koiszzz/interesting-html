// NO CHUTE — Main Game Loop & State Machine
// Fixed 60 Hz Jolt WASM physics with render interpolation, seamless single-take camera,
// 6 chained routes, quarter-speed inspection mode, and zero external requests.
import * as THREE from 'three';
import { FIXED_DT, MAX_FRAME_DT, PHYSICS, ROUTES } from './config.js';
import { getEquippedGear, loadSave, recordLanding } from './storage.js';
import { InputManager } from './input.js';
import { JoltWorld } from './physics/jolt-world.js';
import { FlightSim } from './sim/flight.js';
import { PackSim } from './sim/pack-sim.js';
import { CatchSequence } from './sim/catch-seq.js';
import { LandingSequence } from './sim/landing-seq.js';
import { PilotRig } from './entities/pilot-rig.js';
import { PackView } from './entities/pack-view.js';
import { Canopy } from './entities/canopy.js';
import { ExitPlane, PickupPlane } from './entities/plane.js';
import { loadHeroAssets, loadRouteAssets } from './assets/asset-loader.js';
import { createTextureCache } from './gfx/textures.js';
import { GameRenderer } from './gfx/renderer.js';
import { ChaseCamera } from './gfx/camera.js';
import { PostProcessor } from './gfx/post.js';
import { SkySystem } from './gfx/sky.js';
import { WeatherSystem } from './gfx/weather.js';
import { RouteManager } from './world/route-manager.js';
import { SoundEngine } from './audio/sound-engine.js';
import { UIController } from './ui/ui-controller.js';

const STATE = {
  TITLE_LIVE: 'title',
  DOOR_EXIT: 'door',
  CHASE_FLIGHT: 'chase',
  CATCH_SLOWMO: 'catch',
  POST_CATCH: 'post_catch',
  CANOPY_FLIGHT: 'canopy',
  LANDING_RUN: 'landing',
  HOOK_PICKUP: 'pickup',
  CRASH_FLASH: 'crash',
};

class NoChuteGame {
  constructor() {
    this.save = loadSave();
    this.routeIndex = 0;
    this.state = STATE.TITLE_LIVE;
    this.paused = false;
    this.quarterSpeed = false;
    this.stateTimer = 0;
    this.elapsedTime = 0;
    this.accumulator = 0;
    this.lastFrameMs = performance.now();
    this.flashAlpha = 0;
    this.fps = 60;
    this.frameTimeMs = 16.6;
    this._frameCount = 0;
    this._fpsTimer = 0;
    this._interpPos = new THREE.Vector3();
    this._interpQuat = new THREE.Quaternion();
    this._packInterpPos = new THREE.Vector3();
    this._packInterpQuat = new THREE.Quaternion();
    this._envPos = new THREE.Vector3();
    this._harnessWorld = new THREE.Vector3();
    this._colTestActive = false;
    this._colTestTimer = 0;
    this._diveTestActive = false;
    this._diveTestTimer = 0;
    this._diveAltStart = 0;
    this._steerTestActive = false;
    this._steerTestTimer = 0;
    this._steerMaxNdcX = 0;
    this._steerMaxNdcY = 0;
    this._steerLostFrames = 0;
    this._tmpProj = new THREE.Vector3();
    this._routeLoadToken = 0;
    this._loadingRoute = false;

    this.input = new InputManager();
    this.audio = new SoundEngine();
    this.audio.setVolume(this.save.settings.volume);
    this.ui = new UIController(this.save, {
      onPlay: (idx) => this.startRoute(idx),
      onTogglePause: () => this.togglePause(),
      onRestartRoute: () => this.startRoute(this.routeIndex),
      onBackTitle: () => this.goTitle(),
      onGearChanged: (gear) => this.pilotRig?.applyGear(gear),
      onSettingsChanged: () => this.applySettings(),
      onSetQuarterSpeed: (on) => this.setQuarterSpeed(on),
    });

    this.input.onFirstGesture = () => this.audio.unlock();
    this.input.onPauseToggle = () => {
      if (this.ui.hasOpenModal()) {
        this.ui.closeAllModals();
        return;
      }
      if (this.state !== STATE.TITLE_LIVE) this.togglePause();
    };
    this.input.onSlowMoToggle = () => this.setQuarterSpeed(!this.quarterSpeed);

    this.canvas = document.getElementById('game-canvas');
    this.gfx = new GameRenderer(this.canvas, this.save.settings.quality);
    this.cameraRig = new ChaseCamera(this.gfx.camera);
    this.post = new PostProcessor(this.gfx.renderer, this.gfx.scene, this.gfx.camera, this.save.settings.quality);
    this.sky = new SkySystem(this.gfx.scene);
    this.weather = new WeatherSystem(this.gfx.scene, this.save.settings.quality);
    this.textures = createTextureCache();
    this.jolt = new JoltWorld();
    this.routeMgr = new RouteManager(this.gfx.scene, this.jolt, this.textures);
    this.catchSeq = new CatchSequence();
    this.landingSeq = new LandingSequence(this.gfx.scene);

    window.addEventListener('resize', () => {
      this.gfx.resize();
      this.post.resize();
    });

    this._exposeDebug();
  }

  async boot() {
    try {
      await this.jolt.init((msg) => this.ui.setBootStatus(msg));
      const heroAssets = await loadHeroAssets((msg) => this.ui.setBootStatus(msg));
      this.ui.setBootStatus('Building pilot & routes…');

      this.flight = new FlightSim(this.jolt);
      this.packSim = new PackSim(this.jolt);
      this.routeMgr.setLandingGear(heroAssets.landingGear);
      this.pilotRig = new PilotRig(getEquippedGear(this.save), heroAssets.pilot);
      this.gfx.scene.add(this.pilotRig.root);
      this.packView = new PackView(this.gfx.scene, heroAssets.pack);
      this.canopy = new Canopy(this.gfx.scene, heroAssets.canopy);
      this.exitPlane = new ExitPlane(this.gfx.scene, heroAssets.exitPlane);
      this.pickupPlane = new PickupPlane(this.gfx.scene, heroAssets.pickupPlane);

      // Optional URL query inspection hook (?route=0..5&pose=door|chase|catch|canopy|landing|pickup)
      const qp = new URLSearchParams(window.location.search);
      const qRoute = qp.has('route') ? parseInt(qp.get('route'), 10) : null;
      const qPose = qp.get('pose');
      const initialRoute = Number.isFinite(qRoute) ? qRoute : 0;

      await this.loadRouteWorld(initialRoute, !qPose);

      if (qPose && window.__NO_CHUTE_DEBUG__) {
        await window.__NO_CHUTE_DEBUG__.jumpToPose(qPose, null);
      }

      this.ui.hideBootLoader();

      this.lastFrameMs = performance.now();
      requestAnimationFrame((t) => this._loop(t));
    } catch (err) {
      console.error('NO CHUTE boot failed:', err);
      this.ui.setBootStatus(`Failed to start: ${err.message}`);
    }
  }

  applySettings() {
    this.gfx.applyQuality(this.save.settings.quality);
    this.post.applyQuality(this.save.settings.quality);
    this.weather.applyQuality(this.save.settings.quality);
    this.audio.setVolume(this.save.settings.volume);
  }

  setQuarterSpeed(enabled) {
    this.quarterSpeed = Boolean(enabled);
    this.ui.setQuarterSpeedBadge(this.quarterSpeed);
  }

  togglePause() {
    if (this.state === STATE.TITLE_LIVE) return;
    this.paused = !this.paused;
    this.ui.setMode(this.paused ? 'paused' : 'playing', ROUTES[this.routeIndex]);
    if (this.paused) this.input.setTouchMode(false);
    if (!this.paused) this.lastFrameMs = performance.now();
  }

  async loadRouteWorld(idx, isTitle = false) {
    this.routeIndex = ((idx % ROUTES.length) + ROUTES.length) % ROUTES.length;
    const meta = ROUTES[this.routeIndex];
    const token = ++this._routeLoadToken;
    this._loadingRoute = true;

    const routeAssets = await loadRouteAssets(meta.id, (msg) => {
      if (this.ui && this.state === STATE.TITLE_LIVE) this.ui.setBootStatus(msg);
    });
    if (token !== this._routeLoadToken) return false;
    this._loadingRoute = false;

    this.route = this.routeMgr.load(meta.id, this.save.settings.quality, routeAssets);
    this.gfx.applyRouteLighting(meta);
    this.sky.applyRoute(meta.id);
    this.weather.applyRoute(meta.id);
    this.landingSeq.clearMarks();
    this.canopy.reset();
    this.pickupPlane.hide();
    this.catchSeq.reset();
    this.packView.detachToScene();

    const sp = this.route.spawnPos;
    this.flight.reset(sp, this.route.spawnYaw, new THREE.Vector3(0, -10, -28));
    this.packSim.reset(
      new THREE.Vector3(sp.x + 1.15, sp.y - 1.2, sp.z - 6.8),
      new THREE.Vector3(0.4, -7.2, -24.5)
    );
    this.packView.resetRibbon(this.packSim.pos);

    // Refresh global PMREM IBL & crisp mirrored helmet visor cubemap for current route
    this._envPos.copy(sp);
    const { envMap, visorCubeMap } = this.sky.captureEnvMap(this.gfx.renderer, this._envPos);
    this.gfx.applyEnvironment(envMap, meta.id);
    this.pilotRig.setEnvMap(visorCubeMap);

    if (isTitle) {
      this.state = STATE.TITLE_LIVE;
      this.exitPlane.hide();
      this.pilotRig.snapPose(false);
      this.ui.setMode('title', meta);
      this.cameraRig.snap(
        new THREE.Vector3(sp.x + 1.1, sp.y + 2.0, sp.z + 5.2),
        new THREE.Vector3(sp.x + 0.6, sp.y - 4.0, sp.z - 16),
        60
      );
      this.weather.resetCameraVelocity(this.gfx.camera.position, this.flight.vel);
    }
    return true;
  }

  async startRoute(idx) {
    this.audio.unlock();
    this.ui.closeAllModals();
    this.paused = false;
    this.stateTimer = 0;
    this.flashAlpha = 0;
    this.ui.setFlash(0);

    const loaded = await this.loadRouteWorld(idx, false);
    if (!loaded) return;
    const meta = ROUTES[this.routeIndex];
    const sp = this.route.spawnPos;

    // Frame pilot standing at the open cargo plane ramp door with red pack slipping out!
    this.state = STATE.DOOR_EXIT;
    this.exitPlane.place(new THREE.Vector3(sp.x, sp.y - 1.0, sp.z + 1.6), this.route.spawnYaw);
    this.flight.setKinematicPose(new THREE.Vector3(sp.x, sp.y + 0.05, sp.z - 0.1), this.route.spawnYaw, 0, 0);
    this.packSim.reset(
      new THREE.Vector3(sp.x + 0.95, sp.y + 0.65, sp.z - 2.3),
      new THREE.Vector3(0.45, -2.1, -6.5)
    );
    this.packView.resetRibbon(this.packSim.pos);
    this.cameraRig.snap(
      new THREE.Vector3(sp.x + 0.25, sp.y + 1.8, sp.z + 3.85),
      new THREE.Vector3(sp.x + 0.5, sp.y + 0.45, sp.z - 2.8),
      64
    );
    this.weather.resetCameraVelocity(this.gfx.camera.position, this.flight.vel);

    this.ui.setMode('playing', meta);
    this.audio.startMusic();
  }

  goTitle() {
    this.paused = false;
    this.audio.stopMusicInstant();
    this.ui.closeAllModals();
    this.loadRouteWorld(this.routeIndex, true);
  }

  _triggerCrash(reason = 'ground') {
    if (this.state === STATE.CRASH_FLASH) return;
    if (this._colTestActive) {
      this._colTestActive = false;
      this.canvas.dataset.colTest = `PASS:${reason}`;
    }
    this.state = STATE.CRASH_FLASH;
    this.stateTimer = 0;
    this.cameraRig.addShake(0.45);
    this.audio.stopMusicInstant();
    this.crashReason = reason;
  }

  _loop(nowMs) {
    requestAnimationFrame((t) => this._loop(t));
    const rawDt = Math.min(MAX_FRAME_DT, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    this.frameTimeMs = rawDt * 1000;
    this._frameCount += 1;
    this._fpsTimer += rawDt;
    if (this._fpsTimer >= 0.5) {
      this.fps = Math.round(this._frameCount / this._fpsTimer);
      this._frameCount = 0;
      this._fpsTimer = 0;
    }

    if (this.paused || this._loadingRoute || !this.route) {
      this.gfx.renderer.render(this.gfx.scene, this.gfx.camera);
      return;
    }

    const userScale = this.quarterSpeed ? 0.25 : 1.0;
    const catchScale = this.state === STATE.CATCH_SLOWMO ? this.catchSeq.timeScale : 1.0;
    const simDt = rawDt * userScale * catchScale;
    this.elapsedTime += simDt;
    this.stateTimer += rawDt * userScale;

    const inputAxes = this.input.sample(this.save.settings.invertPitch);
    if (this._diveTestActive) {
      inputAxes.bank = 0;
      inputAxes.pitch = 1.0;
    } else if (this._steerTestActive) {
      const st = this._steerTestTimer;
      if (st < 0.75) { inputAxes.bank = 1.0; inputAxes.pitch = 0.8; }
      else if (st < 1.50) { inputAxes.bank = -1.0; inputAxes.pitch = 1.0; }
      else if (st < 2.25) { inputAxes.bank = 0.0; inputAxes.pitch = 0.0; }
      else { inputAxes.bank = 1.0; inputAxes.pitch = -1.0; }
    }
    const meta = ROUTES[this.routeIndex];
    const hasPack = this.catchSeq.done || this.state === STATE.POST_CATCH || this.state === STATE.CANOPY_FLIGHT || this.state === STATE.LANDING_RUN || this.state === STATE.HOOK_PICKUP;

    // ------------------------------------------------------------------
    // State updates & fixed 60 Hz Jolt stepping
    // ------------------------------------------------------------------
    let reachTargetWorld = null;
    let reachWeight = 0;
    let handCurl = 0.2;
    let pilotMode = 'wingsuit';
    let doorLeapPhase = 0;
    let promptText = '';
    let routeFx = { sprayVeil: 0, rain: 0, lightning: 0, inWaterMute: false };

    if (this.state === STATE.TITLE_LIVE) {
      // Living ambient wingsuit flight high & clear behind the title screen!
      const sp = this.route.spawnPos;
      const t = this.elapsedTime;
      const px = sp.x + 8 + Math.sin(t * 0.45) * 6;
      const py = sp.y - 160 + Math.sin(t * 0.3) * 10;
      const pz = sp.z - 160 + Math.cos(t * 0.25) * 20;
      this.flight.setKinematicPose(new THREE.Vector3(px, py, pz), Math.sin(t * 0.45) * 0.12, -0.34, Math.sin(t * 0.45) * 0.18);
      this.packSim.setKinematicTransform(
        new THREE.Vector3(px + 2.4 + Math.sin(t * 0.9) * 0.6, py - 0.8 + Math.cos(t * 0.7) * 0.4, pz - 7.5),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(t * 0.6, t * 1.1, t * 0.4))
      );
      this.packView.update(simDt, this.packSim.pos, this.packSim.quat, new THREE.Vector3(0, -10, -28), false, 1);
      routeFx = this.route.update(simDt, this.elapsedTime, this.flight.pos, null, null, false, null);
      this.input.setTouchMode(false);
    } else if (this.state === STATE.DOOR_EXIT) {
      pilotMode = 'door';
      const sp = this.route.spawnPos;
      // 0.00-0.85s crouch & reach on ramp -> 0.85-1.75s parabolic ballistic leap & wingsuit pitch-over!
      if (this.stateTimer > 0.85) {
        doorLeapPhase = Math.min(1, (this.stateTimer - 0.85) / 0.90);
        const u = doorLeapPhase;
        this.flight.setKinematicPose(
          new THREE.Vector3(sp.x, sp.y + 0.05 + 0.8 * Math.sin(u * Math.PI * 0.72) - 3.6 * u * u, sp.z - 0.1 - 5.7 * u),
          this.route.spawnYaw,
          0,
          0
        );
      } else {
        doorLeapPhase = 0;
      }

      this.packSim.step(simDt, this.flight.pos, this.flight.vel, this.route, true);
      this.jolt.step(FIXED_DT);
      this.packSim.syncFromJolt();
      this.packView.update(simDt, this.packSim.pos, this.packSim.quat, this.packSim.vel, false, 1);

      if (this.stateTimer < 1.15) {
        reachTargetWorld = this.packView.getGrabAnchorWorld();
        reachWeight = Math.min(0.85, this.stateTimer * 0.9);
      }

      if (this.stateTimer >= 1.75) {
        this.state = STATE.CHASE_FLIGHT;
        this.stateTimer = 0;
        this.flight.reset(
          this.flight.pos.clone(),
          this.route.spawnYaw,
          new THREE.Vector3(0, -11, -30)
        );
        this.packSim.reset(
          new THREE.Vector3(sp.x + 1.4, sp.y - 3.6, sp.z - 18),
          new THREE.Vector3(0.4, -10, -29)
        );
        this.packView.resetRibbon(this.packSim.pos);
        this.exitPlane.hide();
      }
      this.input.setTouchMode(false);
    } else if (this.state === STATE.CHASE_FLIGHT || this.state === STATE.POST_CATCH || this.state === STATE.CANOPY_FLIGHT) {
      if (this._colTestActive) {
        this._colTestTimer += simDt;
        this.canvas.dataset.colTime = this._colTestTimer.toFixed(2);
        this.canvas.dataset.colPos = `${this.flight.pos.x.toFixed(1)},${this.flight.pos.y.toFixed(1)},${this.flight.pos.z.toFixed(1)}`;
        if (this._colTestTimer > 1.8) {
          this._colTestActive = false;
          this.canvas.dataset.colTest = 'FAIL';
        }
      }
      if (this._diveTestActive) {
        this._diveTestTimer += simDt;
        this.canvas.dataset.diveSink = this.flight.verticalSpeed.toFixed(1);
        this.canvas.dataset.diveHspeed = this.flight.horizontalSpeed.toFixed(1);
        this.canvas.dataset.divePitch = THREE.MathUtils.radToDeg(this.flight.pitch).toFixed(1);
        this.canvas.dataset.altStart = String(Math.round(this._diveAltStart));
        this.canvas.dataset.altNow = String(Math.round(this.flight.agl));
        if (this._diveTestTimer >= 2.2) {
          const ok = this.flight.verticalSpeed <= -62 && this.flight.horizontalSpeed <= 11 && this.flight.pitch <= -1.28;
          this.canvas.dataset.diveTest = ok ? 'PASS' : 'FAIL';
          this._diveTestActive = false;
        }
      }
      if (this._steerTestActive) {
        this._steerTestTimer += simDt;
      }
      this.accumulator += simDt;
      while (this.accumulator >= FIXED_DT) {
        this.accumulator -= FIXED_DT;
        if (this.state === STATE.CANOPY_FLIGHT) {
          const cRes = this.flight.stepCanopy(FIXED_DT, inputAxes, this.route);
          if (cRes?.event === 'crash') {
            this._triggerCrash(cRes.reason);
            break;
          } else if (cRes?.event === 'glancing') {
            this.cameraRig.addShake(0.28);
          }
        } else {
          const res = this.flight.stepWingsuit(FIXED_DT, inputAxes, this.route, hasPack);
          if (res?.event === 'crash') {
            this._triggerCrash(res.reason);
            break;
          } else if (res?.event === 'glancing') {
            this.cameraRig.addShake(0.28);
          }
        }
        if (this.state === STATE.CHASE_FLIGHT && !this._colTestActive && !this._diveTestActive && !this._steerTestActive) {
          const packRes = this.packSim.step(FIXED_DT, this.flight.pos, this.flight.vel, this.route, false);
          if (packRes.missed) this._triggerCrash(packRes.reason || 'missed_pack');
        }
        this.jolt.step(FIXED_DT);
        if (this.state === STATE.CHASE_FLIGHT && !this._colTestActive && !this._diveTestActive && !this._steerTestActive) this.packSim.syncFromJolt();
        const td = this.flight.syncFromJolt(this.route);
        if (td.touchdown === 'crash') {
          this._triggerCrash(td.reason);
          break;
        } else if (td.touchdown === 'landed') {
          this.state = STATE.LANDING_RUN;
          this.stateTimer = 0;
          const groundY = td.zone ? td.zone.y : this.flight.groundY;
          this.landingSeq.start(this.flight.pos, this.flight.yaw, groundY, Math.hypot(this.flight.vel.x, this.flight.vel.z), {
            zone: td.zone,
            flared: td.flared,
            surface: td.surface,
            cushionType: td.cushionType,
            gearRef: td.zone?.gearRef || null,
          });
          this.canopy.startCrumple(groundY, this.flight.pos, this.flight.yaw);
          const openingH = this.flight.openingHeightM || (td.noChuteStunt ? 0 : 35);
          const rec = recordLanding(this.save, meta.id, openingH);
          this.ui.showLandingStamp(rec.height, rec.isNewBest, meta, td);
          break;
        }
      }

      // Input-buffered actions (120 ms window!)
      if (this.input.consumeBuffered('roll', nowMs) && !this.flight.canopyOpen) {
        this.flight.triggerRoll(inputAxes.bank >= 0 ? 1 : -1);
      }

      const packDist = this.packSim.pos.distanceTo(this.flight.pos);
      if (this.state === STATE.CHASE_FLIGHT && !this._colTestActive && !this._diveTestActive && !this._steerTestActive) {
        if (packDist < PHYSICS.CATCH_RADIUS + 2.0) {
          promptText = 'B · GRAB';
        }
        if ((this.input.consumeBuffered('reach', nowMs) && packDist <= PHYSICS.CATCH_RADIUS) || packDist <= PHYSICS.ASSIST_GRAB_RADIUS) {
          this.state = STATE.CATCH_SLOWMO;
          this.stateTimer = 0;
          this.catchSeq.start(this.flight.pos, this.packSim.pos);
          this.packSim.caught = true;
          this.packSim.attached = true;
        }
      } else if (this.state === STATE.POST_CATCH) {
        if (this.flight.agl < 180) promptText = 'E · PULL';
        if (this.input.consumeBuffered('open', nowMs)) {
          if (this.flight.triggerCanopy()) {
            this.state = STATE.CANOPY_FLIGHT;
            this.stateTimer = 0;
            this.audio.playCanopyChord();
            this.cameraRig.addShake(0.24);
          }
        }
      } else if (this.state === STATE.CANOPY_FLIGHT) {
        if (this.flight.agl < 22) {
          promptText = 'W · FLARE · S · DROP';
        } else if (this.route?.getNearestLandingZone) {
          const near = this.route.getNearestLandingZone(this.flight.pos);
          if (near && near.dist < 280) {
            promptText = `${near.zone.kind === 'temp' ? 'TEMP LZ' : 'LZ'} · ${Math.round(near.dist)} m`;
          }
        }
      }

      pilotMode = this.state === STATE.CANOPY_FLIGHT ? 'canopy' : 'wingsuit';
      this.packView.update(simDt, this.packSim.pos, this.packSim.quat, this.packSim.vel, hasPack, meta.id === 'storm' ? 1.5 + routeFx.lightning * 2 : 1);
      this.canopy.update(
        simDt,
        this.flight.pos,
        this.flight.yaw,
        this.flight.swayAngle,
        this.flight.canopyDeploy,
        meta.id === 'city' ? 0.35 : 1.0,
        this.flight.canopyFlare,
        this.flight.bank
      );
      routeFx = this.route.update(
        simDt,
        this.elapsedTime,
        this.flight.pos,
        this.state === STATE.CANOPY_FLIGHT ? this.canopy.root.position : null,
        null,
        false,
        null
      );

      this.input.setTouchMode(
        true,
        this.state === STATE.POST_CATCH ? 'pull' : 'grab',
        this.state === STATE.CHASE_FLIGHT ? packDist <= PHYSICS.CATCH_RADIUS : this.state === STATE.POST_CATCH
      );
    } else if (this.state === STATE.CATCH_SLOWMO) {
      // Advance pilot position FIRST and sync rig matrix before catchSeq.step so there is ZERO 1-frame lag!
      this.flight.prevPos.copy(this.flight.pos);
      this.flight.pos.addScaledVector(this.flight.vel, simDt);
      this.flight.agl = Math.max(25, this.flight.pos.y - this.flight.groundY);
      this.pilotRig.root.position.copy(this.flight.pos);
      this.pilotRig.root.quaternion.copy(this.flight.quat);
      this.pilotRig.root.updateMatrixWorld(true);

      const catchRes = this.catchSeq.step(rawDt * userScale, this.pilotRig, this.packView, this.audio);
      reachTargetWorld = catchRes.reachTargetWorld;
      reachWeight = catchRes.reachWeight;
      handCurl = catchRes.handCurl;

      this.packView.update(simDt, this.packView.root.position, this.packView.root.quaternion, this.flight.vel, false, 1);

      if (catchRes.finished) {
        this.state = STATE.POST_CATCH;
        this.stateTimer = 0;
        this.packSim.attached = true;
      }
      routeFx = this.route.update(simDt, this.elapsedTime, this.flight.pos, null, null, false, null);
      this.input.setTouchMode(false);
    } else if (this.state === STATE.LANDING_RUN) {
      pilotMode = 'landing';
      const ls = this.landingSeq.step(simDt);
      this.flight.pos.copy(this.landingSeq.pos);
      this.flight.agl = 0;
      const liveSurfaceY = this.landingSeq.groundY - this.landingSeq.cushionCompression * this.landingSeq.maxDip;
      this.canopy.setSurfaceY(liveSurfaceY);
      this.packView.update(simDt, this.flight.pos, this.flight.quat, this.flight.vel, true, 1);
      this.canopy.update(simDt, this.flight.pos, this.flight.yaw, 0, 1, 1);
      const lastFoot = this.landingSeq.recentFootprints.length > 0
        ? new THREE.Vector3(
            this.landingSeq.recentFootprints[this.landingSeq.recentFootprints.length - 1].x,
            this.landingSeq.groundY,
            this.landingSeq.recentFootprints[this.landingSeq.recentFootprints.length - 1].z
          )
        : null;
      routeFx = this.route.update(simDt, this.elapsedTime, this.flight.pos, null, null, false, lastFoot);
      if (ls.finished) {
        this.state = STATE.HOOK_PICKUP;
        this.stateTimer = 0;
        this.pickupPlane.start(this.flight.pos, this.flight.yaw, { approachYaw: 0, minClimb: 20 });
      }
      this.input.setTouchMode(false);
    } else if (this.state === STATE.HOOK_PICKUP) {
      pilotMode = 'pickup';
      this.pilotRig.backPackMount.getWorldPosition(this._harnessWorld);
      const pk = this.pickupPlane.update(simDt, this.flight.pos, this._harnessWorld);
      this.packView.update(simDt, this.flight.pos, this.flight.quat, this.flight.vel, true, 1);
      this.canopy.update(simDt, this.flight.pos, this.flight.yaw, 0, 1, 1);
      routeFx = this.route.update(
        simDt,
        this.elapsedTime,
        this.flight.pos,
        null,
        this.pickupPlane.propwashPos,
        this.pickupPlane.propwashActive,
        null
      );
      if (pk.finished && !this._loadingRoute) {
        // Chain directly into the next route's cargo ramp door!
        this.startRoute((this.routeIndex + 1) % ROUTES.length);
      }
      this.input.setTouchMode(false);
    } else if (this.state === STATE.CRASH_FLASH) {
      pilotMode = 'ragdoll';
      this.accumulator += rawDt;
      while (this.accumulator >= FIXED_DT) {
        this.accumulator -= FIXED_DT;
        this.flight.stepWingsuit(FIXED_DT, inputAxes, this.route, hasPack);
        this.jolt.step(FIXED_DT);
      }
      // Crisp white screen and instant retry in < 0.7s (no blood!)
      this.flashAlpha = Math.min(1, Math.max(0, (this.stateTimer - 0.16) / 0.24));
      this.ui.setFlash(this.flashAlpha);
      if (this.stateTimer >= 0.65) {
        this.startRoute(this.routeIndex);
      }
      this.input.setTouchMode(false);
    }

    // ------------------------------------------------------------------
    // Visual Sync, Camera, Sky, Audio & Post-Processing
    // ------------------------------------------------------------------
    const alpha = Math.min(1, Math.max(0, this.accumulator / FIXED_DT));
    if (this.state === STATE.CHASE_FLIGHT || this.state === STATE.POST_CATCH || this.state === STATE.CANOPY_FLIGHT) {
      this._interpPos.lerpVectors(this.flight.prevPos, this.flight.pos, alpha);
      this._interpQuat.slerpQuaternions(this.flight.prevQuat, this.flight.quat, alpha);
    } else {
      this._interpPos.copy(this.flight.pos);
      this._interpQuat.copy(this.flight.quat);
    }

    this.pilotRig.update(simDt, {
      pos: this._interpPos,
      quat: this._interpQuat,
      speed: this.flight.speed,
      bank: this.flight.bank,
      pitch: this.flight.pitch,
      headYaw: this.flight.headYaw,
      headPitch: this.flight.headPitch,
      flinchSide: this.flight.flinchSide,
      hasPack,
      mode: pilotMode,
      reachTargetWorld,
      reachWeight,
      handCurl,
      leftFootWorld: this.state === STATE.LANDING_RUN ? this.landingSeq.leftFootWorld : null,
      rightFootWorld: this.state === STATE.LANDING_RUN ? this.landingSeq.rightFootWorld : null,
      runPhase: this.landingSeq.runPhase,
      canopyTogglesWorld: this.state === STATE.CANOPY_FLIGHT ? this.canopy.getSteeringTogglesWorld(this.flight.bank, this.flight.canopyFlare) : null,
      flare: this.flight.canopyFlare,
      agl: this.flight.agl,
      doorLeapPhase,
      landingAbsorb: this.state === STATE.LANDING_RUN ? this.landingSeq.absorbFactor : 0,
      landingReady: this.state === STATE.LANDING_RUN ? this.landingSeq.readyFactor : 0,
      pickupLiftPhase: this.state === STATE.HOOK_PICKUP ? this.pickupPlane.liftPhase : 0,
    });

    const camMode = this.state === STATE.TITLE_LIVE ? 'title'
      : this.state === STATE.DOOR_EXIT ? 'door'
      : this.state === STATE.CATCH_SLOWMO ? 'catch'
      : this.state === STATE.CANOPY_FLIGHT ? 'canopy'
      : this.state === STATE.LANDING_RUN ? 'landing'
      : this.state === STATE.HOOK_PICKUP ? 'pickup'
      : 'wingsuit';

    this.cameraRig.update(rawDt, {
      mode: camMode,
      pilotPos: this._interpPos,
      pilotYaw: this.flight.yaw,
      pilotBank: this.flight.bank,
      pilotPitch: this.flight.pitch,
      speed: this.flight.speed,
      packPos: hasPack ? null : this.packView.root.position,
      proximity: this.flight.proximityFactor,
      reducedMotion: this.save.settings.reducedMotion,
      catchPhase: this.catchSeq.phase,
      planePos: this.state === STATE.HOOK_PICKUP ? this.pickupPlane.root.position : null,
    });

    if (this._steerTestActive) {
      this.gfx.camera.updateMatrixWorld(true);
      this._tmpProj.copy(this._interpPos).project(this.gfx.camera);
      const ax = Math.abs(this._tmpProj.x);
      const ay = Math.abs(this._tmpProj.y);
      const az = this._tmpProj.z;
      if (ax > this._steerMaxNdcX) this._steerMaxNdcX = ax;
      if (ay > this._steerMaxNdcY) this._steerMaxNdcY = ay;
      if (ax > 0.72 || ay > 0.72 || az < -1 || az > 1) this._steerLostFrames += 1;
      this.canvas.dataset.camMaxNdcX = this._steerMaxNdcX.toFixed(3);
      this.canvas.dataset.camMaxNdcY = this._steerMaxNdcY.toFixed(3);
      this.canvas.dataset.camLostFrames = String(this._steerLostFrames);
      if (this._steerTestTimer >= 3.0) {
        const ok = this._steerLostFrames === 0 && this._steerMaxNdcX <= 0.42 && this._steerMaxNdcY <= 0.48;
        this.canvas.dataset.camTest = ok ? 'PASS' : 'FAIL';
        this._steerTestActive = false;
      }
    }

    this.sky.update(simDt, this._interpPos);
    const windSample = this.route.getWindAt ? this.route.getWindAt(this._interpPos, this.flight.agl) : null;
    const camGroundY = this.route.getGroundHeight ? this.route.getGroundHeight(this.gfx.camera.position.x, this.gfx.camera.position.z) : 0;
    this.weather.update(simDt, rawDt, {
      camera: this.gfx.camera,
      pilotVel: this.flight.vel,
      wind: windSample,
      groundY: camGroundY,
      lightning: routeFx.lightning || 0,
    });
    this.gfx.updatePilotTracking(this._interpPos, this.flight.shadowPoint, this.flight.agl, routeFx.lightning || 0, this.state);

    // Big altitude number appears AFTER catch; side telemetry monitor stays live in ALL flight phases!
    const showAlt = this.state === STATE.POST_CATCH || this.state === STATE.CANOPY_FLIGHT;
    const showTel = (
      this.state === STATE.DOOR_EXIT ||
      this.state === STATE.CHASE_FLIGHT ||
      this.state === STATE.CATCH_SLOWMO ||
      this.state === STATE.POST_CATCH ||
      this.state === STATE.CANOPY_FLIGHT ||
      this.state === STATE.LANDING_RUN
    );
    let lzDist = null;
    if (showTel) {
      if (this.route?.getNearestLandingZone) {
        const near = this.route.getNearestLandingZone(this.flight.pos);
        if (near) lzDist = near.dist;
      }
      if (lzDist === null && this.route?.landingCenter) {
        lzDist = this.flight.pos.distanceTo(this.route.landingCenter);
      }
    }
    this.ui.updateHud(this.flight.agl, showAlt, promptText, {
      visible: showTel,
      exitAlt: meta.exitAlt || 900,
      verticalSpeed: this.flight.verticalSpeed,
      horizontalSpeed: this.flight.horizontalSpeed,
      postureLabel: this.state === STATE.LANDING_RUN ? 'LANDED' : this.state === STATE.DOOR_EXIT ? 'EXIT' : this.flight.postureLabel,
      lzDist,
    });

    // Audio update
    const packDist = this.packSim.pos.distanceTo(this.flight.pos);
    const toPackX = this.packSim.pos.x - this.flight.pos.x;
    this.audio.update(rawDt, {
      speed: this.flight.speed,
      proximity: this.flight.proximityFactor,
      agl: this.flight.agl,
      hasPack,
      packDist,
      packPan: THREE.MathUtils.clamp(toPackX / 18, -0.85, 0.85),
      inWaterMute: Boolean(routeFx.inWaterMute),
      canopyOpen: this.flight.canopyOpen,
      inFlight: this.state === STATE.CHASE_FLIGHT || this.state === STATE.POST_CATCH || this.state === STATE.CANOPY_FLIGHT,
    });

    // Expose telemetry & automated texture/clipping audit on canvas data attributes
    if (this._frameCount === 1) {
      this.canvas.dataset.state = this.state;
      this.canvas.dataset.pose = this.state;
      this.canvas.dataset.route = meta.id;
      this.canvas.dataset.agl = String(Math.round(this.flight.agl));
      this.canvas.dataset.sinkMs = this.flight.verticalSpeed.toFixed(1);
      this.canvas.dataset.hspeedMs = this.flight.horizontalSpeed.toFixed(1);
      this.canvas.dataset.pitchDeg = THREE.MathUtils.radToDeg(this.flight.pitch).toFixed(1);
      this.canvas.dataset.posture = this.flight.postureLabel;
      this.canvas.dataset.fps = String(this.fps);
      this.canvas.dataset.handErrCm = this.pilotRig.lastHandErrorCm.toFixed(2);
      this.canvas.dataset.geoms = String(this.gfx.renderer.info.memory.geometries);
      this.canvas.dataset.texs = String(this.gfx.renderer.info.memory.textures);
      this.canvas.dataset.joltBodies = String(this.jolt.getBodyCount());
      this.canvas.dataset.music = String(this.audio.musicPlaying);
      if (window.__NO_CHUTE_DEBUG__?.auditScene) {
        const audit = window.__NO_CHUTE_DEBUG__.auditScene();
        this.canvas.dataset.untextured = String(audit.untexturedLargeMeshes.length);
        this.canvas.dataset.pilotClip = String(audit.pilotOverlap);
        this.canvas.dataset.routeMeshes = String(audit.propStats.meshes);
        this.canvas.dataset.instances = String(audit.propStats.instances);
        this.canvas.dataset.corridorHits = String(audit.corridorIntrusions.length);
      }
    }

    this.post.render(rawDt, {
      speed: this.flight.speed,
      reducedMotion: this.save.settings.reducedMotion,
      sprayVeil: routeFx.sprayVeil || 0,
      rain: routeFx.rain || 0,
      rainTint: routeFx.rainTint || '#cce6f8',
      flash: Math.max(this.flashAlpha, (routeFx.lightning || 0) * 0.48),
      quality: this.save.settings.quality,
    });
  }

  _exposeDebug() {
    window.__NO_CHUTE_DEBUG__ = {
      getInfo: () => ({
        state: this.state,
        routeId: ROUTES[this.routeIndex].id,
        routeIndex: this.routeIndex,
        agl: Number(this.flight?.agl.toFixed(1) || 0),
        speedKmh: Number(((this.flight?.speed || 0) * 3.6).toFixed(1)),
        handToStrapErrorCm: Number((this.pilotRig?.lastHandErrorCm || 0).toFixed(2)),
        fps: this.fps,
        frameTimeMs: Number(this.frameTimeMs.toFixed(2)),
        joltBodies: this.jolt.getBodyCount(),
        geometries: this.gfx.renderer.info.memory.geometries,
        textures: this.gfx.renderer.info.memory.textures,
        musicPlaying: this.audio.musicPlaying,
        quarterSpeed: this.quarterSpeed,
      }),
      auditScene: () => {
        const untexturedLargeMeshes = [];
        const corridorIntrusions = [];
        let meshes = 0;
        let instancedMeshes = 0;
        let instances = 0;
        let sharedCount = 0;
        let pilotOverlap = false;

        const pilotBox = new THREE.Box3();
        if (this.flight?.pos) {
          pilotBox.setFromCenterAndSize(this.flight.pos, new THREE.Vector3(1.1, 1.1, 1.4));
        }
        const meta = ROUTES[this.routeIndex];
        const tmpBox = new THREE.Box3();
        const tmpSize = new THREE.Vector3();

        this.routeMgr.group.traverse((obj) => {
          if (!obj.visible) return;
          if (!obj.isMesh) return;
          meshes += 1;
          if (obj.isInstancedMesh) {
            instancedMeshes += 1;
            instances += obj.count;
          }
          if (obj.geometry?.userData?.sharedAsset) sharedCount += 1;

          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
          tmpBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
          tmpBox.getSize(tmpSize);
          const maxDim = Math.max(tmpSize.x, tmpSize.y, tmpSize.z);

          // Skip non-terrain FX helpers & solid metal/glass/emissive trim materials inside GLBs
          const isStandardSolid = mats.some((m) => m && m.isMeshStandardMaterial && !m.transparent);
          if (isStandardSolid && maxDim > 15) {
            const hasMap = mats.some((m) => {
              if (!m) return false;
              if (m.map || m.emissiveMap || m.normalMap || m.bumpMap) return true;
              const mn = m.name || '';
              return (
                mn.includes('Glass') ||
                mn.includes('Emissive') ||
                mn.includes('DarkIron') ||
                mn.includes('Steel') ||
                mn.includes('Silhouette') ||
                mn.includes('Void') ||
                mn.includes('Navy') ||
                mn.includes('Copper') ||
                mn.includes('Wood')
              );
            });
            if (!hasMap && !obj.isInstancedMesh) {
              untexturedLargeMeshes.push({ name: obj.name || obj.parent?.name || 'unnamed', maxDim: Math.round(maxDim) });
            }
          }

          // Check single-mesh solid pilot overlap (ignore giant outer ground/cliff boxes & instanced scatter)
          if (!obj.isInstancedMesh && isStandardSolid && maxDim > 1.5 && maxDim < 180) {
            if (tmpBox.intersectsBox(pilotBox)) {
              const name = obj.name || obj.parent?.name || '';
              if (
                !name.includes('Arch') &&
                !name.includes('Bridge') &&
                !name.includes('Truss') &&
                !name.includes('Carrier') &&
                !name.includes('Escort') &&
                !name.includes('Airbag') &&
                !name.includes('CatchNet') &&
                !name.includes('Barge') &&
                !name.includes('Wharf') &&
                !name.includes('CliffTerrace') &&
                !name.includes('MesaButte') &&
                !name.includes('IceShelf') &&
                !name.includes('KarstLedge') &&
                !name.includes('CenoteIsland') &&
                !name.includes('RimDeck')
              ) {
                pilotOverlap = name || true;
              }
            }
          }

          // Check corridor intrusion around pilot safe center (skip route floors, temp LZ pads & outer high spurs)
          if (!obj.isInstancedMesh && isStandardSolid && maxDim > 10 && maxDim < 320 && tmpBox.min.y > 4 && tmpBox.max.y < 600) {
            const cx = (tmpBox.min.x + tmpBox.max.x) * 0.5;
            const spanX = tmpSize.x * 0.5;
            if (meta.id === 'glacier' && Math.abs(cx) - spanX < 12 && tmpBox.min.y < 420 && tmpBox.max.y > 40 && Math.abs(cx) < 16) {
              corridorIntrusions.push(obj.name || obj.parent?.name || 'glacier_mesh');
            }
          }
        });

        return {
          routeId: meta?.id || 'unknown',
          untexturedLargeMeshes,
          corridorIntrusions,
          pilotOverlap: Boolean(pilotOverlap),
          pilotOverlapName: typeof pilotOverlap === 'string' ? pilotOverlap : null,
          propStats: { meshes, instancedMeshes, instances, sharedCount, joltBodies: this.jolt.getBodyCount() },
        };
      },
      goTitle: () => this.goTitle(),
      startRoute: (i) => this.startRoute(i),
      setQuarterSpeed: (on) => this.setQuarterSpeed(on),
      jumpToPose: async (poseName, routeIdx = null) => {
        if (routeIdx !== null) {
          await this.loadRouteWorld(routeIdx, false);
        }
        const r = this.route;
        const meta = ROUTES[this.routeIndex];
        this.paused = false;
        this.exitPlane.hide();
        this.pickupPlane.hide();
        this.canopy.reset();
        this.catchSeq.reset();
        this.packView.detachToScene();
        this.ui.setMode('playing', meta);

        if (poseName === 'door') {
          await this.startRoute(this.routeIndex);
          this.stateTimer = 0.45;
          return;
        }
        if (poseName === 'chase') {
          this.state = STATE.CHASE_FLIGHT;
          this.stateTimer = 0;
          const p = new THREE.Vector3(24, 515, -250);
          if (meta.id === 'fjord') p.set(12, 490, -250);
          if (meta.id === 'sinkhole') p.set(0, 620, -255);
          if (meta.id === 'canyon') p.set(0, 96, -490);
          if (meta.id === 'city') p.set(0, 155, -660);
          if (meta.id === 'storm') p.set(-14, 210, -520);
          if (meta.id === 'glacier') p.set(0, 420, -320);
          this.flight.reset(p, 0, new THREE.Vector3(0, -10, -34));
          if (meta.id === 'sinkhole') {
            this.packSim.reset(new THREE.Vector3(2, 540, -340), new THREE.Vector3(0, -12, -4));
            this.cameraRig.snap(p.clone().add(new THREE.Vector3(0, 6.0, 9.5)), new THREE.Vector3(0, 420, -360), 68);
          } else if (meta.id === 'canyon') {
            this.packSim.reset(new THREE.Vector3(1.5, 58, -575), new THREE.Vector3(0, -6, -18.5));
            this.cameraRig.snap(p.clone().add(new THREE.Vector3(0, 3.0, 6.8)), new THREE.Vector3(0, 36, -620), 66);
          } else if (meta.id === 'storm') {
            this.packSim.reset(new THREE.Vector3(-4, 192, -555), new THREE.Vector3(0, -10, -34));
            this.cameraRig.snap(p.clone().add(new THREE.Vector3(0, 3.4, 6.8)), new THREE.Vector3(-18, 28, -900), 66);
          } else if (meta.id === 'city') {
            this.packSim.reset(new THREE.Vector3(2.0, 142, -695), new THREE.Vector3(0, -10, -36));
            this.cameraRig.snap(p.clone().add(new THREE.Vector3(0, 2.8, 6.2)), new THREE.Vector3(0, 74, -840), 66);
          } else if (meta.id === 'fjord') {
            this.packSim.reset(new THREE.Vector3(12, 478, -280), new THREE.Vector3(0, -9, -32));
            this.cameraRig.snap(p.clone().add(new THREE.Vector3(0, 1.8, 5.2)), new THREE.Vector3(12, 478, -280), 64);
          } else {
            this.packSim.reset(p.clone().add(new THREE.Vector3(2.2, -1.5, -16)), new THREE.Vector3(0, -12, -38));
            this.cameraRig.snap(p.clone().add(new THREE.Vector3(0, 1.8, 5.2)), p.clone().add(new THREE.Vector3(0.8, -1.2, -16)), 66);
          }
          this.packView.resetRibbon(this.packSim.pos);
          this.weather.resetCameraVelocity(this.gfx.camera.position, this.flight.vel);
          return;
        }
        if (poseName === 'catch') {
          this.state = STATE.CATCH_SLOWMO;
          this.setQuarterSpeed(true);
          const p = new THREE.Vector3(16, 330, -480);
          this.flight.reset(p, 0, new THREE.Vector3(0, -10, -34));
          this.packSim.reset(p.clone().add(new THREE.Vector3(0.4, 0.2, -0.8)), new THREE.Vector3(0, -10, -34));
          this.catchSeq.start(this.flight.pos, this.packSim.pos);
          this.catchSeq.timer = 0.34;
          this.pilotRig.root.position.copy(p);
          this.pilotRig.root.quaternion.copy(this.flight.quat);
          this.pilotRig.snapPose(false);
          this.catchSeq.step(0.01, this.pilotRig, this.packView, this.audio);
          const anchorW = this.packView.getGrabAnchorWorld();
          this.packView.resetRibbon(anchorW);
          this.cameraRig.snap(p.clone().add(new THREE.Vector3(1.5, 1.05, 2.25)), anchorW, 54);
          return;
        }
        if (poseName === 'canopy') {
          this.state = STATE.CANOPY_FLIGHT;
          this.packView.attachToParent(this.pilotRig.backPackMount);
          this.packSim.attached = true;
          this.catchSeq.done = true;
          const lc = r.landingCenter;
          const p = new THREE.Vector3(lc.x, lc.y + 19, lc.z + 32);
          this.flight.reset(p, 0, new THREE.Vector3(0, -4.5, -8.5));
          this.flight.canopyOpen = true;
          this.flight.canopyDeploy = 1.0;
          this.flight.openingHeightM = 19;
          this.flight.agl = 19;
          this.canopy.update(0.016, p, 0, 0, 1.0, 1.0);
          this.cameraRig.snap(p.clone().add(new THREE.Vector3(0, 2.1, 7.6)), p.clone().add(new THREE.Vector3(0, 1.6, -6)), 64);
          return;
        }
        if (poseName === 'landing') {
          this.state = STATE.LANDING_RUN;
          this.packView.attachToParent(this.pilotRig.backPackMount);
          this.packSim.attached = true;
          this.catchSeq.done = true;
          const mainZone = r.landingZones?.find((z) => z.kind === 'main') || null;
          const lc = r.landingCenter;
          this.landingSeq.start(lc, 0, lc.y, 9.0, {
            zone: mainZone,
            cushionType: mainZone?.cushionType || null,
            gearRef: mainZone?.gearRef || null,
          });
          this.landingSeq.step(0.45); // Mid-compression absorb crouch in Airbag / CatchNet!
          this.flight.pos.copy(this.landingSeq.pos);
          const surfaceY = this.landingSeq.groundY - this.landingSeq.cushionCompression * this.landingSeq.maxDip;
          this.canopy.update(0.016, this.flight.pos, 0, 0, 1.0, 1.0);
          this.canopy.startCrumple(surfaceY, new THREE.Vector3(this.flight.pos.x, surfaceY + 0.05, this.flight.pos.z + 0.8), 0);
          this.canopy.crumpleProgress = 1.0;
          this.canopy.update(0.016, this.flight.pos, 0, 0, 1.0, 1.0);
          this.ui.showLandingStamp(11, true, meta, { cushionType: mainZone?.cushionType || null, surface: 'main_lz', zone: mainZone });
          this.cameraRig.snap(this.flight.pos.clone().add(new THREE.Vector3(3.8, 2.8, 11.5)), this.flight.pos.clone().add(new THREE.Vector3(0, 0.2, -2)), 62);
          return;
        }
        if (poseName === 'pickup') {
          this.state = STATE.HOOK_PICKUP;
          this.packView.attachToParent(this.pilotRig.backPackMount);
          this.packSim.attached = true;
          this.catchSeq.done = true;
          const lc = r.landingCenter;
          this.flight.pos.set(lc.x, lc.y + 0.95, lc.z);
          this.canopy.update(0.016, new THREE.Vector3(lc.x, lc.y + 0.95, lc.z), 0, 0, 1.0, 1.0);
          this.canopy.startCrumple(lc.y, new THREE.Vector3(lc.x, lc.y + 0.04, lc.z + 0.8), 0);
          this.canopy.crumpleProgress = 1.0;
          this.canopy.update(0.016, this.flight.pos, 0, 0, 1.0, 1.0);
          this.pickupPlane.start(this.flight.pos, 0, { approachYaw: 0 });
          this.pickupPlane.update(1.62, this.flight.pos);
          this.ui.showLandingStamp(11, true, meta);
          this.cameraRig.snap(lc.clone().add(new THREE.Vector3(16.0, 7.5, 22.0)), lc.clone().add(new THREE.Vector3(0, 9.5, -1)), 68);
          return;
        }
        if (poseName === 'col_test') {
          this.state = STATE.CHASE_FLIGHT;
          this.stateTimer = 0;
          this._colTestActive = true;
          this._colTestTimer = 0;
          this.canvas.dataset.colTest = 'RUNNING';
          // Park pack far away so CATCH_SLOWMO can never intercept the collision test!
          this.packSim.reset(new THREE.Vector3(9999, 9999, 9999), new THREE.Vector3(0, 0, 0));
          if (meta.id === 'city') {
            // Right tower i=3 center z=-308, left face x=58.0, y=0..676
            this.flight.reset(new THREE.Vector3(34, 180, -308), -Math.PI * 0.5, new THREE.Vector3(44, -2, 0));
            this.cameraRig.snap(new THREE.Vector3(18, 185, -296), new THREE.Vector3(56, 180, -308), 66);
          } else {
            // Fjord left cliff wall right face x=-40.0, y=-50..1030 (spawn 12m out for quick impact check)
            this.flight.reset(new THREE.Vector3(-28, 460, -300), Math.PI * 0.5, new THREE.Vector3(-44, -2, 0));
            this.cameraRig.snap(new THREE.Vector3(-12, 465, -288), new THREE.Vector3(-42, 460, -300), 66);
          }
          this.weather.resetCameraVelocity(this.gfx.camera.position, this.flight.vel);
          return;
        }
        if (poseName === 'dive_test') {
          this.state = STATE.CHASE_FLIGHT;
          this.stateTimer = 0;
          this._diveTestActive = true;
          this._diveTestTimer = 0;
          this._colTestActive = false;
          this.canvas.dataset.diveTest = 'RUNNING';
          const p = r.spawnPos.clone();
          if (meta.id === 'sinkhole') p.set(0, 740, -340);
          else p.set(0, meta.exitAlt || 900, -160);
          this.flight.reset(p, 0, new THREE.Vector3(0, -18, -32));
          this.flight.updateSensing(r.getGroundHeight);
          this._diveAltStart = this.flight.agl;
          this.packSim.reset(new THREE.Vector3(9999, 9999, 9999), new THREE.Vector3(0, 0, 0));
          this.cameraRig.snap(p.clone().add(new THREE.Vector3(0, 3.0, 5.5)), p.clone().add(new THREE.Vector3(0, -8, -8)), 66);
          this.weather.resetCameraVelocity(this.gfx.camera.position, this.flight.vel);
          return;
        }
        if (poseName === 'steer_test') {
          this.state = STATE.CHASE_FLIGHT;
          this.stateTimer = 0;
          this._colTestActive = false;
          this._diveTestActive = false;
          this._steerTestActive = true;
          this._steerTestTimer = 0;
          this._steerMaxNdcX = 0;
          this._steerMaxNdcY = 0;
          this._steerLostFrames = 0;
          this.canvas.dataset.camTest = 'RUNNING';
          const p = new THREE.Vector3(15, 760, -180);
          this.flight.reset(p, 0, new THREE.Vector3(0, -18, -34));
          // Off-axis nearby pack to also stress-test bounded pack glance
          this.packSim.reset(new THREE.Vector3(35, 750, -210), new THREE.Vector3(0, -18, -34));
          this.cameraRig.snap(p.clone().add(new THREE.Vector3(0, 1.65, 4.8)), p.clone().add(new THREE.Vector3(0, -0.55, -9.0)), 62);
          this.weather.resetCameraVelocity(this.gfx.camera.position, this.flight.vel);
          return;
        }
        if (poseName === 'far_horizon') {
          this.state = STATE.CHASE_FLIGHT;
          this.stateTimer = 0;
          this._colTestActive = false;
          this._diveTestActive = false;
          const p = new THREE.Vector3(0, 460, -1080);
          let look = new THREE.Vector3(0, 180, -2200);
          let cam = new THREE.Vector3(0, 520, -900);
          if (meta.id === 'canyon') {
            p.set(0, 340, -980);
            cam.set(0, 420, -860);
            look.set(0, 150, -1950);
          } else if (meta.id === 'fjord') {
            p.set(0, 440, -920);
            cam.set(0, 520, -780);
            look.set(0, 160, -2100);
          } else if (meta.id === 'storm') {
            p.set(0, 300, -880);
            cam.set(0, 360, -720);
            look.set(0, 80, -2100);
          } else if (meta.id === 'city') {
            p.set(0, 360, -1050);
            cam.set(0, 410, -880);
            look.set(0, 160, -2450);
          } else if (meta.id === 'glacier') {
            p.set(0, 380, -1020);
            cam.set(0, 430, -860);
            look.set(0, 140, -2200);
          } else if (meta.id === 'sinkhole') {
            p.set(0, 760, -220);
            cam.set(0, 840, -60);
            look.set(0, 580, -1450);
          }
          this.flight.reset(p, 0, new THREE.Vector3(0, -18, -32));
          this.packSim.reset(new THREE.Vector3(9999, 9999, 9999), new THREE.Vector3(0, 0, 0));
          this.cameraRig.snap(cam, look, 70);
          this.weather.resetCameraVelocity(this.gfx.camera.position, this.flight.vel);
          return;
        }
        if (poseName === 'temp_lz') {
          const tempZone = r.landingZones?.find((z) => z.kind === 'temp') || r.landingCenter;
          const zPos = tempZone.x !== undefined ? new THREE.Vector3(tempZone.x, tempZone.y, tempZone.z) : tempZone.clone();
          this.state = STATE.CANOPY_FLIGHT;
          this.packView.attachToParent(this.pilotRig.backPackMount);
          this.packSim.attached = true;
          this.catchSeq.done = true;
          const p = new THREE.Vector3(zPos.x, zPos.y + 11.5, zPos.z + 24);
          this.flight.reset(p, 0, new THREE.Vector3(0, -2.4, -6.2));
          this.flight.canopyOpen = true;
          this.flight.canopyDeploy = 1.0;
          this.flight.canopyFlare = 0.72;
          this.flight.openingHeightM = 18;
          this.flight.agl = 11.5;
          this.canopy.update(0.016, p, 0, 0, 1.0, 1.0, 0.72, 0);
          this.cameraRig.snap(p.clone().add(new THREE.Vector3(3.4, 2.2, 8.6)), zPos.clone().add(new THREE.Vector3(0, 2.0, 0)), 64);
          this.weather.resetCameraVelocity(this.gfx.camera.position, this.flight.vel);
        }
      },
    };
  }
}

const game = new NoChuteGame();
game.boot();
