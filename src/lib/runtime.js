import { runDueRechecks } from "./checks.js";
import { startTelegramPolling } from "./telegram-bot.js";

const state = globalThis;

export function startBackgroundJobs() {
  if (state.backgroundStarted) return;
  state.backgroundStarted = true;
  startTelegramPolling().catch((error) => {
    console.error("telegram start", error.message);
  });
  const tick = async () => {
    try {
      await runDueRechecks();
    } catch (error) {
      console.error("recheck loop", error.message);
    }
  };
  tick();
  state.recheckTimer = setInterval(tick, 15 * 60 * 1000);
}
