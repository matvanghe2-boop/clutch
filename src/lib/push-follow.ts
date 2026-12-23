/** Prévient le serveur que « Mon suivi » a changé, si cet appareil reçoit des notifications. Côté navigateur. */
export async function syncPushFollow(): Promise<void> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (!sub) return;
  await fetch("/api/push", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
}
