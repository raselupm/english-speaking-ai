'use strict';

/**
 * System check for the first-run setup: what can this computer run, and which local model fits best?
 *
 * Detects OS, CPU, RAM, GPU (Apple Silicon unified memory / NVIDIA VRAM), free disk, Ollama, and assistant CLIs
 * (Claude Code, Codex CLI, Gemini CLI). `simulate=low|mid|high` returns made-up specs so the setup screen can be
 * checked for other kinds of computers.
 *
 * Model tiers (Ollama tags, downloads on first install – never stored in the repo):
 *   gemma3:1b  ~0.8 GB  basic   – very small PCs (4–8 GB RAM)
 *   gemma3:4b  ~3.3 GB  good    – typical laptops (8–16 GB RAM, or any CPU-only PC)
 *   gemma3:12b ~8.1 GB  great   – 16 GB+ with Apple Silicon or an NVIDIA GPU   ← best balance of quality and speed
 *   gemma3:27b ~17 GB   best    – 32 GB+ with Apple Silicon / 24 GB+ VRAM; slower replies
 * Below 4 GB RAM (or not enough disk) the recommendation is a cloud API key instead.
 */

const os = require('os');
const fs = require('fs');
const { execFile } = require('child_process');

const MODEL_TIERS = [
  { id: 'gemma3:1b', label: 'Gemma 3 1B', sizeGB: 0.8, minMemGB: 4, minVramGB: 2, quality: 'Basic', speed: 'Very fast', note: 'For older or small computers. Simple conversations.' },
  { id: 'gemma3:4b', label: 'Gemma 3 4B', sizeGB: 3.3, minMemGB: 8, minVramGB: 4, quality: 'Good', speed: 'Fast', note: 'Good for most laptops. Fast replies, simpler corrections.' },
  { id: 'gemma3:12b', label: 'Gemma 3 12B', sizeGB: 8.1, minMemGB: 16, minVramGB: 10, quality: 'Great', speed: 'Fast on Apple Silicon / GPU', note: 'Best balance: better teaching and corrections.', needsAccel: true },
  { id: 'gemma3:27b', label: 'Gemma 3 27B', sizeGB: 17, minMemGB: 32, minVramGB: 20, quality: 'Best', speed: 'Slower replies', note: 'Highest quality; replies take a few seconds longer.', needsAccel: true },
];

const HARNESSES = [
  { id: 'claude', label: 'Claude Code', bin: 'claude', versionArgs: ['--version'], tested: true },
  { id: 'codex', label: 'Codex CLI', bin: 'codex', versionArgs: ['--version'], tested: true },
  { id: 'gemini', label: 'Gemini CLI', bin: 'gemini', versionArgs: ['--version'], tested: false },
];

function run(bin, args, timeoutMs = 4000) {
  return new Promise((resolve) => {
    execFile(bin, args, { timeout: timeoutMs }, (err, stdout) => resolve(err ? null : String(stdout).trim()));
  });
}

