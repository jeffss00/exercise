(function (global) {
  const root = typeof global === "undefined" ? globalThis : global;

  const DevicePrototype = {
    registerDeviceListeners() {
      if (!this.device) {
        return;
      }

      if (!this._boundMonitorListener) {
        this._boundMonitorListener = (sample) => {
          this.updateLiveStats(sample);
        };
      }

      if (
        !this._monitorListenerRegistered &&
        typeof this.device.addMonitorListener === "function"
      ) {
        this.device.addMonitorListener(this._boundMonitorListener);
        this._monitorListenerRegistered = true;
      }

      if (!this._boundRepListener) {
        this._boundRepListener = (data) => {
          this.handleRepNotification(data);
        };
      }

      if (
        !this._repListenerRegistered &&
        typeof this.device.addRepListener === "function"
      ) {
        this.device.addRepListener(this._boundRepListener);
        this._repListenerRegistered = true;
      }
    },

    setupDeviceButton() {
      const button = document.getElementById("deviceStatusButton");
      if (!button) {
        return;
      }

      button.addEventListener("click", () => {
        if (this._deviceHoldTriggered) {
          this._deviceHoldTriggered = false;
          return;
        }

        if (this.device?.isConnected || this._deviceConnectInFlight) {
          return;
        }

        this.connect();
      });

      button.addEventListener("pointerdown", (event) => {
        if (typeof event.button === "number" && event.button !== 0) {
          return;
        }
        if (!this.device?.isConnected) {
          return;
        }
        this.startDeviceHold();
      });

      ["pointerup", "pointerleave", "pointercancel"].forEach((eventName) => {
        button.addEventListener(eventName, () => this.cancelDeviceHold());
      });

      this.setDeviceButtonState(
        this.device?.isConnected ? "connected" : "disconnected"
      );
      this.setDeviceButtonSubtext(
        this.device?.isConnected
          ? "Hold to disconnect."
          : "Tap to connect your Vitruvian."
      );
    },

    setDeviceButtonState(state = "disconnected") {
      const button = document.getElementById("deviceStatusButton");
      if (!button) return;

      const states = [
        "device-state-disconnected",
        "device-state-connecting",
        "device-state-connected",
      ];
      button.classList.remove(...states);
      const nextState = `device-state-${state}`;
      if (states.includes(nextState)) {
        button.classList.add(nextState);
      } else {
        button.classList.add("device-state-disconnected");
      }

      button.setAttribute("data-state", state);
      button.setAttribute(
        "aria-pressed",
        state === "connected" ? "true" : "false"
      );

      if (state === "connected") {
        button.classList.remove("device-btn--pulse");
        button.setAttribute(
          "aria-label",
          "Vitruvian connected. Hold to disconnect."
        );
      } else if (state === "connecting") {
        button.classList.remove("device-btn--pulse");
        button.setAttribute("aria-label", "Connecting to Vitruvian…");
      } else {
        button.classList.add("device-btn--pulse");
        button.setAttribute("aria-label", "Connect to Vitruvian device");
      }
    },

    setDeviceButtonSubtext(text = "") {
      const subtext = document.getElementById("deviceButtonSubtext");
      if (!subtext) return;
      subtext.textContent = text;
    },

    startDeviceHold() {
      if (this._deviceHoldTimer || this._deviceConnectInFlight) {
        return;
      }
      if (!this.device?.isConnected) {
        return;
      }

      const button = document.getElementById("deviceStatusButton");
      if (!button) {
        return;
      }

      button.classList.add("device-btn-hold-arming");
      this._deviceHoldTimer = window.setTimeout(() => {
        this._deviceHoldTimer = null;
        button.classList.remove("device-btn-hold-arming");
        button.classList.add("device-btn-hold-fired");
        this._deviceHoldTriggered = true;
        this.setDeviceButtonSubtext("Disconnecting…");
        this.disconnect();
        setTimeout(() => {
          button.classList.remove("device-btn-hold-fired");
        }, 900);
      }, 1500);
    },

    cancelDeviceHold() {
      const button = document.getElementById("deviceStatusButton");
      const hadHoldTimer = Boolean(this._deviceHoldTimer);
      if (this._deviceHoldTimer) {
        clearTimeout(this._deviceHoldTimer);
        this._deviceHoldTimer = null;
      }
      if (button) {
        button.classList.remove(
          "device-btn-hold-arming",
          "device-btn-hold-fired"
        );
      }
      if (hadHoldTimer) {
        this._deviceHoldTriggered = false;
      }
    },

    async connect() {
      if (!navigator.bluetooth) {
        alert(
          "Web Bluetooth is not supported in this browser. Please use Chrome, Edge, or Opera."
        );
        return;
      }

      if (this._deviceConnectInFlight || this.device?.isConnected) {
        return;
      }

      this._deviceConnectInFlight = true;
      this.cancelDeviceHold();
      this.setDeviceButtonState("connecting");
      this.setDeviceButtonSubtext("Grant Bluetooth permission to connect.");

      try {
        await this.device.connect();
        this.updateConnectionStatus(true);

        // Send initialization sequence
        await this.device.sendInit();
      } catch (error) {
        console.error("Connection error:", error);
        this.addLogEntry(`Connection failed: ${error.message}`, "error");
        this.updateConnectionStatus(false);
      } finally {
        this._deviceConnectInFlight = false;
      }
    },

    async disconnect() {
      try {
        this.cancelDeviceHold();
        this.setDeviceButtonState("connecting");
        this.setDeviceButtonSubtext("Disconnecting…");
        await this.device.disconnect();
        this.updateConnectionStatus(false);
      } catch (error) {
        console.error("Disconnect error:", error);
        this.addLogEntry(`Disconnect failed: ${error.message}`, "error");
        if (this.device?.isConnected) {
          this.setDeviceButtonState("connected");
          this.setDeviceButtonSubtext("Hold to disconnect.");
        } else {
          this.updateConnectionStatus(false);
        }
      }
    },

    updateConnectionStatus(connected) {
      const programSection = document.getElementById("programSection");
      const echoSection = document.getElementById("echoSection");

      if (connected) {
        this.setDeviceButtonState("connected");
        this.setDeviceButtonSubtext("Hold to disconnect.");
        this.cancelDeviceHold();
        //KEEP PROGRAM HIDDEN    programSection.classList.remove("hidden");
        //KEEP ECHO HIDDEN    echoSection.classList.remove("hidden");
      } else {
        this.setDeviceButtonState("disconnected");
        this.setDeviceButtonSubtext("Tap to connect your Vitruvian.");
        this.cancelDeviceHold();
        if (programSection) {
          programSection.classList.add("hidden");
        }
        if (echoSection) {
          echoSection.classList.add("hidden");
        }
      }

      this.updateStopButtonState();
    },
  };

  root.VitruvianDevicePrototype = DevicePrototype;
})(typeof window !== "undefined" ? window : globalThis);
