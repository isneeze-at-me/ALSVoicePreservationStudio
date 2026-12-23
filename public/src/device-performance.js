// Initial model recommendation only: these synthetic workloads are not Whisper inference.
export const PERFORMANCE_KEY = "alsvoice-device-performance-v1";
export const TEST_TIMEOUT_MS = 5000;

export function recommendModel({ cpuGflops, gpuGflops = 0, memoryGB = 0 }) {
  if (!Number.isFinite(cpuGflops) || cpuGflops <= 0) return null;
  // Unknown RAM is not evidence of abundant memory. Prefer conservative models.
  const memory = Number.isFinite(memoryGB) && memoryGB > 0 ? memoryGB : 0;
  if (memory >= 8 && gpuGflops >= 150) return { model: "small", backend: "webgpu" };
  if (memory >= 4 && gpuGflops >= 30) return { model: "base", backend: "webgpu" };
  if (memory >= 4 && cpuGflops >= 1.2) return { model: "base", backend: "wasm" };
  return { model: "tiny", backend: "wasm" };
}

export function runDeviceBenchmark({ WorkerClass = globalThis.Worker, timeoutMs = TEST_TIMEOUT_MS } = {}) {
  return new Promise(resolve => {
    let worker, timer, finished = false;
    const finish = result => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      worker?.terminate();
      resolve(result);
    };
    try {
      worker = new WorkerClass(new URL("./device-performance-worker.js?v=1", import.meta.url), { type: "module" });
      let cpuResult = null;
      worker.onmessage = ({ data }) => {
        if (!data || !Number.isFinite(data.cpuGflops) || data.cpuGflops <= 0) return;
        if (data.stage === "cpu") cpuResult = data;
        if (data.stage === "complete") finish(data);
      };
      // A stalled GPU check must not discard a valid CPU measurement.
      timer = setTimeout(() => finish(cpuResult), timeoutMs);
      worker.onerror = () => finish(cpuResult);
      worker.onmessageerror = () => finish(cpuResult);
    } catch { finish(null); }
  });
}

export async function checkDevicePerformance(status, storage, options) {
  if (!status) return null;
  status.hidden = false;
  status.textContent = "Checking device performance for local speech transcription…";
  const measured = await runDeviceBenchmark(options);
  const result = measured && recommendModel(measured);
  if (!result) {
    try { storage?.removeItem(PERFORMANCE_KEY); } catch { /* storage optional */ }
    status.textContent = "Device check unavailable. You can still continue and record your voice.";
    return null;
  }
  try {
    storage?.setItem(PERFORMANCE_KEY, JSON.stringify({ ...result, checkedAt: new Date().toISOString() }));
  } catch { /* Recording does not require this preference. */ }
  status.textContent = "Device check complete. Suggested transcription model: Whisper " +
    result.model[0].toUpperCase() + result.model.slice(1) + ".";
  return result;
}
