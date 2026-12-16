import { detectDevice, microphoneInstructions } from "./device-guide.js";
// No microphone permission, network requests, storage writes or device identifiers.
// A manual selection always takes priority over asynchronous browser hints.
const select = document.querySelector("#device-platform");
const status = document.querySelector("#device-status");
const list = document.querySelector("#mic-instructions");
const note = document.querySelector("#mic-note");
let manual = false;
function render() {
  const external = document.querySelector('input[name="mic-type"]:checked')?.value === "external";
  list.replaceChildren(...microphoneInstructions(select.value,external).map(text => {
    const item = document.createElement("li"); item.textContent = text; return item;
  }));
  note.textContent = external ? "Your microphone will be checked in Step 4. Connecting it does not guarantee your browser will use it." : "No special equipment is required.";
}
select.addEventListener("change",()=>{manual=true;status.textContent="Showing instructions for your selected device.";render();});
document.querySelectorAll('input[name="mic-type"]').forEach(input=>input.addEventListener("change",render));
render();
detectDevice(navigator).then(result=>{
  if(manual) return;
  select.value=result.platform;
  const knownWindows = result.platform === "win10" || result.platform === "win11";
  const label = select.selectedOptions[0].textContent;
  if (result.platform === "other") status.textContent = "We couldn't identify your operating system. Choose one below, or leave I don’t know selected.";
  else if (result.version || knownWindows) status.textContent = "Detected: " + (result.version || label) + ". Change this if it is incorrect.";
  else status.textContent = "Detected: " + label.split(" — ")[0] + ". Version unavailable. Choose your operating system or version below if you know it.";
  render();
}).catch(()=>{if(!manual)status.textContent="Choose your operating system below, or select I don’t know.";});
