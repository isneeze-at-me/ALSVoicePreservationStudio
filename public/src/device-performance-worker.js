// Run off the UI thread with synthetic data only. No microphone or network.
function cpuBenchmark() {
  const n = 128, a = new Float32Array(n*n), b = new Float32Array(n*n);
  for (let i = 0; i < a.length; i++) {
    a[i] = (i % 31) / 31;
    b[i] = (i % 17) / 17;
  }
  function multiply() {
    let checksum = 0;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        let sum = 0;
        for (let k = 0; k < n; k++) sum += a[r*n+k] * b[c*n+k];
        checksum += sum;
      }
    }
    return checksum;
  }
  multiply(); // Warm up the JS engine.
  let operations = 0, checksum = 0;
  const start = performance.now();
  do {
    checksum += multiply();
    operations += 2*n*n*n;
  } while (performance.now() - start < 200);
  if (!Number.isFinite(checksum) || checksum <= 0) throw new Error("Invalid benchmark");
  return operations / Math.max(1, performance.now() - start) / 1e6;
}

async function gpuBenchmark() {
  if (!navigator.gpu) return 0;
  let device, input, output, readback;
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter || adapter.info?.isFallbackAdapter) return 0;
    device = await adapter.requestDevice();
    const n = 256, bytes = n*n*4;
    input = device.createBuffer({size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
    output = device.createBuffer({size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC});
    readback = device.createBuffer({size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST});
    device.queue.writeBuffer(input, 0, new Float32Array(n*n).fill(1));
    const pipeline = await device.createComputePipelineAsync({
      layout: "auto",
      compute: { module: device.createShaderModule({code: `
        @group(0) @binding(0) var<storage, read> a: array<f32>;
        @group(0) @binding(1) var<storage, read_write> result: array<f32>;
        @compute @workgroup_size(8,8)
        fn main(@builtin(global_invocation_id) id: vec3<u32>) {
          var sum = 0.0;
          for(var k=0u;k<256u;k++) { sum += a[id.y*256u+k]*a[k*256u+id.x]; }
          result[id.y*256u+id.x] = sum;
        }`}), entryPoint: "main" }
    });
    const bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
      {binding:0, resource:{buffer:input}}, {binding:1, resource:{buffer:output}}
    ]});
    function submit(repetitions, copy = false) {
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind);
      for (let i=0;i<repetitions;i++) pass.dispatchWorkgroups(n/8,n/8);
      pass.end();
      if (copy) encoder.copyBufferToBuffer(output,0,readback,0,bytes);
      device.queue.submit([encoder.finish()]);
    }
    submit(1);
    await device.queue.onSubmittedWorkDone();
    const repetitions = 8, start = performance.now();
    submit(repetitions, true);
    await readback.mapAsync(GPUMapMode.READ);
    const elapsed = Math.max(1, performance.now() - start);
    const samples = new Float32Array(readback.getMappedRange());
    const valid = samples[0] === n && samples[samples.length-1] === n;
    readback.unmap();
    return valid ? 2*n*n*n*repetitions/elapsed/1e6 : 0;
  } catch { return 0; }
  finally { readback?.destroy(); output?.destroy(); input?.destroy(); device?.destroy(); }
}

const cpuGflops = cpuBenchmark();
const memoryGB = navigator.deviceMemory || 0;
postMessage({stage:"cpu", cpuGflops, memoryGB});
const gpuGflops = await gpuBenchmark();
postMessage({stage:"complete", cpuGflops, gpuGflops, memoryGB});