async function detectGpu() {
  const platform = os.platform();
  if (platform === 'darwin') {
    const raw = await run('system_profiler', ['SPDisplaysDataType', '-json'], 6000);
    try {
      const gpu = JSON.parse(raw).SPDisplaysDataType[0];
      return { name: gpu.sppci_model || gpu._name, cores: gpu.sppci_cores ? Number(gpu.sppci_cores) : null, vramGB: null };
    } catch {
      return { name: null };
    }
  }
  // NVIDIA on Linux/Windows
  const nv = await run('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], 4000);
  if (nv) {
    const [name, mem] = nv.split('\n')[0].split(',').map((s) => s.trim());
    return { name, vramGB: Math.round(Number(mem) / 1024), vendor: 'nvidia' };
  }
  return { name: null };
}

function freeDiskGB(dir) {
  try {
    const s = fs.statfsSync(dir);
    return Math.round((s.bavail * s.bsize) / 1024 ** 3);
  } catch {
    return null;
  }
}

async function detectHarnesses() {
  return Promise.all(
    HARNESSES.map(async (h) => {
      const version = await run(h.bin, h.versionArgs);
      return { id: h.id, label: h.label, installed: Boolean(version), version: version ? version.split('\n')[0].slice(0, 60) : null, tested: h.tested };
    })
  );
}

async function realSpecs() {
  const cpus = os.cpus();
  const appleSilicon = os.platform() === 'darwin' && os.arch() === 'arm64';
  const gpu = await detectGpu();
  const ollama = await run(process.env.OLLAMA_BIN || 'ollama', ['--version']);
  // os.release() is the kernel version on macOS (e.g. 27.2.0) – ask for the real macOS version instead.
  const macVersion = os.platform() === 'darwin' ? await run('sw_vers', ['-productVersion']) : null;
  return {
    simulated: false,
    os: `${{ darwin: 'macOS', win32: 'Windows', linux: 'Linux' }[os.platform()] || os.platform()} ${macVersion || os.release()}`,
    platform: os.platform(),
    arch: os.arch(),
    cpu: cpus[0] ? cpus[0].model.trim() : 'unknown',
    cores: cpus.length,
    ramGB: Math.round(os.totalmem() / 1024 ** 3),
    gpu: gpu.name,
    vramGB: gpu.vramGB || null,
    appleSilicon,
    freeDiskGB: freeDiskGB(os.homedir()),
    ollama: ollama ? ollama.replace(/^ollama version is\s*/i, '').split('\n')[0] : null,
  };
}

const SIMULATED = {
  low: { os: 'Windows 10', platform: 'win32', arch: 'x64', cpu: 'Intel Core i3-6100U', cores: 4, ramGB: 4, gpu: 'Intel HD Graphics 520', vramGB: null, appleSilicon: false, freeDiskGB: 22, ollama: null },
  mid: { os: 'Windows 11', platform: 'win32', arch: 'x64', cpu: 'AMD Ryzen 5 5500U', cores: 12, ramGB: 12, gpu: 'AMD Radeon Graphics', vramGB: null, appleSilicon: false, freeDiskGB: 140, ollama: null },
  high: { os: 'Linux 6.8', platform: 'linux', arch: 'x64', cpu: 'AMD Ryzen 9 7950X', cores: 32, ramGB: 64, gpu: 'NVIDIA GeForce RTX 4090', vramGB: 24, appleSilicon: false, freeDiskGB: 900, ollama: '0.40.21' },
};

/** Pick the best local model for these specs. */
function recommend(specs) {
  const accel = specs.appleSilicon || (specs.vramGB && specs.vramGB >= 6);
  // Memory the model can use: unified memory on Apple Silicon, VRAM on NVIDIA (RAM helps a bit), RAM otherwise.
  const memGB = specs.appleSilicon ? specs.ramGB : specs.vramGB ? Math.max(specs.vramGB, Math.min(specs.ramGB / 2, specs.vramGB + 4)) : specs.ramGB;
  const disk = specs.freeDiskGB == null ? Infinity : specs.freeDiskGB;

  const tiers = MODEL_TIERS.map((t) => {
    // NVIDIA: the model must fit in graphics memory; Apple Silicon/CPU: in (unified) RAM.
    const memOk = specs.vramGB ? specs.vramGB >= t.minVramGB : specs.ramGB >= t.minMemGB;
    const diskOk = disk >= t.sizeGB * 1.5;
    const speedOk = !t.needsAccel || accel;
    let fit = 'fits';
    let reason = '';
    if (!memOk) [fit, reason] = ['too-big', specs.vramGB ? `Needs about ${t.minVramGB} GB of graphics memory` : `Needs about ${t.minMemGB} GB of memory`];
    else if (!diskOk) [fit, reason] = ['too-big', `Needs about ${Math.ceil(t.sizeGB * 1.5)} GB free disk`];
    else if (!speedOk) [fit, reason] = ['slow', 'Would be slow without Apple Silicon or a graphics card'];
    return { ...t, fit, reason };
  });

  // Best balance: 12B when it fits well, else the biggest fitting tier up to 4B (27B is offered, not pushed).
  const usable = tiers.filter((t) => t.fit === 'fits');
  let pick = usable.find((t) => t.id === 'gemma3:12b') || [...usable].reverse().find((t) => t.id !== 'gemma3:27b') || null;
  let level = 'high';
  if (!accel || memGB < 16) level = 'mid';
  if (memGB < 8 || !usable.some((t) => t.id === 'gemma3:4b')) level = 'low';

  let provider = 'ollama';
  let summary;
  if (!pick) {
    provider = 'openai';
    summary = 'This computer is too small to run a local AI model well. Use a cloud API key (e.g. OpenRouter) instead.';
  } else if (level === 'low') {
    summary = `This is a lighter computer. ${pick.label} will run, but a cloud API key gives better teaching.`;
  } else if (level === 'mid') {
    summary = `This computer can run ${pick.label} well – fast and private.`;
  } else {
    summary = `This is a powerful computer. ${pick.label} is the best balance of quality and speed${tiers.find((t) => t.id === 'gemma3:27b').fit === 'fits' ? '; 27B is available for the best quality' : ''}.`;
  }
  tiers.forEach((t) => (t.recommended = pick ? t.id === pick.id : false));
  return { level, provider, model: pick ? pick.id : null, summary, memGB: Math.round(memGB), accelerated: Boolean(accel), tiers };
}

async function check({ simulate } = {}) {
  const specs = SIMULATED[simulate] ? { ...SIMULATED[simulate], simulated: simulate } : await realSpecs();
  const harnesses = await detectHarnesses();
  return { specs, recommendation: recommend(specs), harnesses };
}

module.exports = { check, recommend, MODEL_TIERS, HARNESSES };
