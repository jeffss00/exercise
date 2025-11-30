(function (global) {
  const root = typeof global === "undefined" ? globalThis : global;

  const AudioPrototype = {
    setupAudioUnlockSupport() {
      if (typeof window === "undefined") {
        return;
      }

      if (!this._boundAudioUnlock) {
        this._boundAudioUnlock = () => this.handleAudioUnlockEvent();
      }

      this.attachAudioUnlockListeners();

      if (typeof document !== "undefined" && !this._boundAudioVisibilityChange) {
        this._boundAudioVisibilityChange = () => {
          if (!document.hidden) {
            this.handleAudioUnlockEvent();
          }
        };
        document.addEventListener(
          "visibilitychange",
          this._boundAudioVisibilityChange,
          false,
        );
      }
    },

    attachAudioUnlockListeners() {
      if (typeof window === "undefined" || this._audioUnlockListenersAttached) {
        return;
      }

      if (!this._boundAudioUnlock) {
        this._boundAudioUnlock = () => this.handleAudioUnlockEvent();
      }
      const handler = this._boundAudioUnlock;

      this._audioUnlockEvents.forEach((eventName) => {
        const options = eventName === "touchstart" ? { passive: true } : undefined;
        window.addEventListener(eventName, handler, options);
      });

      this._audioUnlockListenersAttached = true;
    },

    detachAudioUnlockListeners() {
      if (
        typeof window === "undefined" ||
        !this._audioUnlockListenersAttached
      ) {
        return;
      }

      const handler = this._boundAudioUnlock || (() => {});

      this._audioUnlockEvents.forEach((eventName) => {
        window.removeEventListener(eventName, handler);
      });

      this._audioUnlockListenersAttached = false;
    },

    handleAudioUnlockEvent() {
      const context = this.getAudioContext();
      if (!context) {
        return;
      }

      if (context.state === "running") {
        this.detachAudioUnlockListeners();
        return;
      }

      try {
        context
          .resume()
          .then(() => {
            if (context.state === "running") {
              this.detachAudioUnlockListeners();
            }
          })
          .catch(() => {});
      } catch {
        // Ignore resume errors triggered outside a user gesture
      }
    },

    setupAudioContextStateHandlers(context) {
      if (!context) {
        return;
      }

      if (!this._boundAudioStateChange) {
        this._boundAudioStateChange = () => this.handleAudioStateChange();
      }

      if (typeof context.addEventListener === "function") {
        context.addEventListener("statechange", this._boundAudioStateChange);
      } else {
        context.onstatechange = this._boundAudioStateChange;
      }

      this.handleAudioStateChange();
    },

    handleAudioStateChange() {
      const context = this._audioContext;
      if (!context) {
        return;
      }

      const state = context.state;
      if (state === "running") {
        this.detachAudioUnlockListeners();
      } else if (state === "suspended" || state === "interrupted") {
        this.attachAudioUnlockListeners();
        this.tryResumeAudioContext();
      }
    },

    tryResumeAudioContext() {
      const context = this._audioContext;
      if (
        context &&
        (context.state === "suspended" || context.state === "interrupted")
      ) {
        try {
          context.resume().catch(() => {});
        } catch {
          // Ignore resume errors triggered outside a user gesture
        }
      }
    },

    getAudioContext() {
      try {
        const AudioContextClass =
          typeof window !== "undefined"
            ? window.AudioContext || window.webkitAudioContext
            : null;
        if (!AudioContextClass) {
          return null;
        }
        if (!this._audioContext) {
          try {
            this._audioContext = new AudioContextClass({
              latencyHint: "interactive",
            });
          } catch {
            this._audioContext = new AudioContextClass();
          }
          this.setupAudioContextStateHandlers(this._audioContext);
        }

        this.tryResumeAudioContext();
        return this._audioContext;
      } catch {
        return null;
      }
    },

    setupWakeLock() {
      if (typeof navigator === "undefined" || !navigator.wakeLock) {
        return;
      }

      if (!this._boundWakeLockVisibilityChange) {
        this._boundWakeLockVisibilityChange = () => {
          if (typeof document === "undefined") {
            return;
          }
          if (document.visibilityState === "visible") {
            this.requestWakeLock({ silent: true });
          } else {
            this.releaseWakeLock({ silent: true });
          }
        };
      }

      if (typeof document !== "undefined") {
        document.addEventListener(
          "visibilitychange",
          this._boundWakeLockVisibilityChange,
          false,
        );
      }

      if (typeof window !== "undefined") {
        window.addEventListener("focus", () => {
          this.requestWakeLock({ silent: true });
        });
        window.addEventListener("beforeunload", () => {
          this.releaseWakeLock({ silent: true });
        });
        window.addEventListener("pagehide", () => {
          this.releaseWakeLock({ silent: true });
        });
      }

      this.requestWakeLock();
    },

    async requestWakeLock(options = {}) {
      if (
        typeof navigator === "undefined" ||
        !navigator.wakeLock ||
        (typeof document !== "undefined" && document.hidden)
      ) {
        return null;
      }

      if (this._wakeLockSentinel) {
        return this._wakeLockSentinel;
      }

      try {
        const sentinel = await navigator.wakeLock.request("screen");
        this._wakeLockSentinel = sentinel;

        if (!this._boundWakeLockRelease) {
          this._boundWakeLockRelease = () => {
            this._wakeLockSentinel = null;
            if (typeof document !== "undefined" && !document.hidden) {
              this.requestWakeLock({ silent: true }).catch(() => {});
            }
          };
        }

        sentinel.addEventListener("release", this._boundWakeLockRelease);
        if (!options.silent) {
          this.addLogEntry("Screen wake lock active", "info");
        }
        return sentinel;
      } catch (error) {
        if (!options.silent) {
          this.addLogEntry(
            `Wake Lock request failed: ${error.message}`,
            "warning",
          );
        }
        return null;
      }
    },

    async releaseWakeLock(options = {}) {
      if (!this._wakeLockSentinel) {
        return;
      }

      try {
        if (this._boundWakeLockRelease) {
          this._wakeLockSentinel.removeEventListener(
            "release",
            this._boundWakeLockRelease,
          );
        }
        await this._wakeLockSentinel.release();
        if (!options.silent) {
          this.addLogEntry("Screen wake lock released", "info");
        }
      } catch (error) {
        if (!options.silent) {
          this.addLogEntry(
            `Failed to release wake lock: ${error.message}`,
            "warning",
          );
        }
      } finally {
        this._wakeLockSentinel = null;
      }
    },

    playWeightAdjustChirp(direction = 0, options = {}) {
      if (!direction) {
        return;
      }

      const context = this.getAudioContext();
      if (!context) {
        return;
      }

      const repeat = !!options.repeat;
      const now = context.currentTime || 0;
      const minInterval = repeat ? 0.12 : 0.18;
      if (now - this._weightAdjustSoundThrottle < minInterval) {
        return;
      }
      this._weightAdjustSoundThrottle = now;

      const oscillator = context.createOscillator();
      const gain = context.createGain();

      const increasing = direction > 0;
      const startFreq = increasing ? 220 : 540;
      const endFreq = increasing ? 680 : 180;

      oscillator.type = "triangle";
      oscillator.frequency.setValueAtTime(startFreq, now);
      oscillator.frequency.exponentialRampToValueAtTime(endFreq, now + 0.4);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.22, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);

      oscillator.connect(gain);
      gain.connect(context.destination);

      oscillator.start(now);
      oscillator.stop(now + 0.5);
    },

    playCountdownBeep(secondsRemaining) {
      if (!Number.isFinite(secondsRemaining) || secondsRemaining <= 0) {
        return;
      }

      const context = this.getAudioContext();
      if (!context) {
        return;
      }

      const now = context.currentTime || 0;
      if (now - this._countdownBeepThrottle < 0.15) {
        return;
      }
      this._countdownBeepThrottle = now;

      const oscillator = context.createOscillator();
      const gain = context.createGain();

      const baseFrequency =
        secondsRemaining === 1
          ? 880
          : secondsRemaining === 2
            ? 720
            : 560;

      oscillator.type = "square";
      oscillator.frequency.setValueAtTime(baseFrequency, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.28, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

      oscillator.connect(gain);
      gain.connect(context.destination);

      oscillator.start(now);
      oscillator.stop(now + 0.24);
    },

    playRestStartChime() {
      try {
        const context = this.getAudioContext();
        if (!context) {
          return;
        }

        const now = context.currentTime || 0;
        if (now - this._lastRestChime < 0.4) {
          return;
        }
        this._lastRestChime = now;

        const baseOsc = context.createOscillator();
        const baseGain = context.createGain();
        baseOsc.type = "sine";
        baseOsc.frequency.setValueAtTime(480, now);
        baseOsc.frequency.linearRampToValueAtTime(640, now + 0.18);
        baseGain.gain.setValueAtTime(0.0001, now);
        baseGain.gain.exponentialRampToValueAtTime(0.26, now + 0.02);
        baseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
        baseOsc.connect(baseGain);
        baseGain.connect(context.destination);
        baseOsc.start(now);
        baseOsc.stop(now + 0.38);

        const accentOsc = context.createOscillator();
        const accentGain = context.createGain();
        accentOsc.type = "triangle";
        accentOsc.frequency.setValueAtTime(960, now + 0.22);
        accentOsc.frequency.linearRampToValueAtTime(1160, now + 0.46);
        accentGain.gain.setValueAtTime(0.0001, now);
        accentGain.gain.setValueAtTime(0.0001, now + 0.2);
        accentGain.gain.exponentialRampToValueAtTime(0.22, now + 0.26);
        accentGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
        accentOsc.connect(accentGain);
        accentGain.connect(context.destination);
        accentOsc.start(now + 0.22);
        accentOsc.stop(now + 0.6);
      } catch {
        // Ignore audio failures so rest flow continues without interruption
      }
    },

    playRepTopSound() {
      try {
        const context = this.getAudioContext();
        if (!context) {
          return;
        }

        const now = context.currentTime || 0;
        if (now - this._lastRepTopBeep < 0.08) {
          return;
        }
        this._lastRepTopBeep = now;

        const oscillator = context.createOscillator();
        const gain = context.createGain();

        oscillator.type = "triangle";
        oscillator.frequency.setValueAtTime(880, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.25, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);

        oscillator.connect(gain);
        gain.connect(context.destination);

        oscillator.start(now);
        oscillator.stop(now + 0.3);
      } catch {
        // Silently ignore audio failures to avoid spamming logs
      }
    },
  };

  root.VitruvianAudioPrototype = AudioPrototype;
})(typeof window !== "undefined" ? window : globalThis);

