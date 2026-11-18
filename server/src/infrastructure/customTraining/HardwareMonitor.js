import os from 'os';
import { execFile } from 'child_process';

function cpuSnapshot() {
  return os.cpus().map((cpu) => {
    const total = Object.values(cpu.times).reduce((sum, value) => sum + value, 0);
    return { idle: cpu.times.idle, total };
  });
}

export function cpuPercent(previous, current) {
  let idle = 0;
  let total = 0;
  current.forEach((cpu, index) => {
    idle += cpu.idle - (previous[index]?.idle || 0);
    total += cpu.total - (previous[index]?.total || 0);
  });
  if (total <= 0) return 0;
  return Math.round((1 - idle / total) * 1000) / 10;
}

export function listGpus() {
  return new Promise((resolve) => {
    execFile(
      'nvidia-smi',
      ['--query-gpu=index,name,memory.total', '--format=csv,noheader,nounits'],
      { windowsHide: true, timeout: 2500 },
      (error, stdout) => {
        if (error || !stdout) return resolve([]);
        const gpus = String(stdout)
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => {
            const [index, name, memTotal] = line.split(',').map((item) => item.trim());
            return { index: String(Number(index) || 0), name, memTotal: Number(memTotal) || 0 };
          });
        resolve(gpus);
      }
    );
  });
}

function queryNvidia() {
  return new Promise((resolve) => {
    execFile(
      'nvidia-smi',
      ['--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu', '--format=csv,noheader,nounits'],
      { windowsHide: true, timeout: 2500 },
      (error, stdout) => {
        if (error || !stdout) return resolve(null);
        const line = String(stdout).split(/\r?\n/).find((item) => item.trim());
        if (!line) return resolve(null);
        const [name, util, memUsed, memTotal, temp] = line.split(',').map((item) => item.trim());
        resolve({
          name,
          util: Number(util) || 0,
          memUsed: Number(memUsed) || 0,
          memTotal: Number(memTotal) || 0,
          temp: Number(temp) || 0
        });
      }
    );
  });
}

export class HardwareMonitor {
  constructor() {
    this.previous = cpuSnapshot();
    this.timer = null;
    this.last = null;
  }

  async sample() {
    const now = cpuSnapshot();
    const cpu = cpuPercent(this.previous, now);
    this.previous = now;
    const totalMem = os.totalmem();
    const usedMem = totalMem - os.freemem();
    const gpu = await queryNvidia();
    this.last = {
      cpu,
      ramUsed: Math.round(usedMem / (1024 * 1024)),
      ramTotal: Math.round(totalMem / (1024 * 1024)),
      gpuName: gpu?.name || null,
      gpuUtil: gpu?.util ?? null,
      gpuMemUsed: gpu?.memUsed ?? null,
      gpuMemTotal: gpu?.memTotal ?? null,
      gpuTemp: gpu?.temp ?? null,
      at: Date.now()
    };
    return this.last;
  }

  start(onSample, intervalMs = 2000) {
    this.stop();
    const tick = async () => {
      try {
        onSample(await this.sample());
      } catch {
        /* ignore a missed sample */
      }
    };
    tick();
    this.timer = setInterval(tick, intervalMs);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
