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
  status.textContent=result.platform==="other" ? "We couldn't identify your device. Please choose it below." : "Detected: "+(result.version || select.selectedOptions[0].textContent)+". Change this if it is incorrect.";
  render();
}).catch(()=>{if(!manual)status.textContent="Choose your device below.";});
