// device-mock.js - Mock Vitruvian device for simulation

class MockVitruvianDevice {
  constructor() {
    this.isConnected = false;
    this.onLog = null;
    this.propertyListeners = [];
    this.repListeners = [];
    this.monitorListeners = [];
    
    // Simulation state
    this.simulationInterval = null;
    this.currentLoadA = 0;
    this.currentLoadB = 0;
    this.currentPosA = 0;
    this.currentPosB = 0;
    this.targetWeight = 0;
    this.isProgramRunning = false;
    this.programStartTime = 0;
    
    // Physics simulation
    this.repDuration = 4000; // ms per rep
    this.rangeOfMotion = 600; // mm
    this.minPos = 100;
  }

  log(message, type = "info") {
    console.log(`[MockDevice][${type}] ${message}`);
    if (this.onLog) {
      this.onLog(message, type);
    }
  }

  async connect() {
    this.log("Connecting to Mock Device...", "info");
    await new Promise(resolve => setTimeout(resolve, 500)); // Simulate delay
    this.isConnected = true;
    this.log("Connected to Mock Device!", "success");
    return true;
  }

  async disconnect() {
    this.log("Disconnecting Mock Device...", "info");
    this.stopSimulation();
    this.isConnected = false;
    this.log("Disconnected.", "info");
  }

  // Event Listeners
  onProperty(callback) {
    this.propertyListeners.push(callback);
  }

  onRep(callback) {
    this.repListeners.push(callback);
  }

  onMonitor(callback) {
    this.monitorListeners.push(callback);
  }

  // Command Simulation
  async startProgram(params) {
    this.log(`Starting program with params: ${JSON.stringify(params)}`, "info");
    this.isProgramRunning = true;
    this.programStartTime = Date.now();
    this.targetWeight = params.weight || 0; // Base weight
    
    // Start simulation loop if not already running
    this.startSimulation();
  }

  async startEcho(params) {
    this.log(`Starting Echo with params: ${JSON.stringify(params)}`, "info");
    this.isProgramRunning = true;
    this.programStartTime = Date.now();
    this.targetWeight = 0; // Echo is adaptive, but we'll simulate some load
    this.startSimulation();
  }

  async stopProgram() {
    this.log("Stopping program", "info");
    this.isProgramRunning = false;
    this.currentLoadA = 0;
    this.currentLoadB = 0;
  }

  async updateProgramWeights(weights, options = {}) {
    if (!options.silent) {
      this.log(`Updating weights: ${JSON.stringify(weights)}`, "info");
    }
    if (weights.perCableKg !== undefined) {
      this.targetWeight = weights.perCableKg;
    }
  }

  // Simulation Logic
  startSimulation() {
    if (this.simulationInterval) clearInterval(this.simulationInterval);
    
    this.simulationInterval = setInterval(() => {
      this.updateSimulation();
    }, 100); // 10Hz update
  }

  stopSimulation() {
    if (this.simulationInterval) {
      clearInterval(this.simulationInterval);
      this.simulationInterval = null;
    }
  }

  updateSimulation() {
    if (!this.isConnected) return;

    const now = Date.now();
    
    // Simulate movement (Sine wave)
    if (this.isProgramRunning) {
      const elapsed = now - this.programStartTime;
      const phase = (elapsed % this.repDuration) / this.repDuration;
      const sine = Math.sin(phase * Math.PI * 2);
      
      // Map sine -1..1 to 0..1 (bottom to top to bottom)
      // Actually standard rep is bottom -> top -> bottom
      // Let's say 0 is bottom, 1 is top.
      // sin(-PI/2) = -1 (bottom), sin(PI/2) = 1 (top)
      const normalizedPos = (Math.sin((phase * Math.PI * 2) - Math.PI/2) + 1) / 2;
      
      this.currentPosA = this.minPos + (normalizedPos * this.rangeOfMotion);
      this.currentPosB = this.currentPosA; // Sync cables for simplicity

      // Simulate Load
      // Load is roughly target weight, maybe slightly fluctuating
      // If resistance bands are active, targetWeight includes them, so we just follow targetWeight
      // We add a little noise
      const noise = (Math.random() - 0.5) * 0.5;
      this.currentLoadA = Math.max(0, this.targetWeight + noise);
      this.currentLoadB = Math.max(0, this.targetWeight + noise);
    } else {
      // Idle
      this.currentLoadA = 0;
      this.currentLoadB = 0;
    }

    // Emit Monitor Data
    const sample = {
      timestamp: now,
      loadA: this.currentLoadA,
      loadB: this.currentLoadB,
      posA: this.currentPosA,
      posB: this.currentPosB,
      velocityA: 0,
      velocityB: 0
    };

    this.monitorListeners.forEach(cb => cb(sample));
  }
}

// Export to global scope
window.MockVitruvianDevice = MockVitruvianDevice;
