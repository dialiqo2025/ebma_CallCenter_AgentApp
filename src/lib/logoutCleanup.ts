type LogoutCleanup = {
  remotelyEnded: boolean;
  pendingCampaign: Promise<unknown> | null;
  leaveQueue: () => Promise<unknown>;
  onQueueFailure: () => void;
  recordLogout: () => Promise<unknown>;
  endSession: () => Promise<unknown>;
  stopVoip: () => Promise<unknown>;
};

/** Keep authenticated queue cleanup ordered, while SIP shuts down independently. */
export async function runLogoutCleanup(actions: LogoutCleanup) {
  const backendCleanup = async () => {
    // Remote logout already completed server cleanup; never end the replacement session.
    if (actions.remotelyEnded) return;
    await actions.pendingCampaign?.catch(() => undefined);
    try {
      await actions.leaveQueue();
    } catch {
      actions.onQueueFailure();
    }
    await Promise.allSettled([
      Promise.resolve().then(actions.recordLogout),
      Promise.resolve().then(actions.endSession),
    ]);
  };

  return Promise.allSettled([
    backendCleanup(),
    Promise.resolve().then(actions.stopVoip),
  ]);
}
