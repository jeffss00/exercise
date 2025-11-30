(function (global) {
  const shared = global.VitruvianAppShared || {};
  const {
    PLAN_SUMMARY_FLAT_AMOUNTS = [],
    PLAN_SUMMARY_PERCENT_AMOUNTS = [],
    escapeHtml = (value) => value,
  } = shared;

  const PlanSummaryPrototype = {
    setupPlanSummaryOverlay() {
      if (typeof document === "undefined") {
        return;
      }

      this._planSummaryOverlay = document.getElementById("planSummaryOverlay");
      this._planSummaryListEl = document.getElementById("planSummaryList");
      this._planSummaryTotalEl = document.getElementById("planSummaryTotal");
      this._planSummaryPlanNameEl = document.getElementById("planSummaryPlanName");
      this._planSummaryAdjustmentsEl = document.getElementById("planSummaryAdjustments");
      this._planSummaryAdjustmentsHintEl = document.getElementById("planSummaryAdjustmentsHint");
      this._planSummaryModeToggle = document.getElementById("planSummaryAdjustmentToggle");
      this._planSummaryModeToggleLabelEl = document.getElementById("planSummaryToggleLabel");
      this._planSummaryFlatUnitEl = document.getElementById("planSummaryFlatUnit");
      this._planSummaryFlatLabelEl = document.getElementById("planSummaryFlatLabel");
      this._planSummaryPercentLabelEl = document.getElementById("planSummaryPercentLabel");
      this._planSummaryPercentUnitEl = document.getElementById("planSummaryPercentUnit");
      this._planSummaryAdjustmentFeedbackEl = document.getElementById(
        "planSummaryAdjustmentFeedback",
      );
      this._planSummaryReopenBtn = document.getElementById("planSummaryReopen");

      this._planSummaryFlatSelect = document.getElementById("planSummaryFlatSelect");
      this._planSummaryPercentSelect = document.getElementById("planSummaryPercentSelect");
      this._planSummaryFlatOptions = this.populatePlanSummaryOptions(
        this._planSummaryFlatSelect,
        PLAN_SUMMARY_FLAT_AMOUNTS,
        "flat",
      );
      this._planSummaryPercentOptions = this.populatePlanSummaryOptions(
        this._planSummaryPercentSelect,
        PLAN_SUMMARY_PERCENT_AMOUNTS,
        "percent",
      );

      if (this._planSummaryAdjustmentsEl) {
        this._planSummaryFlatGroup = this._planSummaryAdjustmentsEl.querySelector(
          '[data-plan-summary-mode="flat"]',
        );
        this._planSummaryPercentGroup = this._planSummaryAdjustmentsEl.querySelector(
          '[data-plan-summary-mode="percent"]',
        );
      }

      const closeBtn = document.getElementById("planSummaryCloseBtn");
      if (closeBtn) {
        closeBtn.addEventListener("click", () => {
          this.hidePlanSummary();
        });
      }

      if (this._planSummaryFlatSelect) {
        this._planSummaryFlatSelect.addEventListener("change", () => {
          const selected = this._planSummaryFlatSelect?.selectedOptions?.[0];
          if (!selected) {
            return;
          }

          const rawValue = Number.parseFloat(selected.dataset.planSummaryFlat ?? selected.value);

          if (!Number.isFinite(rawValue) || rawValue <= 0) {
            return;
          }

          this.applyPlanSummaryAdjustment({ mode: "flat", amount: rawValue });
          this._planSummaryFlatSelect.value = "";
        });
      }

      if (this._planSummaryPercentSelect) {
        this._planSummaryPercentSelect.addEventListener("change", () => {
          const selected = this._planSummaryPercentSelect?.selectedOptions?.[0];
          if (!selected) {
            return;
          }

          const rawValue = Number.parseFloat(selected.dataset.planSummaryPercent ?? selected.value);

          if (!Number.isFinite(rawValue) || rawValue <= 0) {
            return;
          }

          this.applyPlanSummaryAdjustment({ mode: "percent", amount: rawValue });
          this._planSummaryPercentSelect.value = "";
        });
      }

      const handleModeToggle = (event) => {
        if (event) {
          event.preventDefault();
        }
        const nextMode =
          this._planSummaryActiveAdjustmentMode === "percent" ? "flat" : "percent";
        this.setPlanSummaryAdjustmentMode(nextMode, { focus: true });
      };

      if (this._planSummaryModeToggle) {
        this._planSummaryModeToggle.addEventListener("click", handleModeToggle);
        this._planSummaryModeToggle.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            handleModeToggle(event);
          }
        });
      }

      this.setPlanSummaryAdjustmentMode("flat");

      if (this._planSummaryReopenBtn) {
        this._planSummaryReopenBtn.addEventListener("click", () => {
          this.presentPlanSummary();
        });
      }

      if (this._planSummaryOverlay) {
        this._planSummaryOverlay.addEventListener("click", (event) => {
          if (event.target === this._planSummaryOverlay) {
            this.hidePlanSummary();
          }
        });

        this._planSummaryOverlay.addEventListener("pointerdown", (event) => {
          if (event.target === this._planSummaryOverlay) {
            this.hidePlanSummary();
          }
        });
      }

      if (typeof document !== "undefined") {
        document.addEventListener("keydown", (event) => {
          if (
            event.key === "Escape" &&
            this._planSummaryOverlay?.classList.contains("is-visible")
          ) {
            this.hidePlanSummary();
          }
        });
      }

      this.updatePlanSummaryReopenVisibility();
    },

    hidePlanSummary() {
      if (!this._planSummaryOverlay) {
        return;
      }

      this._planSummaryOverlay.classList.remove("is-visible");
      this._planSummaryOverlay.setAttribute("aria-hidden", "true");
      this.updatePlanSummaryReopenVisibility();
    },

    updatePlanSummaryReopenVisibility() {
      const button = this._planSummaryReopenBtn;
      if (!button) {
        return;
      }

      const hasSummary =
        !!this._lastPlanSummary &&
        Array.isArray(this._lastPlanSummary.sets) &&
        this._lastPlanSummary.sets.length > 0;
      const overlayVisible = this._planSummaryOverlay?.classList.contains("is-visible");

      if (hasSummary && !overlayVisible) {
        button.classList.add("is-visible");
        button.setAttribute("aria-hidden", "false");
      } else {
        button.classList.remove("is-visible");
        button.setAttribute("aria-hidden", "true");
      }
    },

    resetPlanSummaryAdjustments() {
      this.showPlanSummaryAdjustmentFeedback("");
      if (this._planSummaryFlatSelect) {
        this._planSummaryFlatSelect.value = "";
      }
      if (this._planSummaryPercentSelect) {
        this._planSummaryPercentSelect.value = "";
      }
    },

    showPlanSummaryAdjustmentFeedback(message, variant = null) {
      const feedbackEl = this._planSummaryAdjustmentFeedbackEl;
      if (!feedbackEl) {
        return;
      }

      feedbackEl.textContent = message || "";
      feedbackEl.classList.remove(
        "plan-summary-adjustment__feedback--success",
        "plan-summary-adjustment__feedback--error",
      );

      if (variant === "success") {
        feedbackEl.classList.add("plan-summary-adjustment__feedback--success");
      } else if (variant === "error") {
        feedbackEl.classList.add("plan-summary-adjustment__feedback--error");
      }
    },

    preparePlanSummaryAdjustments(unit = this.weightUnit) {
      const normalizedUnit = unit === "lb" ? "lb" : "kg";
      this._planSummaryDisplayUnit = normalizedUnit;

      if (this._planSummaryFlatSelect) {
        this._planSummaryFlatSelect.value = "";
      }

      if (this._planSummaryPercentSelect) {
        this._planSummaryPercentSelect.value = "";
      }

      if (this._planSummaryFlatUnitEl) {
        this._planSummaryFlatUnitEl.textContent = normalizedUnit;
      }

      if (this._planSummaryAdjustmentsHintEl) {
        const friendly = this.getFriendlyUnitLabel(normalizedUnit);
        this._planSummaryAdjustmentsHintEl.textContent = `Increase every weighted set for this plan by a flat amount in ${friendly} or by a percentage.`;
      }

      const decimals = this.getLoadDisplayDecimalsForUnit(normalizedUnit);

      this._planSummaryFlatOptions.forEach((option) => {
        if (!option) {
          return;
        }
        const baseValue = Number.parseFloat(option.dataset.planSummaryFlat);
        if (!Number.isFinite(baseValue) || baseValue <= 0) {
          return;
        }
        const formatted = Number.parseFloat(baseValue.toFixed(decimals)).toString();
        option.textContent = formatted;
        option.value = formatted;
      });

      this._planSummaryPercentOptions.forEach((option) => {
        if (!option) {
          return;
        }
        const baseValue = Number.parseFloat(option.dataset.planSummaryPercent);
        if (!Number.isFinite(baseValue) || baseValue <= 0) {
          return;
        }
        const formatted = Number.parseFloat(baseValue.toFixed(1)).toString();
        option.textContent = formatted;
        option.value = formatted;
      });

      const hasWeightedExercises = Array.isArray(this.planItems)
        ? this.planItems.some((item) => item && item.type === "exercise")
        : false;

      const disableAdjustments = !hasWeightedExercises;

      if (this._planSummaryAdjustmentsEl) {
        this._planSummaryAdjustmentsEl.toggleAttribute("data-disabled", disableAdjustments);
      }

      if (this._planSummaryFlatSelect) {
        this._planSummaryFlatSelect.disabled = disableAdjustments;
        this._planSummaryFlatSelect.setAttribute(
          "aria-disabled",
          disableAdjustments ? "true" : "false",
        );
      }

      this._planSummaryFlatOptions.forEach((option) => {
        if (!option) {
          return;
        }
        option.disabled = disableAdjustments;
      });

      if (this._planSummaryPercentSelect) {
        this._planSummaryPercentSelect.disabled = disableAdjustments;
        this._planSummaryPercentSelect.setAttribute(
          "aria-disabled",
          disableAdjustments ? "true" : "false",
        );
      }

      this._planSummaryPercentOptions.forEach((option) => {
        if (!option) {
          return;
        }
        option.disabled = disableAdjustments;
      });

      if (this._planSummaryModeToggle) {
        this._planSummaryModeToggle.disabled = disableAdjustments;
        this._planSummaryModeToggle.setAttribute(
          "aria-disabled",
          disableAdjustments ? "true" : "false",
        );
      }

      if (this._planSummaryAdjustmentsEl && !disableAdjustments) {
        const mode =
          this._planSummaryActiveAdjustmentMode === "percent" ? "percent" : "flat";
        this._planSummaryAdjustmentsEl.dataset.activeMode = mode;
      }

      if (disableAdjustments && this._planSummaryAdjustmentsHintEl) {
        this._planSummaryAdjustmentsHintEl.textContent =
          "Add at least one weighted exercise to adjust your next plan.";
      }
    },

    populatePlanSummaryOptions(selectElement, values, mode = "flat") {
      if (!selectElement || !Array.isArray(values) || values.length === 0) {
        return [];
      }

      const normalizedMode = mode === "percent" ? "percent" : "flat";
      const dataAttribute = `data-plan-summary-${normalizedMode}`;
      selectElement.querySelectorAll(`option[${dataAttribute}]`).forEach((option) => option.remove());

      const doc = selectElement.ownerDocument || document;
      const createdOptions = [];

      values.forEach((value) => {
        const numericValue = Number(value);
        if (!Number.isFinite(numericValue) || numericValue <= 0) {
          return;
        }

        const textValue = numericValue.toString();
        const option = doc.createElement("option");
        option.value = textValue;
        option.textContent = textValue;
        option.setAttribute(dataAttribute, textValue);
        selectElement.appendChild(option);
        createdOptions.push(option);
      });

      return createdOptions;
    },

    setPlanSummaryAdjustmentMode(mode = "flat", options = {}) {
      const normalized = mode === "percent" ? "percent" : "flat";
      this._planSummaryActiveAdjustmentMode = normalized;

      if (this._planSummaryAdjustmentsEl) {
        this._planSummaryAdjustmentsEl.dataset.activeMode = normalized;
      }

      if (this._planSummaryModeToggle) {
        this._planSummaryModeToggle.dataset.activeMode = normalized;
        const nextMode = normalized === "flat" ? "percent" : "flat";
        const label =
          normalized === "flat"
            ? "Weight adjustments selected. Switch to percent adjustments."
            : "Percent adjustments selected. Switch to weight adjustments.";
        this._planSummaryModeToggle.setAttribute("aria-label", label);
        this._planSummaryModeToggle.setAttribute("title", label);
        this._planSummaryModeToggle.setAttribute(
          "aria-pressed",
          normalized === "percent" ? "true" : "false",
        );
      }

      if (this._planSummaryModeToggleLabelEl) {
        this._planSummaryModeToggleLabelEl.textContent =
          normalized === "flat" ? "Weight adjustments" : "Percent adjustments";
      }

      if (this._planSummaryFlatGroup) {
        this._planSummaryFlatGroup.hidden = normalized !== "flat";
      }

      if (this._planSummaryPercentGroup) {
        this._planSummaryPercentGroup.hidden = normalized !== "percent";
      }

      if (options.focus) {
        if (normalized === "flat" && this._planSummaryFlatSelect) {
          this._planSummaryFlatSelect.focus();
        } else if (normalized === "percent" && this._planSummaryPercentSelect) {
          this._planSummaryPercentSelect.focus();
        }
      }
    },

    capturePlanSourceInfo() {
      const items = Array.isArray(this.planItems) ? this.planItems : [];
      return {
        loadedName: this._loadedPlanName || null,
        itemCount: items.length,
        signature: this.computePlanItemsSignature(items),
      };
    },

    computePlanItemsSignature(items) {
      if (!Array.isArray(items)) {
        return null;
      }
      if (items.length === 0) {
        return "empty";
      }
      try {
        const canonical = this.canonicalizePlanValue(items);
        const json = JSON.stringify(canonical);
        let hash = 0;
        for (let i = 0; i < json.length; i += 1) {
          hash = (hash * 31 + json.charCodeAt(i)) >>> 0;
        }
        return hash.toString(16);
      } catch (error) {
        console.warn("Failed to compute plan signature", error);
        return null;
      }
    },

    canonicalizePlanValue(value) {
      if (value === null || value === undefined) {
        return null;
      }
      if (Array.isArray(value)) {
        return value.map((entry) => this.canonicalizePlanValue(entry));
      }
      if (typeof value === "object") {
        const result = {};
        Object.keys(value)
          .sort()
          .forEach((key) => {
            const current = value[key];
            if (typeof current === "function") {
              return;
            }
            result[key] = this.canonicalizePlanValue(current);
          });
        return result;
      }
      if (typeof value === "number" && !Number.isFinite(value)) {
        return null;
      }
      return value;
    },

    isPlanSourceMatching(a, b) {
      if (!a || !b) {
        return false;
      }
      if (a.signature && b.signature) {
        return a.signature === b.signature;
      }
      if (!a.signature && !b.signature) {
        return a.itemCount === b.itemCount && a.loadedName === b.loadedName;
      }
      return false;
    },

    applyPlanSummaryAdjustment(options = {}) {
      const mode = options.mode === "percent" ? "percent" : "flat";

      const summary = this._lastPlanSummary;
      if (!summary || !Array.isArray(summary.sets) || summary.sets.length === 0) {
        this.showPlanSummaryAdjustmentFeedback(
          "Run a workout plan to adjust the next session.",
          "error",
        );
        return;
      }

      if (!Array.isArray(this.planItems) || this.planItems.length === 0) {
        this.showPlanSummaryAdjustmentFeedback(
          "No saved plan is loaded to adjust.",
          "error",
        );
        return;
      }

      const sourceInfo = this._planSummarySource;
      const currentSource = this.capturePlanSourceInfo();
      if (!this.isPlanSourceMatching(sourceInfo, currentSource)) {
        const label = summary.planName || sourceInfo?.loadedName || "this plan";
        this.showPlanSummaryAdjustmentFeedback(
          `Load "${label}" so it matches the completed workout before applying adjustments.`,
          "error",
        );
        return;
      }

      const unit = this._planSummaryDisplayUnit || summary.unit || this.weightUnit;
      const normalizedUnit = unit === "lb" ? "lb" : "kg";

      if (mode === "flat") {
        const rawValue = Number.parseFloat(options.amount);
        if (!Number.isFinite(rawValue) || rawValue <= 0) {
          this.showPlanSummaryAdjustmentFeedback(
            `Select an amount of ${this.getFriendlyUnitLabel(normalizedUnit)} to add.`,
            "error",
          );
          return;
        }

        const deltaKg = this.convertDisplayToKg(rawValue, normalizedUnit);
        if (!Number.isFinite(deltaKg) || deltaKg <= 0) {
          this.showPlanSummaryAdjustmentFeedback(
            "That amount could not be converted to a weight.",
            "error",
          );
          return;
        }

        const adjustedCount = this.adjustPlanWeightsByDelta(deltaKg);
        if (adjustedCount > 0) {
          const decimals = this.getLoadDisplayDecimalsForUnit(normalizedUnit);
          const amountText = parseFloat(rawValue.toFixed(decimals)).toString();
          const formattedDelta = `${amountText} ${this.getUnitLabel(normalizedUnit)}`;
          this.showPlanSummaryAdjustmentFeedback(
            `Added ${formattedDelta} per cable to ${adjustedCount} set${
              adjustedCount === 1 ? "" : "s"
            }.`,
            "success",
          );
          this._planSummarySource = this.capturePlanSourceInfo();
        } else {
          this.showPlanSummaryAdjustmentFeedback(
            "No weighted sets were available to adjust.",
            "error",
          );
        }
        return;
      }

      const rawPercent = Number.parseFloat(options.amount);
      if (!Number.isFinite(rawPercent) || rawPercent <= 0) {
        this.showPlanSummaryAdjustmentFeedback(
          "Select a percentage to increase your loads.",
          "error",
        );
        return;
      }

      const adjustedCount = this.adjustPlanWeightsByPercent(rawPercent);
      if (adjustedCount > 0) {
        const percentText = parseFloat(rawPercent.toFixed(1)).toString();
        this.showPlanSummaryAdjustmentFeedback(
          `Increased ${adjustedCount} set${
            adjustedCount === 1 ? "" : "s"
          } by ${percentText} percent per cable.`,
          "success",
        );
        this._planSummarySource = this.capturePlanSourceInfo();
      } else {
        this.showPlanSummaryAdjustmentFeedback(
          "No weighted sets were available to adjust.",
          "error",
        );
      }
    },

    adjustPlanWeightsByDelta(deltaKg) {
      if (!Number.isFinite(deltaKg) || deltaKg <= 0) {
        return 0;
      }

      let updated = 0;

      for (const item of this.planItems || []) {
        if (!item || item.type !== "exercise") {
          continue;
        }

        const current = Number(item.perCableKg);
        if (!Number.isFinite(current)) {
          continue;
        }

        const next = Math.max(0, current + deltaKg);
        if (Math.abs(next - current) < 1e-6) {
          continue;
        }

        item.perCableKg = next;
        updated += 1;
      }

      if (updated > 0) {
        this.afterPlanWeightsAdjusted();
        const displayUnit = this._planSummaryDisplayUnit || this.weightUnit;
        const deltaDisplay = this.convertKgToDisplay(deltaKg, displayUnit);
        const unitLabel = this.getUnitLabel(displayUnit);
        const decimals = this.getLoadDisplayDecimalsForUnit(displayUnit);
        const amountText = Number.isFinite(deltaDisplay)
          ? parseFloat(deltaDisplay.toFixed(decimals)).toString()
          : "";
        this.addLogEntry(
          `Plan weights increased by ${amountText} ${unitLabel} per cable for ${updated} set${
            updated === 1 ? "" : "s"
          }.`,
          "success",
        );
      }

      return updated;
    },

    adjustPlanWeightsByPercent(percent) {
      if (!Number.isFinite(percent) || percent <= 0) {
        return 0;
      }

      let updated = 0;
      const multiplier = 1 + percent / 100;

      for (const item of this.planItems || []) {
        if (!item || item.type !== "exercise") {
          continue;
        }

        const current = Number(item.perCableKg);
        if (!Number.isFinite(current)) {
          continue;
        }

        const next = Math.max(0, current * multiplier);
        if (Math.abs(next - current) < 1e-6) {
          continue;
        }

        item.perCableKg = next;
        updated += 1;
      }

      if (updated > 0) {
        this.afterPlanWeightsAdjusted();
        const percentText = parseFloat(percent.toFixed(1)).toString();
        this.addLogEntry(
          `Plan weights increased by ${percentText}% per cable for ${updated} set${
            updated === 1 ? "" : "s"
          }.`,
          "success",
        );
      }

      return updated;
    },

    afterPlanWeightsAdjusted() {
      this.ensurePlanItemsRepresentUnit(this.planItems, this.weightUnit);
      this.renderPlanUI();

      const planName = this._loadedPlanName;
      if (planName) {
        const saved = this.savePlanLocally(planName, this.planItems);
        if (saved && this.dropboxManager?.isConnected) {
          this.syncPlanToDropbox(planName, this.planItems, {
            silent: true,
            suppressError: true,
          });
        }
      }
    },

    presentPlanSummary(summary) {
      if (!this._planSummaryOverlay) {
        return;
      }

      const data = summary || this._lastPlanSummary;
      if (!data || !Array.isArray(data.sets) || data.sets.length === 0) {
        this.hidePlanSummary();
        return;
      }

      const displayUnit = data.unit || this.weightUnit;
      this._planSummaryDisplayUnit = displayUnit === "lb" ? "lb" : "kg";

      if (this._planSummaryPlanNameEl) {
        this._planSummaryPlanNameEl.textContent = data.planName || "";
      }

      if (this._planSummaryListEl) {
        this._planSummaryListEl.innerHTML = "";

        let overallKg = 0;

        data.sets.forEach((entry, index) => {
          if (!entry) return;

          const itemEl = document.createElement("div");
          itemEl.className = "plan-summary-item";

          const entryType = entry.itemType || "exercise";
          const entryName = entry.name || (entryType === "echo" ? "Echo Mode" : `Set ${index + 1}`);

          const header = document.createElement("div");
          header.className = "plan-summary-item__header";

          const nameEl = document.createElement("div");
          nameEl.className = "plan-summary-item__name";
          nameEl.textContent = entryName;
          header.appendChild(nameEl);

          if (entry.pr) {
            const prEl = document.createElement("div");
            prEl.className = "plan-summary-item__pr";
            prEl.innerHTML = `<i class="bi bi-star-fill" aria-hidden="true"></i><span>PR</span>`;
            if (entry.prDetails?.label) {
              prEl.title = entry.prDetails.label;
            }
            header.appendChild(prEl);
          }

          itemEl.appendChild(header);

          const metaParts = [];
          const setNumber = Number(entry.setNumber);
          const totalSets = Number(entry.totalSets);
          const hasSetNumber = Number.isFinite(setNumber) && setNumber > 0;
          const hasTotalSets = Number.isFinite(totalSets) && totalSets > 0;

          if (hasSetNumber && hasTotalSets) {
            metaParts.push(`Set ${setNumber}/${totalSets}`);
          } else if (hasSetNumber) {
            metaParts.push(`Set ${setNumber}`);
          }

          if (entry.isUnlimited) {
            metaParts.push("Reps: Unlimited");
          } else if (Number.isFinite(Number(entry.reps))) {
            const repsValue = Math.max(0, Number(entry.reps));
            metaParts.push(`Reps: ${repsValue}`);
          }

          if (metaParts.length) {
            const meta = document.createElement("div");
            meta.className = "plan-summary-item__meta";
            metaParts.forEach((part) => {
              const span = document.createElement("span");
              span.textContent = part;
              meta.appendChild(span);
            });
            itemEl.appendChild(meta);
          }

          const detailsParts = [];
          const weightKg = Number(entry.weightKg);
          const hasWeight = Number.isFinite(weightKg) && weightKg > 0;
          if (hasWeight) {
            detailsParts.push(
              `Weight: ${this.formatWeightWithUnit(
                weightKg,
                undefined,
                this._planSummaryDisplayUnit,
              )} per cable`,
            );
          } else if (Number.isFinite(weightKg) && weightKg === 0) {
            detailsParts.push("Weight: Adaptive");
          }

          const cables = Number(entry.cables);
          if (Number.isFinite(cables) && cables > 0) {
            detailsParts.push(`Cables: ${cables}`);
          }

          const totalLoadKg =
            hasWeight && Number.isFinite(cables) && cables > 0 ? weightKg * cables : null;
          if (totalLoadKg !== null) {
            detailsParts.push(
              `Total load: ${this.formatWeightWithUnit(
                totalLoadKg,
                undefined,
                this._planSummaryDisplayUnit,
              )}`,
            );
          }

          if (detailsParts.length) {
            const details = document.createElement("div");
            details.className = "plan-summary-item__details";
            detailsParts.forEach((part) => {
              const span = document.createElement("span");
              span.textContent = part;
              details.appendChild(span);
            });
            itemEl.appendChild(details);
          }

          if (entry.pr && entry.prDetails) {
            const prDetailsEl = document.createElement("div");
            prDetailsEl.className = "plan-summary-item__pr-details";

            const previousBestKg = Number.isFinite(entry.prDetails.previousBestKg)
              ? entry.prDetails.previousBestKg
              : null;
            const currentBestKg = Number.isFinite(entry.prDetails.currentKg)
              ? entry.prDetails.currentKg
              : null;
            const deltaKg = Number.isFinite(entry.prDetails.deltaKg)
              ? entry.prDetails.deltaKg
              : null;
            const deltaPct = Number.isFinite(entry.prDetails.deltaPct)
              ? entry.prDetails.deltaPct
              : null;

            const previousDisplay =
              previousBestKg && previousBestKg > 0
                ? this.formatWeightWithUnit(
                    previousBestKg,
                    undefined,
                    this._planSummaryDisplayUnit,
                  )
                : "—";
            const currentDisplay =
              currentBestKg !== null
                ? this.formatWeightWithUnit(
                    currentBestKg,
                    undefined,
                    this._planSummaryDisplayUnit,
                  )
                : "—";

            const deltaParts = [];
            if (deltaKg !== null) {
              const diffValue = this.formatWeightWithUnit(
                Math.abs(deltaKg),
                undefined,
                this._planSummaryDisplayUnit,
              );
              if (diffValue) {
                const diffSign = deltaKg >= 0 ? "+" : "−";
                deltaParts.push(`${diffSign}${diffValue}`);
              }
            }
            if (deltaPct !== null) {
              const pctSign = deltaPct >= 0 ? "+" : "−";
              deltaParts.push(`${pctSign}${Math.abs(deltaPct).toFixed(1)}%`);
            }

            let detailText = `Previous best: ${previousDisplay} → ${currentDisplay}`;
            if (deltaParts.length) {
              detailText += ` (${deltaParts.join(", ")})`;
            }

            prDetailsEl.textContent = detailText;
            itemEl.appendChild(prDetailsEl);
          }

          const loadEl = document.createElement("div");
          loadEl.className = "plan-summary-item__load";
          const volumeKg = Number(entry.volumeKg);
          if (!entry.isUnlimited && Number.isFinite(volumeKg) && volumeKg > 0) {
            loadEl.textContent = `Total volume lifted: ${this.formatWeightWithUnit(
              volumeKg,
              undefined,
              this._planSummaryDisplayUnit,
            )}`;
            overallKg += volumeKg;
          } else {
            loadEl.textContent = "Total volume lifted: —";
          }
          itemEl.appendChild(loadEl);

          this._planSummaryListEl.appendChild(itemEl);
        });

        if (this._planSummaryTotalEl) {
          if (overallKg > 0) {
            this._planSummaryTotalEl.textContent = `Total volume across sets: ${this.formatWeightWithUnit(
              overallKg,
              undefined,
              this._planSummaryDisplayUnit,
            )}`;
          } else {
            this._planSummaryTotalEl.textContent = "Total volume across sets: —";
          }
        }
      }

      this._planSummaryOverlay.classList.add("is-visible");
      this._planSummaryOverlay.setAttribute("aria-hidden", "false");

      const closeBtn = document.getElementById("planSummaryCloseBtn");
      closeBtn?.focus({ preventScroll: true });
      this.preparePlanSummaryAdjustments(this._planSummaryDisplayUnit);
      this.resetPlanSummaryAdjustments();
      this.setPlanSummaryAdjustmentMode("flat");
      this.updatePlanSummaryReopenVisibility();
    },

    initializePlanSummary() {
      this._planSummaryData = {
        startedAt: Date.now(),
        planName: this.getActivePlanDisplayName(),
        sets: [],
        unit: this.weightUnit,
      };
      this._lastPlanSummary = null;
      this._planSummaryDisplayUnit = null;
      this._planSummarySource = this.capturePlanSourceInfo();
      this.hidePlanSummary();
      this.resetPlanSummaryAdjustments();
      this.updatePlanSummaryReopenVisibility();
    },

    recordPlanSetResult(workout, meta = {}) {
      if (!this._planSummaryData || !workout) {
        return;
      }

      this._planSummaryData.unit = this.weightUnit;

      const entryMeta = meta.completedEntry || null;
      const planItem = entryMeta ? this.planItems?.[entryMeta.itemIndex] : null;

      const name =
        entryMeta?.name ||
        planItem?.name ||
        workout.setName ||
        (workout.itemType === "echo" ? "Echo Mode" : "Exercise");

      const itemType = entryMeta?.type || planItem?.type || workout.itemType || "exercise";
      const isEcho = itemType === "echo";
      const totalSets = Number(entryMeta?.totalSets || planItem?.sets) || null;
      const setNumber = entryMeta?.set ?? workout.setNumber ?? null;
      const cablesValue = Number(entryMeta?.cables || planItem?.cables);
      const cables = Number.isFinite(cablesValue) && cablesValue > 0 ? cablesValue : 2;

      const weightPerCableKg =
        Number.isFinite(workout.weightKg) && workout.weightKg > 0
          ? workout.weightKg
          : Number(entryMeta?.perCableKg || planItem?.perCableKg) || 0;

      const planNumberOfReps = Number(planItem?.reps);
      const completedReps = Number.isFinite(workout.reps) ? workout.reps : planNumberOfReps;
      const unlimited =
        isEcho ||
        Boolean(planItem?.justLift) ||
        (!Number.isFinite(completedReps) &&
          (!Number.isFinite(planNumberOfReps) || planNumberOfReps <= 0)) ||
        (Number.isFinite(planNumberOfReps) && planNumberOfReps <= 0);

      const repsValue = unlimited ? 0 : Math.max(0, completedReps || 0);
      const volumeKg = unlimited ? 0 : weightPerCableKg * cables * repsValue;

      const prInfo = meta.prInfo || null;
      const prDetails =
        prInfo?.status === "new"
          ? {
              label: prInfo.label || name,
              previousBestKg: Number.isFinite(prInfo.previousBestKg)
                ? prInfo.previousBestKg
                : prInfo.previousBestKg || 0,
              currentKg: Number.isFinite(prInfo.currentKg) ? prInfo.currentKg : 0,
              deltaKg: Number.isFinite(prInfo.deltaKg) ? prInfo.deltaKg : null,
              deltaPct: Number.isFinite(prInfo.deltaPct) ? prInfo.deltaPct : null,
            }
          : null;

      this._planSummaryData.sets.push({
        name,
        itemType,
        setNumber,
        totalSets,
        reps: repsValue,
        isUnlimited: unlimited,
        weightKg: weightPerCableKg,
        cables,
        volumeKg,
        pr: prInfo?.status === "new",
        prDetails,
      });
    },

    finalizePlanSummary() {
      if (!this._planSummaryData) {
        return this._lastPlanSummary;
      }

      const snapshot = {
        ...this._planSummaryData,
        sets: [...this._planSummaryData.sets],
        finishedAt: Date.now(),
      };

      snapshot.unit = snapshot.unit || this.weightUnit;

      this._planSummaryData = null;
      this._lastPlanSummary = snapshot;
      return snapshot;
    },

    onPlanRestStateChange() {
      this.updatePlanSetIndicator();
    },

    updatePlanSetIndicator() {
      const els = this._planIndicatorEls;
      if (!els || !els.container || !els.name || !els.set || !els.reps) {
        return;
      }

      if (!this.planActive || !Array.isArray(this.planTimeline) || !this.planTimeline.length) {
        els.container.classList.add("is-hidden");
        els.name.textContent = "";
        els.set.textContent = "";
        els.reps.textContent = "";
        return;
      }

      let entry = this._activePlanEntry || null;
      if (!entry && this.planTimelineIndex < this.planTimeline.length) {
        entry = this.planTimeline[this.planTimelineIndex];
      }

      const item = entry ? this.planItems?.[entry.itemIndex] : null;
      if (!entry || !item) {
        els.container.classList.add("is-hidden");
        els.name.textContent = "";
        els.set.textContent = "";
        els.reps.textContent = "";
        return;
      }

      const name = item.name || (item.type === "echo" ? "Echo Mode" : "Exercise");
      els.name.textContent = name;

      const totalSets = Math.max(1, Number(item.sets) || 1);
      const setText = `Set ${entry.set} of ${totalSets}`;
      els.set.textContent = setText;

      const planReps = Number(item.reps);
      const unlimited =
        item.type === "echo" ||
        Boolean(item.justLift) ||
        (Number.isFinite(planReps) && planReps <= 0) ||
        !Number.isFinite(planReps);
      let repsText = "";
      if (unlimited) {
        repsText = "Unlimited reps";
      } else if (planReps > 0) {
        repsText = `${planReps} reps`;
      }

      els.reps.textContent = repsText ? `• ${repsText}` : "";
      els.container.classList.remove("is-hidden");
    },

    getActivePlanDisplayName() {
      if (typeof document === "undefined") {
        return "Workout Plan";
      }

      const nameInput = document.getElementById("planNameInput");
      const typedName = nameInput?.value?.trim();
      if (typedName) {
        return typedName;
      }

      const select = document.getElementById("planSelect");
      const option = select?.selectedOptions?.[0];
      const selectedName = option?.textContent?.trim();
      if (selectedName) {
        return selectedName;
      }

      return "Workout Plan";
    },

    updateCurrentSetLabel() {
      if (typeof document === "undefined") {
        return;
      }

      const label = document.getElementById("currentSetName");
      if (!label) {
        return;
      }

      if (this.planActive && this.planCursor && this.planItems[this.planCursor.index]) {
        const planItem = this.planItems[this.planCursor.index];
        label.textContent =
          planItem.name || (planItem.type === "echo" ? "Echo Mode" : "Plan Set");
        return;
      }

      if (this.currentWorkout) {
        if (this.currentWorkout.setName) {
          label.textContent = this.currentWorkout.setName;
        } else {
          label.textContent = "Live Set";
        }
        return;
      }

      label.textContent = "\u00a0";
    },
  };

  global.VitruvianPlanSummaryPrototype = PlanSummaryPrototype;
})(typeof window !== "undefined" ? window : globalThis);

