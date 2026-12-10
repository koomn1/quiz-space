import { useEffect, useRef, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}
import {
  activateQuizSpaceServiceWorkerUpdate,
  clearQuizSpaceAppShellCache,
  currentBundleUrl,
  detectDeployedBundle,
  precacheQuizSpaceProfileAssets,
  registerQuizSpaceServiceWorker,
} from '../lib/serviceWorker';

export function ServiceWorkerUpdatePrompt() {
  const [updateRegistration, setUpdateRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [newBuildReady, setNewBuildReady] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(() => typeof navigator === 'undefined' ? true : navigator.onLine);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const reloadAfterControllerChange = useRef(false);

  useEffect(() => {
    let isMounted = true;
    // The first worker claims the page during normal startup. Reloading on
    // that controllerchange races page.evaluate/navigation in browsers and
    // can interrupt the app before profile assets finish precaching. Only
    // reload after the user explicitly accepted an update.
    const onControllerChange = () => {
      if (reloadAfterControllerChange.current) window.location.reload();
    };
    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange);

    void registerQuizSpaceServiceWorker({
      onUpdateReady: (registration) => {
        if (isMounted) setUpdateRegistration(registration);
      },
    }).then((registration) => {
      if (registration) void precacheQuizSpaceProfileAssets(registration);
    });

    return () => {
      isMounted = false;
      navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setIsInstalled(standalone);
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setInstallEvent(null);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // A new worker only installs when sw.js itself changes, so a deploy that leaves sw.js alone
  // never raised the prompt and the tab kept its old build. Ask the server which bundle it is
  // serving now and compare it with the one this page is running.
  useEffect(() => {
    const baseUrl = ((import.meta as any).env?.BASE_URL || '/').replace(/\/?$/, '/');
    let cancelled = false;
    const check = async () => {
      const deployed = await detectDeployedBundle(baseUrl);
      const running = currentBundleUrl();
      if (cancelled || !deployed || !running) return;
      if (new URL(deployed, window.location.origin).pathname !== new URL(running, window.location.origin).pathname) {
        setNewBuildReady(true);
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), 10 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const installApp = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === 'accepted') setIsInstalled(true);
    setInstallEvent(null);
  };

  const applyUpdate = async () => {
    setIsRefreshing(true);
    if (updateRegistration && activateQuizSpaceServiceWorkerUpdate(updateRegistration)) {
      reloadAfterControllerChange.current = true;
      window.setTimeout(() => window.location.reload(), 5_000);
      return;
    }
    // No waiting worker: the shell this tab holds is the old one. Drop it so the reload fetches
    // the deployed document instead of the cached copy.
    await clearQuizSpaceAppShellCache();
    window.location.reload();
  };

  const hasUpdate = Boolean(updateRegistration) || newBuildReady;
  if (!hasUpdate && isOnline) return null;

  return (
    <>
      {installEvent && !isInstalled && (
        <aside aria-live="polite" className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[100] mx-auto max-w-md rounded-2xl border border-[#007472]/30 bg-slate-950/95 p-4 text-right text-sm text-slate-100 shadow-2xl backdrop-blur-xl" dir="rtl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#007472]/15 text-lg">⌂</div>
            <div className="min-w-0 flex-1"><p className="font-black text-[#007472] dark:text-[#2AC3BB]">ثبّت QuizSpace على جهازك</p><p className="mt-1 text-xs leading-5 text-slate-300">وصول أسرع وتجربة كاملة حتى عند ضعف الإنترنت.</p></div>
            <button type="button" onClick={() => void installApp()} className="min-h-10 shrink-0 rounded-xl bg-[#007472] px-3 text-xs font-black text-slate-950 transition-transform active:scale-[0.97]">تثبيت</button>
          </div>
        </aside>
      )}
      {!isOnline && (
        <aside aria-live="polite" className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[100] mx-auto max-w-md rounded-2xl border border-amber-300/30 bg-slate-950/95 p-4 text-right text-sm text-slate-100 shadow-2xl backdrop-blur-xl" dir="rtl">
          <p className="font-black text-amber-200">أنت تعمل الآن دون اتصال</p>
          <p className="mt-1 text-xs leading-5 text-slate-300">يمكنك متابعة الصفحات والمواد التي سبق فتحها. ستتم مزامنة الإجراءات عند عودة الإنترنت.</p>
        </aside>
      )}
      {hasUpdate && (
        // A bottom banner, not a full-screen modal: the update notice used to cover the page and
        // swallow the next click, which on the create screen cost the author the publish click on
        // a draft they had just written. Nothing here blocks the page underneath.
        <aside
          aria-live="polite"
          role="status"
          dir="rtl"
          className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[100] mx-auto max-w-md rounded-2xl border border-cyan-300/40 bg-slate-950/95 p-4 text-right text-sm text-slate-100 shadow-2xl backdrop-blur-xl"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-400/15 text-lg text-cyan-300" aria-hidden="true">↑</div>
            <div className="min-w-0 flex-1">
              <p className="font-black text-cyan-300">يتوفر إصدار أحدث من QuizSpace</p>
              <p className="mt-1 text-xs leading-5 text-slate-300">حدّث الصفحة عندما يناسبك لتظهر التحسينات الجديدة. عملك الحالي لن يُفقد بالضغط على الصفحة.</p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => void applyUpdate()}
              disabled={isRefreshing}
              className="min-h-10 flex-1 rounded-xl bg-cyan-400 px-4 text-xs font-black text-slate-950 transition-transform duration-150 active:scale-[0.98] disabled:cursor-wait disabled:opacity-70"
            >
              {isRefreshing ? 'جارٍ التحديث' : 'تحديث الآن'}
            </button>
            <button
              type="button"
              onClick={() => {
                setUpdateRegistration(null);
                setNewBuildReady(false);
              }}
              className="min-h-10 shrink-0 rounded-xl px-3 text-xs font-bold text-slate-400 transition-colors hover:text-white"
            >
              لاحقاً
            </button>
          </div>
        </aside>
      )}
    </>
  );
}
