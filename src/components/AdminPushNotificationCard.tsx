import { useEffect, useState, useCallback } from "react";
import { API_URL } from "@/config/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Bell, BellOff, Check, Send, Smartphone, AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface AdminPushNotificationCardProps {
  userId: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function detectIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export const AdminPushNotificationCard = ({ userId }: AdminPushNotificationCardProps) => {
  const [isSupported, setIsSupported] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [totalDevices, setTotalDevices] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [testLoading, setTestLoading] = useState(false);

  const checkStatus = useCallback(async () => {
    const ios = detectIOS();
    const standalone = detectStandalone();
    setIsIOS(ios);
    setIsStandalone(standalone);

    const supported =
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;

    setIsSupported(supported);

    if (!supported) {
      setLoading(false);
      return;
    }

    setPermission(Notification.permission);

    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      const endpointParam = sub?.endpoint ? `&endpoint=${encodeURIComponent(sub.endpoint)}` : "";
      const res = await fetch(`${API_URL}/push/status?userId=${encodeURIComponent(userId)}${endpointParam}`);
      if (res.ok) {
        const data = await res.json();
        setTotalDevices(data.totalDevices || 0);
        setIsSubscribed(Boolean(sub && data.currentDeviceSubscribed));
      } else {
        setIsSubscribed(Boolean(sub));
      }
    } catch (error) {
      console.error("Erreur vérification statut push:", error);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    checkStatus();
  }, [checkStatus]);

  const handleEnable = async () => {
    if (!isSupported) {
      toast.error("Votre navigateur ne supporte pas les notifications push.");
      return;
    }

    setActionLoading(true);
    try {
      // Appel direct dans le geste utilisateur (obligatoire sur Safari / iOS)
      const result = await Notification.requestPermission();
      setPermission(result);

      if (result !== "granted") {
        toast.error("Autorisation refusée. Activez les notifications dans les réglages de votre navigateur.");
        return;
      }

      // Enregistrer le Service Worker
      await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      const registration = await navigator.serviceWorker.ready;

      // Récupérer la clé publique VAPID du serveur
      const keyRes = await fetch(`${API_URL}/push/vapid-public-key`);
      if (!keyRes.ok) {
        throw new Error("Impossible de récupérer la clé de notification du serveur");
      }
      const { publicKey } = await keyRes.json();

      // Créer ou réutiliser l'abonnement push
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }

      // Enregistrer sur le serveur pour cet administrateur
      const saveRes = await fetch(`${API_URL}/push/subscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          subscription: subscription.toJSON(),
        }),
      });

      if (!saveRes.ok) {
        const err = await saveRes.json().catch(() => ({}));
        throw new Error(err.error || "Erreur lors de l'enregistrement de l'abonnement");
      }

      setIsSubscribed(true);
      await checkStatus();
      toast.success("Notifications push activées sur cet appareil !");
    } catch (error: unknown) {
      console.error("Erreur activation notifications push:", error);
      const message = error instanceof Error ? error.message : "Erreur lors de l'activation des notifications";
      toast.error(message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleDisable = async () => {
    setActionLoading(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = registration ? await registration.pushManager.getSubscription() : null;
      const endpoint = subscription?.endpoint;

      if (subscription) {
        await subscription.unsubscribe();
      }

      await fetch(`${API_URL}/push/unsubscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, endpoint }),
      });

      setIsSubscribed(false);
      await checkStatus();
      toast.success("Notifications push désactivées sur cet appareil.");
    } catch (error) {
      console.error("Erreur désactivation notifications push:", error);
      toast.error("Erreur lors de la désactivation des notifications.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleSendTest = async () => {
    setTestLoading(true);
    try {
      const res = await fetch(`${API_URL}/push/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Échec de l'envoi de la notification test");
      }
      toast.success("Notification test envoyée ! Vérifiez vos notifications système.");
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Erreur lors de l'envoi du test";
      toast.error(message);
    } finally {
      setTestLoading(false);
    }
  };

  const needsIOSInstall = isIOS && !isStandalone;

  return (
    <Card className="border-primary/20">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-primary" />
            Notifications Push Administrateur
          </CardTitle>
          <Badge variant="outline" className="border-primary/40 text-primary">
            Admin uniquement
          </Badge>
        </div>
        <CardDescription>
          Recevez une notification native directement sur votre iPhone, Mac ou ordinateur dès qu&apos;un client effectue une nouvelle demande de réservation.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {needsIOSInstall && (
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-amber-600 dark:text-amber-400">
              <Smartphone className="w-5 h-5 shrink-0" />
              <span>Installation requise sur iPhone / iPad (Apple Web App)</span>
            </div>
            <p className="text-sm text-muted-foreground">
              Sur iOS, Apple autorise les notifications push uniquement lorsque le site est ajouté à l&apos;écran d&apos;accueil :
            </p>
            <ol className="text-sm text-muted-foreground list-decimal list-inside space-y-1">
              <li>Appuyez sur le bouton <strong>Partager</strong> en bas de Safari</li>
              <li>Sélectionnez <strong>« Sur l&apos;écran d&apos;accueil »</strong> puis <strong>Ajouter</strong></li>
              <li>Ouvrez l&apos;application <strong>ChopTaLoc</strong> depuis votre écran d&apos;accueil et activez les notifications ici</li>
            </ol>
          </div>
        )}

        {!needsIOSInstall && !isSupported && !loading && (
          <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-medium text-destructive">Navigateur non compatible</p>
              <p className="text-muted-foreground mt-1">
                Les notifications push Web nécessitent HTTPS et un navigateur compatible (Safari 16.4+, Chrome, Edge ou Firefox).
              </p>
            </div>
          </div>
        )}

        {!needsIOSInstall && isSupported && permission === "denied" && (
          <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 flex items-start gap-3">
            <BellOff className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-medium text-destructive">Notifications bloquées</p>
              <p className="text-muted-foreground mt-1">
                Vous avez refusé l&apos;autorisation sur cet appareil. Pour les réactiver, autorisez les notifications pour ChopTaLoc dans les réglages de votre navigateur ou d&apos;iOS (Réglages → Notifications → ChopTaLoc).
              </p>
            </div>
          </div>
        )}

        {!needsIOSInstall && isSupported && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 border rounded-xl bg-card">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <p className="font-medium">Alertes nouvelles réservations</p>
                {isSubscribed ? (
                  <Badge variant="default" className="gap-1 bg-green-600 hover:bg-green-600">
                    <Check className="w-3 h-3" />
                    Activé
                  </Badge>
                ) : (
                  <Badge variant="secondary">Désactivé</Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {isSubscribed
                  ? `Cet appareil recevra une alerte à chaque demande de réservation.${totalDevices > 1 ? ` (${totalDevices} appareils actifs)` : ""}`
                  : "Cliquez sur Activer pour autoriser les notifications natives sur cet appareil."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isSubscribed ? (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleSendTest}
                    disabled={testLoading || actionLoading}
                    className="gap-2"
                  >
                    {testLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    Tester
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleDisable}
                    disabled={actionLoading}
                  >
                    {actionLoading ? "Traitement..." : "Désactiver"}
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  onClick={handleEnable}
                  disabled={loading || actionLoading || permission === "denied"}
                  className="gap-2"
                >
                  {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bell className="w-4 h-4" />}
                  Activer les notifications
                </Button>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
