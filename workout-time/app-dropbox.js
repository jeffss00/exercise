(function (global) {
  const DropboxPrototype = {
    setupDropbox() {
      this.dropboxManager.onLog = (message, type) => {
        this.addLogEntry(`[Dropbox] ${message}`, type);
      };

      this.dropboxManager.onConnectionChange = (isConnected) => {
        this.updateDropboxUI(isConnected);
        if (
          isConnected &&
          (this._personalRecordsDirty ||
            this._pendingPersonalRecordsDropboxSync)
        ) {
          this.syncPersonalRecordsToDropbox({
            reason: "connection-change",
            silent: true,
          }).catch(() => {});
        }
      };

      const dropboxButton = document.getElementById("dropboxStatusButton");
      if (dropboxButton) {
        dropboxButton.addEventListener("click", (event) => {
          const syncTarget = event.target.closest(".dbx-sync");
          if (syncTarget) {
            event.preventDefault();
            event.stopPropagation();
            if (this._dropboxSyncHoldTriggered) {
              this._dropboxSyncHoldTriggered = false;
              return;
            }
            this.handleDropboxQuickSync();
            return;
          }

          this.handleDropboxConnectButton();
        });

        const syncSegment = dropboxButton.querySelector(".dbx-sync");
        if (syncSegment) {
          syncSegment.addEventListener("pointerdown", (event) => {
            if (typeof event.button === "number" && event.button !== 0) {
              return;
            }
            this.startDropboxSyncHold();
          });
          ["pointerup", "pointerleave", "pointercancel"].forEach(
            (eventName) => {
              syncSegment.addEventListener(eventName, () =>
                this.cancelDropboxSyncHold()
              );
            }
          );
        }
      }

      this.setDropboxButtonState(
        this.dropboxManager.isConnected ? "connected" : "disconnected"
      );
      this.updateDropboxUI(this.dropboxManager.isConnected);

      this.dropboxManager
        .init()
        .then(() => {
          if (this.dropboxManager.isConnected) {
            this.scheduleAutoDropboxSync("init");
          }
        })
        .catch((error) => {
          this.addLogEntry(
            `Dropbox initialization error: ${error.message}`,
            "error"
          );
        });
    },

    updateDropboxUI(isConnected) {
      const notConnectedDiv = document.getElementById("dropboxNotConnected");
      const connectedDiv = document.getElementById("dropboxConnected");
      const statusBadge = document.getElementById("dropboxStatusBadge");

      this.setDropboxButtonState(isConnected ? "connected" : "disconnected");
      if (isConnected) {
        this._dropboxConnectInFlight = false;
      } else {
        this.cancelDropboxSyncHold();
      }

      if (isConnected) {
        if (notConnectedDiv) notConnectedDiv.style.display = "none";
        if (connectedDiv) connectedDiv.style.display = "block";

        if (statusBadge) {
          statusBadge.textContent = "Connected";
          statusBadge.style.background = "#d3f9d8";
          statusBadge.style.color = "#2b8a3e";
        }

        this.updateLastBackupDisplay();

        this.scheduleAutoDropboxSync("connection-change");
        this.syncPlansFromDropbox({ silent: true }).catch(() => {});
      } else {
        if (notConnectedDiv) notConnectedDiv.style.display = "block";
        if (connectedDiv) connectedDiv.style.display = "none";

        if (statusBadge) {
          statusBadge.textContent = "Not Connected";
          statusBadge.style.background = "#e0e0e0";
          statusBadge.style.color = "#6c757d";
        }

        this.setDropboxButtonLastBackupText("Tap to connect Dropbox.");
        this._dropboxSyncBusyCount = 0;
        this.setDropboxSyncBusy(false);
        this._autoSyncInFlight = false;
        this._hasPerformedInitialSync = false;
      }
    },

    setDropboxButtonState(state = "disconnected") {
      const button = document.getElementById("dropboxStatusButton");
      if (!button) return;

      const states = [
        "dbx-state-disconnected",
        "dbx-state-connecting",
        "dbx-state-connected",
      ];
      button.classList.remove(...states);
      const nextClass = `dbx-state-${state}`;
      if (states.includes(nextClass)) {
        button.classList.add(nextClass);
      } else {
        button.classList.add("dbx-state-disconnected");
      }

      const ariaLabelMap = {
        connected: "Dropbox connected. Use sync to pull workouts.",
        connecting: "Connecting to Dropbox",
        disconnected: "Connect to Dropbox",
      };

      button.setAttribute(
        "aria-pressed",
        state === "connected" ? "true" : "false"
      );
      button.setAttribute(
        "aria-label",
        ariaLabelMap[state] || "Dropbox status"
      );
      button.dataset.state = state;

      if (state === "connected") {
        button.classList.remove("button-pulse");
      } else if (state === "disconnected") {
        button.classList.add("button-pulse");
      } else {
        button.classList.remove("button-pulse");
      }
    },

    setDropboxButtonLastBackupText(text = "") {
      const subtext = document.getElementById("dropboxButtonLastBackup");
      if (!subtext) return;
      subtext.textContent = text;
    },

    setDropboxSyncBusy(isBusy) {
      const button = document.getElementById("dropboxStatusButton");
      const syncButton = document.getElementById("dropboxPillSync");
      if (!button || !syncButton) {
        return;
      }

      const defaultTitle = "Tap to sync, hold to disconnect";

      if (isBusy) {
        button.classList.add("dbx-sync-busy");
        syncButton.setAttribute("aria-busy", "true");
        syncButton.setAttribute("title", "Syncing from Dropbox…");
      } else {
        button.classList.remove("dbx-sync-busy");
        syncButton.removeAttribute("aria-busy");
        syncButton.setAttribute("title", defaultTitle);
      }
    },

    beginDropboxSyncBusy() {
      this._dropboxSyncBusyCount = (this._dropboxSyncBusyCount || 0) + 1;
      this.setDropboxSyncBusy(true);
    },

    endDropboxSyncBusy() {
      this._dropboxSyncBusyCount = Math.max(
        0,
        (this._dropboxSyncBusyCount || 0) - 1
      );
      if (this._dropboxSyncBusyCount === 0) {
        this.setDropboxSyncBusy(false);
      }
    },

    scheduleAutoDropboxSync(reason = "auto") {
      if (!this.dropboxManager.isConnected) {
        return;
      }

      if (this._autoSyncInFlight || this._hasPerformedInitialSync) {
        return;
      }

      this._autoSyncInFlight = true;
      this.syncFromDropbox({ auto: true, reason })
        .catch(() => {})
        .finally(() => {
          this._autoSyncInFlight = false;
        });
    },

    updateLastBackupDisplay() {
      if (!this.dropboxManager?.isConnected) {
        return;
      }

      const lastBackup = localStorage.getItem("vitruvian.dropbox.lastBackup");
      if (lastBackup) {
        const date = new Date(lastBackup);
        const timeAgo = this.getTimeAgo(date);
        this.setDropboxButtonLastBackupText(`📁 Last backup: ${timeAgo}.`);
      } else {
        this.setDropboxButtonLastBackupText("📁 No backups yet.");
      }
    },

    getTimeAgo(date) {
      const seconds = Math.floor((new Date() - date) / 1000);

      if (seconds < 60) return "just now";
      if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
      if (seconds < 86400) return `${Math.floor(seconds / 3600)} hours ago`;
      if (seconds < 604800) return `${Math.floor(seconds / 86400)} days ago`;

      return date.toLocaleDateString();
    },

    handleDropboxConnectButton() {
      if (this.dropboxManager?.isConnected) {
        this.addLogEntry("Dropbox is already connected.", "info");
        return;
      }

      if (this._dropboxConnectInFlight) {
        return;
      }

      this._dropboxConnectInFlight = true;
      this.setDropboxButtonState("connecting");

      Promise.resolve(this.connectDropbox())
        .catch(() => {})
        .finally(() => {
          if (!this.dropboxManager?.isConnected) {
            this.setDropboxButtonState("disconnected");
          }
          this._dropboxConnectInFlight = false;
        });
    },

    handleDropboxQuickSync() {
      this.cancelDropboxSyncHold();
      if (!this.dropboxManager?.isConnected) {
        alert("Connect to Dropbox first to sync workouts.");
        return;
      }

      this.syncFromDropbox();
    },

    startDropboxSyncHold() {
      if (!this.dropboxManager?.isConnected) {
        return;
      }

      const button = document.getElementById("dropboxStatusButton");
      if (!button) {
        return;
      }

      this.cancelDropboxSyncHold();
      button.classList.add("dbx-sync-hold-arming");

      this._dropboxSyncHoldTimer = window.setTimeout(() => {
        this._dropboxSyncHoldTimer = null;
        button.classList.remove("dbx-sync-hold-arming");
        button.classList.add("dbx-sync-hold-fired");
        this._dropboxSyncHoldTriggered = true;
        this.disconnectDropbox({ silent: true });
        setTimeout(() => {
          button.classList.remove("dbx-sync-hold-fired");
        }, 800);
        setTimeout(() => {
          this._dropboxSyncHoldTriggered = false;
        }, 1500);
      }, 1500);
    },

    cancelDropboxSyncHold() {
      const button = document.getElementById("dropboxStatusButton");
      if (!button) {
        return;
      }

      if (this._dropboxSyncHoldTimer) {
        clearTimeout(this._dropboxSyncHoldTimer);
        this._dropboxSyncHoldTimer = null;
      }

      button.classList.remove("dbx-sync-hold-arming");
    },

    async connectDropbox() {
      try {
        await this.dropboxManager.connect();
      } catch (error) {
        this.addLogEntry(
          `Failed to connect Dropbox: ${error.message}`,
          "error"
        );
        alert(`Failed to connect to Dropbox: ${error.message}`);
      }
    },

    disconnectDropbox(options = {}) {
      const { silent = false } = options;
      if (!silent) {
        const confirmed = confirm(
          "Are you sure you want to disconnect Dropbox? Your workout history will remain in your Dropbox, but new workouts won't be automatically backed up."
        );
        if (!confirmed) {
          return false;
        }
      }

      this.dropboxManager.disconnect();
      this._dropboxSyncBusyCount = 0;
      this.setDropboxSyncBusy(false);
      this.addLogEntry("Disconnected from Dropbox", "info");
      return true;
    },

    async syncFromDropbox(options = {}) {
      const auto = options?.auto === true;
      const reason = options?.reason || (auto ? "auto" : "manual");

      if (!this.dropboxManager.isConnected) {
        if (!auto) {
          alert("Please connect to Dropbox first");
        }
        return;
      }

      let busyEngaged = false;
      try {
        this.beginDropboxSyncBusy();
        busyEngaged = true;

        this.addLogEntry(
          `${
            auto ? "Auto-syncing" : "Syncing"
          } workouts from Dropbox (reason: ${reason})...`,
          "info"
        );
        this.logDropboxConsole(
          "Sync",
          `${auto ? "Auto" : "Manual"} sync started (reason: ${reason})`
        );

        this.workoutHistory = this.workoutHistory
          .map((workout) => this.normalizeWorkout(workout))
          .filter(Boolean);

        const cloudWorkouts = await this.dropboxManager.loadWorkouts();
        const normalizedCloud = cloudWorkouts
          .map((workout) => this.normalizeWorkout(workout))
          .filter(Boolean);

        const existingTimestamps = new Set();
        for (const workout of this.workoutHistory) {
          const ts = workout.timestamp || workout.endTime;
          if (ts instanceof Date) {
            existingTimestamps.add(ts.getTime());
          }
        }

        let newCount = 0;
        for (const workout of normalizedCloud) {
          const ts = workout.timestamp || workout.endTime;
          const timeValue = ts instanceof Date ? ts.getTime() : null;
          if (timeValue && !existingTimestamps.has(timeValue)) {
            this.workoutHistory.unshift(workout);
            existingTimestamps.add(timeValue);
            newCount++;
          }
        }

        this.workoutHistory.sort((a, b) => {
          const timeA = (a.timestamp || a.endTime || new Date(0)).getTime();
          const timeB = (b.timestamp || b.endTime || new Date(0)).getTime();
          return timeB - timeA;
        });

        this.workoutHistory.forEach((workout) => {
          this.calculateTotalLoadPeakKg(workout);
        });

        if (newCount > 0) {
          this.setHistoryPage(1);
        }

        this.updateHistoryDisplay();

        const message =
          newCount > 0
            ? `Synced ${newCount} new workout(s) from Dropbox`
            : "No new workouts found in Dropbox";

        await this.syncPlansFromDropbox({ silent: auto });
        await this.syncPersonalRecordsFromDropbox({ silent: auto });

        const backfilled = this.ensurePersonalRecordsFromHistory();
        if (backfilled) {
          this.queuePersonalRecordsDropboxSync("history-backfill");
        }

        if (normalizedCloud.length > 0) {
          localStorage.setItem(
            "vitruvian.dropbox.lastBackup",
            new Date().toISOString()
          );
          this.updateLastBackupDisplay();
        }

        this.addLogEntry(message, "success");
        this.logDropboxConsole("Sync", message);

        this._hasPerformedInitialSync = true;
      } catch (error) {
        this.addLogEntry(
          `Failed to sync from Dropbox: ${error.message}`,
          "error"
        );
        this.logDropboxConsole("Sync", `Failed: ${error.message}`, {
          level: "error",
        });
      } finally {
        if (busyEngaged) {
          this.endDropboxSyncBusy();
        }
      }
    },

    async syncPlansFromDropbox(options = {}) {
      if (!this.dropboxManager.isConnected) {
        return;
      }

      const silent = options?.silent === true;

      try {
        const payload = await this.dropboxManager.loadPlansIndex();
        const plans =
          payload && typeof payload === "object" && payload.plans
            ? { ...payload.plans }
            : {};

        const existingNames = new Set(this.getAllPlanNames());
        const previousRemoteNames = new Set(this.getDropboxPlanNames());
        const remoteNames = Object.keys(plans);
        const remoteSet = new Set(remoteNames);

        const localOnlyNames = [...existingNames].filter(
          (name) => !previousRemoteNames.has(name)
        );
        const finalNames = this.setAllPlanNames([
          ...localOnlyNames,
          ...remoteNames,
        ]);

        for (const name of remoteNames) {
          try {
            const items = Array.isArray(plans[name]) ? plans[name] : [];
            localStorage.setItem(this.planKey(name), JSON.stringify(items));
          } catch {
            /* ignore */
          }
        }

        for (const name of previousRemoteNames) {
          if (!remoteSet.has(name)) {
            localStorage.removeItem(this.planKey(name));
          }
        }

        this.setDropboxPlanNames(remoteNames);

        this.refreshPlanSelectNames();

        if (!silent) {
          if (finalNames.length > 0) {
            this.addLogEntry(
              `Loaded ${finalNames.length} plan${
                finalNames.length === 1 ? "" : "s"
              } from Dropbox`,
              "success"
            );
          } else {
            this.addLogEntry("No plans found in Dropbox", "info");
          }
        }
      } catch (error) {
        if (!silent) {
          this.addLogEntry(
            `Failed to sync plans from Dropbox: ${error.message}`,
            "error"
          );
        }
      }
    },

    async exportAllToDropboxExcel(options = {}) {
      const manual = options?.manual === true;
      if (!manual) {
        this.addLogEntry(
          "Blocked non-manual request to export all workouts as Excel",
          "warning"
        );
        return;
      }

      if (!this.dropboxManager.isConnected) {
        alert("Please connect to Dropbox first");
        return;
      }

      const updateStatus = (message, opts = {}) => {
        this.logDropboxConsole("Excel Export", message, opts);
        this.setDropboxStatus(`Excel Export: ${message}`.trim(), opts);
      };

      try {
        updateStatus("Exporting: grabbing workouts...");

        const cloudWorkouts = await this.dropboxManager.loadWorkouts({
          maxEntries: Infinity,
        });
        const normalized = cloudWorkouts
          .map((workout) => this.normalizeWorkout(workout))
          .filter(Boolean);

        if (normalized.length === 0) {
          alert("No workouts available in Dropbox to export");
          this.setDropboxStatus("");
          return;
        }

        this.annotateWorkoutsForExport(normalized);
        updateStatus("Exporting: preparing workbook...");

        await this.syncPersonalRecordsFromDropbox({ silent: true });
        const personalRecords = this.getPersonalRecordsList();
        const unitLabel = this.getUnitLabel();
        const workoutRows = this.buildWorkoutDataRowsForExcel(
          normalized,
          unitLabel
        );
        const prRows = this.buildPersonalRecordRowsForExcel(
          personalRecords,
          unitLabel
        );

        const workoutSheetDefs = this.createWorkoutSheetDefs(workoutRows);
        const prSheet = {
          name: "PRs Current",
          rows: prRows,
          dateColumns: [1],
        };
        const workbookArray = this.buildExcelWorkbookArray({
          sheets: [...workoutSheetDefs, prSheet],
        });

        const workbookData =
          workbookArray instanceof ArrayBuffer
            ? new Uint8Array(workbookArray)
            : workbookArray;
        const filename = `workout_history_${
          new Date().toISOString().split("T")[0]
        }.xlsx`;
        updateStatus(`Exporting: uploading ${filename}...`);
        await this.dropboxManager.exportExcelWorkbook(filename, workbookData);

        this.addLogEntry(
          `Exported ${normalized.length} workout${
            normalized.length === 1 ? "" : "s"
          } to Dropbox as ${filename}`,
          "success"
        );
        updateStatus(`Export complete! Saved as ${filename} in Dropbox`, {
          color: "#2f9e44",
        });
      } catch (error) {
        this.addLogEntry(`Failed to export Excel: ${error.message}`, "error");
        alert(`Failed to export Excel: ${error.message}`);
        updateStatus(`Error: ${error.message}`);
      }
    },

    requestExportAllToDropboxExcel() {
      return this.exportAllToDropboxExcel({ manual: true });
    },

    requestDeleteWorkout(index) {
      return this.deleteWorkoutHistoryEntry(index, { manual: true });
    },

    requestPersonalRecordsSync() {
      return this.syncPersonalRecordsManual({ manual: true });
    },

    async syncPersonalRecordsManual(options = {}) {
      if (!this.dropboxManager.isConnected) {
        alert("Please connect to Dropbox first");
        return;
      }

      const manual = options?.manual === true;
      if (!manual) {
        this.addLogEntry(
          "Blocked non-manual request to sync personal records",
          "warning"
        );
        return;
      }

      const confirmed = window.confirm(
        "This will rebuild personal-records.json from your full workout history and upload it to Dropbox. This may take a moment. Continue?"
      );
      if (!confirmed) {
        this.addLogEntry("Personal records sync cancelled", "info");
        return;
      }

      const context = "Personal Records Sync";
      const updateStatus = (message, opts = {}) => {
        this.logDropboxConsole(context, message, opts);
        this.setDropboxStatus(`${context}: ${message}`, opts);
      };

      try {
        updateStatus("Downloading latest personal-records.json...");
        await this.syncPersonalRecordsFromDropbox({ silent: true });

        updateStatus("Downloading workouts from Dropbox...");
        const cloudWorkouts = await this.dropboxManager.loadWorkouts({
          maxEntries: Infinity,
        });
        const normalizedCloud = cloudWorkouts
          .map((workout) => this.normalizeWorkout(workout))
          .filter(Boolean);

        updateStatus("Building personal records from full history...");
        if (normalizedCloud.length > 0) {
          this.buildPersonalRecordsFromWorkouts(normalizedCloud);
        } else {
          this.ensurePersonalRecordsFromHistory();
        }

        updateStatus("Uploading to Dropbox...");
        await this.syncPersonalRecordsToDropbox({ force: true, silent: true });

        updateStatus("Completed!", { color: "#2f9e44", preserveColor: true });
        this.addLogEntry("Personal records synced to Dropbox", "success");
      } catch (error) {
        const message = `Failed to sync personal records: ${error.message}`;
        this.addLogEntry(message, "error");
        updateStatus(`Error: ${error.message}`, { color: "#c92a2a" });
      }
    },

    setDropboxStatus(message, options = {}) {
      const statusDiv = document.getElementById("dropboxSyncStatus");
      if (!statusDiv) {
        return;
      }
      statusDiv.textContent = message;
      if (options.color) {
        statusDiv.style.color = options.color;
      } else if (!options.preserveColor) {
        statusDiv.style.color = "";
      }
    },

    logDropboxConsole(context, message, options = {}) {
      const prefix = `[WorkoutTime][Dropbox][${context}]`;
      const { level = "info" } = options;
      const output = `${prefix} ${message}`;
      if (level === "error") {
        console.error(output);
      } else {
        console.log(output);
      }
    },
  };

  global.VitruvianDropboxPrototype = DropboxPrototype;
})(typeof window !== "undefined" ? window : globalThis);
