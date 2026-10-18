// Utility to convert VAPID public key
export function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function subscribeToPush(apiUrl: string, token: string): Promise<boolean> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    throw new Error('Les notifications push ne sont pas supportées par ce navigateur.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return false;
  }

  const reg = await navigator.serviceWorker.ready;

  // Récupérer la clé publique VAPID
  const keyRes = await fetch(`${apiUrl}/notifications/vapid-key`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!keyRes.ok) {
    throw new Error('Impossible de récupérer la clé de notification du serveur.');
  }
  const { publicKey } = await keyRes.json();
  if (!publicKey) {
    throw new Error('Clé publique de notification manquante.');
  }

  const applicationServerKey = urlBase64ToUint8Array(publicKey);
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey
  });

  // Envoyer l'abonnement au serveur
  const subRes = await fetch(`${apiUrl}/notifications/subscribe`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ subscription: sub })
  });

  if (!subRes.ok) {
    throw new Error("Erreur lors de l'enregistrement de l'abonnement côté serveur.");
  }

  return true;
}
