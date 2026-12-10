import React from 'react';
import { AlertTriangle, Bot, PenTool, Star } from 'lucide-react';
import { AVATAR_PRESETS } from '../constants/profileAssets';
import { getUserProfileStats, deleteQuiz } from '../lib/db';
import { getUserRoleAndPlan } from '../types';
import { playNotificationSound } from '../lib/sound';
import CosmicLoader from '../components/CosmicLoader';
import {showToast, showAppMessage} from '../components/Toast';
import PageSkeleton from '../components/PageSkeleton';
import { KNOWN_TABS } from '../lib/appRoute';
import { hardReload, isChunkLoadError } from '../lib/chunkReload';
import { MAX_IMPORT_ATTEMPTS, isRouteLoadFailure, recoverRouteLoad } from '../lib/routeLoadRecovery';
import { lazyWithChunkRecovery } from '../lib/lazyChunk';
import { translations } from '../lib/i18n';

// Routes and component-level lazy loads share one recovery path: a chunk that will not load moves
// the page to the deployed build once, and only a failure that survives that shows the screen.
function lazyWithRetry<T extends React.ComponentType<any>>(loader: () => Promise<{ default: T }>, routeKey: string) {
  return lazyWithChunkRecovery(loader, routeKey);
}

type RouteBoundaryState = { hasError: boolean; kind: 'build' | 'unexpected'; code: string; attempt: number; reloading: boolean };
type RouteBoundaryProps = React.PropsWithChildren<{ lang: 'ar' | 'en'; resetKey?: string; onGoHome?: () => void }>;

class LazyRouteErrorBoundary extends React.Component<RouteBoundaryProps, RouteBoundaryState> {
  state: RouteBoundaryState = { hasError: false, kind: 'unexpected', code: '', attempt: 0, reloading: false };
  private mounted = false;

  componentDidMount() {
    this.mounted = true;
  }

  componentWillUnmount() {
    this.mounted = false;
  }

  static getDerivedStateFromError(error: unknown): Partial<RouteBoundaryState> {
    const raw = typeof error === 'string' ? error : (error as { message?: string } | null)?.message || '';
    return {
      hasError: true,
      kind: isRouteLoadFailure(error) ? 'build' : 'unexpected',
      code: raw.replace(/\s+/g, ' ').slice(0, 120) || 'UNKNOWN_ERROR',
      // A chunk that would not load is not a fault in the page: it is a tab that is one deploy
      // behind. The page is on its way to the deployed build, so hold a loading state instead of
      // showing the error card while that happens.
      reloading: isChunkLoadError(error),
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.error('[QuizSpace] route render failed', error, info.componentStack);
    // Covers the lazy loads this boundary did not wrap itself, such as a component-level import.
    // A render fault on a page that is running an older build than the server serves is the same
    // stale build seen from inside the app ("reading 'default' of undefined"), so this asks the
    // recovery in both cases: it only reloads into a build the server actually serves, and only
    // while this tab has a reload to spend. When it cannot, the screen is the honest answer and the
    // loading state stops so the card can show.
    const chunkError = isChunkLoadError(error);
    if (!chunkError) this.setState({ reloading: true });
    void recoverRouteLoad(MAX_IMPORT_ATTEMPTS, { isChunkError: chunkError }).then(recovery => {
      if (this.mounted && recovery === 'give-up') this.setState({ reloading: false });
    });
  }

  componentDidUpdate(prevProps: Readonly<RouteBoundaryProps>) {
    // Moving to another screen is itself a retry: never keep an error card over the new screen.
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState(state => ({ hasError: false, code: '', reloading: false, attempt: state.attempt + 1 }));
    }
  }

  private retry = () => {
    this.setState(state => ({ hasError: false, code: '', reloading: false, attempt: state.attempt + 1 }));
  };

  render() {
    if (!this.state.hasError) {
      // The attempt key remounts the screen, so "try again" really re-runs the route.
      return <React.Fragment key={this.state.attempt}>{this.props.children}</React.Fragment>;
    }

    const isAr = this.props.lang === 'ar';

    // The code for this screen is being fetched from the build the server serves now. Saying
    // "something went wrong" over a reload that is already happening is what confused people.
    if (this.state.reloading) {
      return (
        <section className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 text-center" role="status" aria-live="polite">
          <CosmicLoader />
          <p className="mt-4 text-sm font-bold text-slate-600 dark:text-slate-300">{translations[this.props.lang].loadingLatestVersion}</p>
        </section>
      );
    }

    // The code for this screen could not be fetched at all: the tab is on a build the server no longer
    // serves, or the connection dropped mid-download. A reload is the real answer here.
    if (this.state.kind === 'build') {
      return (
        <section className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 text-center" role="alert">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500"><AlertTriangle className="h-7 w-7" /></div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white">{isAr ? 'تعذر فتح هذه الصفحة' : 'This page could not be opened'}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{isAr ? 'لم يتم تحميل كود هذه الصفحة، غالباً بعد تحديث المنصة أو بسبب انقطاع الاتصال. أعد التحميل للحصول على الإصدار الأحدث.' : 'The code for this page did not load, usually after a platform update or a dropped connection. Reload to get the latest version.'}</p>
          <button type="button" onClick={() => { void hardReload(); }} className="mt-6 min-h-11 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-500">{isAr ? 'إعادة التحميل' : 'Reload page'}</button>
        </section>
      );
    }

    // A fault in the page itself. Saying "update the platform" here sent people reloading for nothing.
    return (
      <section className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 text-center" role="alert">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500"><AlertTriangle className="h-7 w-7" /></div>
        <h2 className="text-xl font-black text-slate-900 dark:text-white">{isAr ? 'حدث خطأ غير متوقع في هذه الصفحة' : 'Something went wrong on this page'}</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{isAr ? 'هذه ليست مشكلة تحديث، بل عطل في هذه الصفحة نفسها. جرّب إعادة المحاولة، ولو تكرر أبلغنا من صفحة الدعم.' : 'This is not a version update, it is a fault on this page itself. Try again, and if it keeps happening tell us from the support page.'}</p>
        <p dir="ltr" className="mt-3 max-w-full break-words rounded-lg bg-slate-900/5 px-3 py-1.5 text-[11px] font-mono text-slate-500 dark:bg-white/5 dark:text-slate-400">{this.state.code}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button type="button" onClick={this.retry} className="min-h-11 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-500">{isAr ? 'إعادة المحاولة' : 'Try again'}</button>
          {this.props.onGoHome && (
            <button type="button" onClick={this.props.onGoHome} className="min-h-11 rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">{isAr ? 'العودة للرئيسية' : 'Back to home'}</button>
          )}
        </div>
      </section>
    );
  }
}

const LazyQuizCreator = lazyWithRetry(() => import('../pages/QuizCreator'), 'quiz-creator');
const LazyLandingPage = lazyWithRetry(() => import('../pages/LandingPage'), 'landing');
const LazyGuestLandingPage = lazyWithRetry(() => import('../pages/GuestLandingPage'), 'guest-landing');
const LazyNotFound = lazyWithRetry(() => import('../pages/NotFound'), 'not-found');
const LazyLegalPage = lazyWithRetry(() => import('../pages/LegalPage'), 'legal-page');
const LazyQuizResolver = lazyWithRetry(() => import('../components/QuizResolver'), 'quiz-resolver');
const LazyNotificationCenter = lazyWithRetry(() => import('../components/NotificationCenter'), 'notifications');
const LazyAdminGuard = lazyWithRetry(() => import('../components/AdminGuard'), 'admin-guard');
const LazyUserProfile = lazyWithRetry(() => import('../pages/UserProfile'), 'user-profile');
const LazyProfileCustomization = lazyWithRetry(() => import('../pages/ProfileCustomizationPage'), 'profile-customization');
const LazySupport = lazyWithRetry(() => import('../pages/Support'), 'support');
const LazyMyQuizzes = lazyWithRetry(() => import('../pages/MyQuizzes').then(module => ({ default: module.MyQuizzes })), 'my-quizzes');
const LazyAdminDashboard = lazyWithRetry(() => import('../pages/AdminDashboard'), 'admin-dashboard');
const LazyAnalyticsDashboard = lazyWithRetry(() => import('../pages/AnalyticsDashboard').then(module => ({ default: module.AnalyticsDashboard })), 'analytics-dashboard');
const LazyBillingSection = lazyWithRetry(() => import('../components/BillingSection').then(module => ({ default: module.BillingSection })), 'billing');
const LazyExploreSection = lazyWithRetry(() => import('../components/ExtraFeatures').then(module => ({ default: module.ExploreSection })), 'explore');
const LazyCategoriesSection = lazyWithRetry(() => import('../components/ExtraFeatures').then(module => ({ default: module.CategoriesSection })), 'categories');
const LazyCommunitySection = lazyWithRetry(() => import('../components/ExtraFeatures').then(module => ({ default: module.CommunitySection })), 'community');
const LazyBookmarksSection = lazyWithRetry(() => import('../components/ExtraFeatures').then(module => ({ default: module.BookmarksSection })), 'bookmarks');
const LazyAchievementsSection = lazyWithRetry(() => import('../components/ExtraFeatures').then(module => ({ default: module.AchievementsSection })), 'achievements');
const LazySettingsSection = lazyWithRetry(() => import('../components/ExtraFeatures').then(module => ({ default: module.SettingsSection })), 'settings');
const LazyLeaderboardSection = lazyWithRetry(() => import('../components/ExtraFeatures').then(module => ({ default: module.LeaderboardSection })), 'leaderboard');
const LazyAIChat = lazyWithRetry(() => import('../pages/AIChat'), 'ai-chat');
const LazyWhiteboardPage = lazyWithRetry(() => import('../pages/WhiteboardPage'), 'whiteboard');
const LazyClassrooms = lazyWithRetry(() => import('../components/Classrooms'), 'classrooms');
const LazyOffers = lazyWithRetry(() => import('../pages/Offers'), 'offers');
const LazyStorePage = lazyWithRetry(() => import('../pages/StorePage'), 'store');

export interface AppRoutesProps {
  mainContainerRef: React.RefObject<HTMLElement | null>;
  activeQuizId: string | null;
  activeTab: string;
  userId: string;
  userName: string;
  quizToEdit: any | null;
  userEmail: string | null;
  userPhoto: string | null;
  userPlanName: string;
  isUserPremium: boolean;
  isAdminUser: boolean;
  isGuestSandbox: boolean;
  isGuestCreateRoute: boolean;
  isCosmoTab: boolean;
  isNotFoundTab: boolean;
  offerSlug: string | null;
  handleOpenOffer: (slug: string) => void;
  usesSharedFrame: boolean;
  isLoadingQuizzes: boolean;
  navKey: number;
  quizzes: any[];
  completions: any[];
  userStats: any;
  urlProfileId: string | null;
  viewMode: 'grid' | 'list';
  lang: 'ar' | 'en';
  darkMode: boolean;
  colorTheme: string;
  hasActiveMembership: boolean;
  /** Server-verified Gold/Diamond entitlement for the AI whiteboard page. */
  hasWhiteboardAccess: boolean;
  authIsAuthenticated: boolean;
  handleSetTab: (tab: string, bypassAuth?: boolean, overrideProfileId?: string | null) => void;
  handleStartQuiz: (quizId: string) => void;
  handleExitQuiz: () => void;
  handleShareQuiz: (id: string, title: string, desc?: string) => void;
  handleToggleViewMode: () => void;
  fetchQuizzesList: () => Promise<void>;
  removeQuizFromCatalog: (quizId: string) => void;
  setIsQuizLocked: React.Dispatch<React.SetStateAction<boolean>>;
  setQuizToEdit: React.Dispatch<React.SetStateAction<any | null>>;
  setAuthModalMode: (mode: any) => void;
  setIsAuthModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setLoginRedirectTab: (tab: string | null) => void;
  setColorTheme: (theme: string) => void;
  setDarkMode: React.Dispatch<React.SetStateAction<boolean>>;
  setUserName: React.Dispatch<React.SetStateAction<string>>;
  setUserPhoto: React.Dispatch<React.SetStateAction<string | null>>;
  setUserCustomId: React.Dispatch<React.SetStateAction<string | null>>;
  setIsUserPremium: React.Dispatch<React.SetStateAction<boolean>>;
  setUserPlanName: React.Dispatch<React.SetStateAction<string>>;
  normalizeUserPhoto: (value: unknown) => string | null;
}

export default function AppRoutes(props: AppRoutesProps) {
  const {
    mainContainerRef, activeQuizId, activeTab, userId, userName, quizToEdit, userEmail, userPhoto, userPlanName,
    isUserPremium, isAdminUser, isGuestSandbox, isGuestCreateRoute,
    isCosmoTab, isNotFoundTab, offerSlug, handleOpenOffer, usesSharedFrame, isLoadingQuizzes, navKey, quizzes, completions, userStats,
    urlProfileId, viewMode, lang, darkMode, colorTheme, hasActiveMembership, hasWhiteboardAccess, authIsAuthenticated, handleSetTab,
    handleStartQuiz, handleExitQuiz, handleShareQuiz, handleToggleViewMode, fetchQuizzesList, removeQuizFromCatalog, setIsQuizLocked,
    setQuizToEdit, setAuthModalMode, setIsAuthModalOpen, setLoginRedirectTab, setColorTheme, setDarkMode, setUserName, setUserPhoto, setUserCustomId,
    setIsUserPremium, setUserPlanName, normalizeUserPhoto,
  } = props;
  // If the full stats load missed its time limit, the plan name read on its own still tells us the plan:
  // a paying user must never be treated as Free just because the heavy stats call was slow.
  const planSource = userStats?.planName && userStats.planName !== 'Free'
    ? userStats
    : (userPlanName ? ({ ...(userStats || {}), planName: userPlanName } as any) : userStats);

  return (
    <main id="main-content" ref={mainContainerRef} tabIndex={-1} className={`${isCosmoTab ? 'theme-page flex-1 w-full p-0 overflow-hidden min-h-0' : (isNotFoundTab ? 'flex-1 w-full min-h-0 p-0 relative z-10' : (usesSharedFrame ? 'page-ground flex-1 w-full px-0 pb-8 pt-2 relative z-10' : 'flex-1 w-full min-h-[100dvh] p-0 relative z-10'))}`}>

        {/* Dynamic screen display selection routing */}
        {activeQuizId ? (
          <LazyQuizResolver

            quizId={activeQuizId}
            userId={userId}
            userName={userName}
            onGoHome={handleExitQuiz}
            onShareQuiz={handleShareQuiz}
            lang={lang}
            onQuizLockChange={setIsQuizLocked}
            userPlan={getUserRoleAndPlan(planSource).plan}
            planName={userPlanName}
            isPremium={isUserPremium}
          />
        ) : (

            <div
              key={`${activeTab}-${activeQuizId || 'screen'}-${navKey}`}
              className={`${isCosmoTab || isNotFoundTab ? 'h-full min-h-0' : (usesSharedFrame ? '' : 'min-h-[100dvh]')} page-transition-enter will-change-transform transform-gpu gsap-tab-wrapper`}
              style={{ backfaceVisibility: 'hidden' }}
            >
              <LazyRouteErrorBoundary lang={lang} resetKey={activeTab} onGoHome={() => handleSetTab('landing')}>
                <React.Suspense fallback={<PageSkeleton lang={lang} />}>
              {activeTab === 'not-found' && (
                <LazyNotFound lang={lang} onGoHome={() => handleSetTab('landing')} />
              )}
              {activeTab.startsWith('legal-') && (
                <LazyLegalPage
                  page={activeTab.replace(/^legal-/, '') as 'terms' | 'privacy' | 'cookies' | 'acceptable-use' | 'contact' | 'portfolio'}
                  lang={lang}
                />
              )}
              {(activeTab === 'offers' || activeTab === 'offer') && (
                <LazyOffers
                  lang={lang}
                  slug={activeTab === 'offer' ? offerSlug : null}
                  isAuthenticated={authIsAuthenticated}
                  onOpenOffer={handleOpenOffer}
                  onRequireSignIn={() => { setAuthModalMode('login'); setIsAuthModalOpen(true); }}
                  onGoToBilling={() => handleSetTab('billing', true)}
                />
              )}
              {activeTab === 'store' && (
                <LazyStorePage
                  userId={userId}
                  userName={userName}
                  isPremium={isUserPremium}
                  planName={userPlanName}
                  lang={lang}
                  onNavigate={handleSetTab}
                  initialView="store"
                />
              )}
              {activeTab === 'landing' && (
                authIsAuthenticated && userId && !userId.startsWith('user-guest') ? (
                  <LazyLandingPage
                  quizzes={quizzes}
                  isLoading={isLoadingQuizzes}
                  currentUserEmail={userEmail}
                  currentUserId={userId}
                  isAdmin={isAdminUser}
                  planName={userPlanName}
                  isPremium={isUserPremium}
                  onRefresh={fetchQuizzesList}
                  onStartQuiz={handleStartQuiz}
                  onCreateQuizTab={() => handleSetTab('create')}
                  onShareQuiz={handleShareQuiz}
                  onEditQuiz={(quiz) => {
                    setQuizToEdit(quiz);
                    handleSetTab('create');
                  }}
                  onViewProfile={(creatorId) => {
                    handleSetTab('profile', false, creatorId);
                  }}
                  onDeleteQuiz={async (quizId) => {
                    const preservedScrollY = window.scrollY;
                    try {
                      await deleteQuiz(quizId);
                      removeQuizFromCatalog(quizId);
                      playNotificationSound('delete');
                      void fetchQuizzesList();
                      showToast('success', lang === 'ar' ? 'تم حذف الاختبار بنجاح.' : 'Quiz deleted successfully.');
                      window.requestAnimationFrame(() => window.scrollTo({ top: preservedScrollY, behavior: 'instant' }));
                    } catch (e) {
                      console.error(e);
                      showToast('error', lang === 'ar' ? 'عذراً، فشل حذف الاختبار من خوادم قاعدة البيانات.' : 'Sorry, the quiz could not be deleted from the database.');
                    }
                  }}
                  lang={lang}
                  onExplore={() => handleSetTab('explore')}
                  onNavigateTab={(tab) => handleSetTab(tab)}
                  onLoginClick={() => {
                    setIsAuthModalOpen(true);
                  }}
                  viewMode={viewMode}
                  onToggleViewMode={handleToggleViewMode}
                  dailyQuiz={{
                    userId,
                    planName: userPlanName,
                    isPremium: isUserPremium,
                    onStartQuiz: handleStartQuiz,
                    onLoginClick: () => setIsAuthModalOpen(true),
                  }}
                />
                ) : (
                  <LazyGuestLandingPage
                    lang={lang}
                    onLogin={() => { setAuthModalMode('login'); setIsAuthModalOpen(true); }}
                    onExplore={() => handleSetTab('explore', true)}
                    onSupport={() => handleSetTab('support', true)}
                  />
                )
              )}

              {activeTab === 'my-quizzes' && (
                <LazyMyQuizzes
                  quizzes={quizzes}
                  isLoading={isLoadingQuizzes}
                  userId={userId}
                  lang={lang}
                  isAdmin={isAdminUser}
                  onStartQuiz={handleStartQuiz}
                  onEditQuiz={(quiz) => {
                    setQuizToEdit(quiz);
                    handleSetTab('create');
                  }}
                  onDeleteQuiz={async (quizId) => {
                    const preservedScrollY = window.scrollY;
                    try {
                      await deleteQuiz(quizId);
                      removeQuizFromCatalog(quizId);
                      playNotificationSound('delete');
                      void fetchQuizzesList();
                      window.requestAnimationFrame(() => window.scrollTo({ top: preservedScrollY, behavior: 'instant' }));
                    } catch (e) {
                      console.error(e);
                      showAppMessage(lang === 'ar' ? 'عذراً، فشل الحذف.' : 'Delete failed.');
                    }
                  }}
                  onShareQuiz={handleShareQuiz}
                  fetchQuizzesList={fetchQuizzesList}
                  userEmail={userEmail}
                />
              )}

              {activeTab === 'analytics' && (
                <LazyAnalyticsDashboard
                  userId={userId}
                  quizzes={quizzes}
                  completions={completions}
                  lang={lang}
                  onStartQuiz={handleStartQuiz}
                  isLoading={isLoadingQuizzes}
                />
              )}

              {activeTab === 'billing' && (
                <LazyBillingSection
                  userId={userId}
                  userEmail={userEmail}
                  lang={lang}
                  isPremium={isUserPremium}
                  userName={userName}
                />
              )}

              {activeTab === 'notifications' && (
                <LazyNotificationCenter lang={lang} userId={userId} />
              )}

              {activeTab === 'create' && (
                isGuestCreateRoute ? (
                  <section className="min-h-[60vh] flex items-center justify-center py-12" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
                    <div className="w-full max-w-xl rounded-[28px] border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 p-8 sm:p-10 text-center shadow-xl backdrop-blur-xl">
                      <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#007472]/15 via-[#2AC3BB]/20 to-[#EE8361]/15 border border-[#EE8361]/25 text-3xl shadow-lg shadow-[#EE8361]/10">
                        <PenTool className="w-8 h-8 text-[#EE8361]" />
                      </div>
                      <h2 className="text-xl font-black text-slate-900 dark:text-white">
                        {lang === 'ar' ? 'سجّل الدخول لإنشاء اختبار' : 'Sign in to create a quiz'}
                      </h2>
                      <p className="mt-3 text-sm leading-7 text-slate-500 dark:text-slate-400">
                        {lang === 'ar' ? 'يمكنك تصفح الاختبارات كزائر، لكن إنشاء اختبار جديد يتطلب حساباً.' : 'You can browse quizzes as a guest, but creating a quiz requires an account.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthModalMode('register');
                          setIsAuthModalOpen(true);
                        }}
                        className="mt-7 inline-flex items-center gap-2 rounded-2xl bg-[#EE8361] px-6 py-3 text-sm font-black text-[#14100c] shadow-lg shadow-[#007472]/20 transition hover:shadow-xl hover:shadow-[#EE8361]/25 hover:scale-[1.02]"
                      >
                        <Star className="w-4 h-4 text-white" />
                        <span>{lang === 'ar' ? 'التسجيل أو تسجيل الدخول' : 'Sign up or sign in'}</span>
                      </button>
                    </div>
                  </section>
                ) : (
                  <LazyQuizCreator
                    userId={userId}
                    userName={userName}
                    userEmail={userEmail || ''}
                    quizToEdit={quizToEdit}
                    onQuizCreated={(options) => {
                      // The extraction/solve flow intentionally keeps the verified
                      // editor mounted. Clearing quizToEdit here can trigger a
                      // parent-driven state transition while QuizCreator is still
                      // applying the solved questions, which makes the editor look
                      // empty even though the quiz was already saved.
                      if (!options?.keepCreatorOpen) {
                        setQuizToEdit(null);
                        handleSetTab('my-quizzes');
                      }
                      void fetchQuizzesList();
                    }}
                    onCancelEdit={() => {
                      setQuizToEdit(null);
                      handleSetTab('my-quizzes');
                    }}
                    lang={lang}
                    onOpenAuthModal={(mode) => {
                      setAuthModalMode(mode);
                      setIsAuthModalOpen(true);
                    }}
                    userPlan={getUserRoleAndPlan(planSource || { userId: '', name: '', createdQuizzes: [], completions: [] }).plan}
                    isAdmin={isAdminUser}
                  />
                )
              )}

              {activeTab === 'profile' && (
                <LazyUserProfile
                  profileId={urlProfileId || userId}
                  currentUserId={userId}
                  currentUserName={userName}
                  currentUserEmail={userEmail}
                  currentUserPhoto={userPhoto}
                  onUpdateName={(name) => {
                    setUserName(name);
                    localStorage.setItem('quiz_userName', name);
                  }}
                  onUpdatePhoto={(photo) => {
                    setUserPhoto(normalizeUserPhoto(photo));
                  }}
                  onUpdateCustomId={(cid) => {
                    setUserCustomId(cid);
                  }}
                   onStartQuiz={handleStartQuiz}
                   onShareQuiz={handleShareQuiz}
                  lang={lang}
                  colorTheme={colorTheme}
                  setColorTheme={setColorTheme}
                  onPremiumStatusChange={async (isPremium, plan) => {
                    try {
                      const stats = await getUserProfileStats(urlProfileId || userId);
                      if (stats) {
                        setIsUserPremium(!!stats.isPremium);
                        setUserPlanName(stats.planName || '');
                      }
                    } catch (_) {
                      setIsUserPremium(isPremium);
                      if (plan !== undefined) setUserPlanName(plan);
                    }
                  }}
                  onOpenBilling={() => handleSetTab('billing')}
                  onNavigate={handleSetTab}
                />
              )}

              {activeTab === 'customization' && (
                <LazyProfileCustomization
                  userId={userId}
                  userName={userName}
                  userEmail={userEmail}
                  currentPhoto={userPhoto}
                  lang={lang}
                  onUpdatePhoto={(photo) => setUserPhoto(normalizeUserPhoto(photo))}
                  onNavigate={handleSetTab}
                />
              )}

              {activeTab === 'explore' && (
                <LazyExploreSection
                  quizzes={quizzes}
                  onStartQuiz={handleStartQuiz}
                  lang={lang}
                  onViewProfile={(creatorId) => { handleSetTab('profile', false, creatorId); }}
                  isPremium={isUserPremium}
                  planName={userPlanName}
                  isLoading={isLoadingQuizzes}
                />
              )}

              {activeTab === 'aichat' && hasActiveMembership && (
                <LazyAIChat
                  lang={lang}
                  darkMode={darkMode}
                  isPremium={isUserPremium}
                  planName={userPlanName}
                  userId={userId}
                  userName={userName}
                  currentPage={activeTab}
                  siteStatus="QuizSpace يعمل بشكل طبيعي"
                  userPhoto={userPhoto || undefined}
                  defaultAvatar={AVATAR_PRESETS[0].url}
                  onUpgradeClick={() => handleSetTab('billing')}
                  onOpenGeneratedQuiz={(quizId) => handleStartQuiz(quizId)}
                  onNavigate={(tab) => handleSetTab(tab)}
                  onOpenAuthModal={(mode) => {
                    setAuthModalMode(mode);
                    setIsAuthModalOpen(true);
                  }}
                />
              )}
              {activeTab === 'aichat' && !hasActiveMembership && (
                <section className="flex min-h-[65vh] w-full items-center justify-center px-4 py-16 sm:px-6">
                  <div className="w-full max-w-xl rounded-3xl border border-violet-200/70 bg-white/90 p-8 text-center shadow-xl shadow-violet-500/10 backdrop-blur-xl dark:border-violet-500/20 dark:bg-slate-950/90 sm:p-12">
                    <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#007472] via-[#2AC3BB] to-[#EE8361] text-3xl shadow-lg shadow-[#007472]/25">
                      <Bot className="w-8 h-8 text-white animate-pulse" />
                    </div>
                    <h2 className="text-2xl font-black text-slate-900 dark:text-white">{lang === 'ar' ? 'كوزمو متاح للأعضاء فقط' : 'Cosmo is for members only'}</h2>
                    <p className="mx-auto mt-4 max-w-md text-sm leading-7 text-slate-600 dark:text-slate-300">{lang === 'ar' ? 'فعّل أي عضوية للوصول إلى المحادثة الذكية وأدوات كوزمو.' : 'Activate any membership to unlock Cosmo AI chat and its tools.'}</p>
                    <button type="button" onClick={() => handleSetTab('billing')} className="mt-7 inline-flex items-center gap-2 rounded-2xl bg-[#EE8361] px-6 py-3 text-sm font-black text-[#14100c] shadow-lg shadow-[#007472]/20 transition hover:-translate-y-0.5 hover:shadow-xl hover:shadow-[#EE8361]/25">
                      <Star className="w-4 h-4 text-white" />
                      <span>{lang === 'ar' ? 'عرض الباقات وتفعيل العضوية' : 'View plans and activate membership'}</span>
                    </button>
                  </div>
                </section>
              )}

              {activeTab === 'whiteboard' && (
                <LazyWhiteboardPage
                  lang={lang}
                  isPremium={isUserPremium}
                  planName={userPlanName}
                  hasAccess={hasWhiteboardAccess}
                  onOpenBilling={() => handleSetTab('billing')}
                />
              )}

              {activeTab === 'categories' && (
                <LazyCategoriesSection
                  quizzes={quizzes}
                  onStartQuiz={handleStartQuiz}
                  lang={lang}
                  onViewProfile={(creatorId) => { handleSetTab('profile', false, creatorId); }}
                />
              )}

              {activeTab === 'community' && (
                <LazyCommunitySection lang={lang} userId={userId} userName={userName} userEmail={userEmail} userRole={getUserRoleAndPlan(planSource).role} isGuest={isGuestSandbox} isAdmin={isAdminUser} />
              )}

              {activeTab === 'classrooms' && (
                <LazyClassrooms
                  lang={lang}
                  currentUserId={userId}
                  currentUserName={userName}
                  currentUserPhoto={userPhoto}
                  userPlan={getUserRoleAndPlan(planSource).plan}
                  currentUserEmail={userEmail}
                  onStartQuiz={handleStartQuiz}
                  isGuest={isGuestSandbox}
                  isAdmin={isAdminUser}
                  quizzes={quizzes}
                />
              )}

              {activeTab === 'bookmarks' && (
                <LazyBookmarksSection
                  quizzes={quizzes}
                  onStartQuiz={handleStartQuiz}
                  lang={lang}
                  onViewProfile={(creatorId) => { handleSetTab('profile', false, creatorId); }}
                  userId={userId}
                />
              )}

              {activeTab === 'achievements' && (
                <LazyAchievementsSection lang={lang} completions={completions} quizzes={quizzes} userId={userId} isPremium={isUserPremium} />
              )}

              {activeTab === 'rewards' && (
                <LazyStorePage
                  userId={userId}
                  userName={userName}
                  isPremium={isUserPremium}
                  planName={userPlanName}
                  lang={lang}
                  onNavigate={handleSetTab}
                  initialView="games"
                />
              )}

              {activeTab === 'leaderboard' && (
                <LazyLeaderboardSection lang={lang} quizzes={quizzes} />
              )}

              {activeTab === 'settings' && (
                <LazySettingsSection
                  lang={lang}
                  userName={userName}
                  onUpdateName={(name) => {
                    setUserName(name);
                    localStorage.setItem('quiz_userName', name);
                  }}
                  colorTheme={colorTheme}
                  setColorTheme={setColorTheme}
                  darkMode={darkMode}
                  setDarkMode={setDarkMode}
                  isPremium={isUserPremium}
                  currentUserId={userId}
                  currentUserEmail={userEmail}
                  userPlanName={getUserRoleAndPlan(planSource).plan}
                />
              )}

              {activeTab === 'support' && (
                <React.Suspense fallback={<CosmicLoader />}>
                  <LazySupport lang={lang} />
                </React.Suspense>
              )}

              {activeTab === 'admin' && (
                <LazyAdminGuard userId={userId}>
                  <React.Suspense fallback={
                    <div className="flex items-center justify-center min-h-[400px]">
                      <CosmicLoader />
                    </div>
                  }>
                    <LazyAdminDashboard
                      quizzes={quizzes}
                      lang={lang}
                      onViewProfile={(creatorId) => { handleSetTab('profile', false, creatorId); }}
                      onEditQuiz={(quiz) => { setQuizToEdit(quiz); handleSetTab('create'); }}
                      onDeleteQuiz={async (quizId) => {
                        await deleteQuiz(quizId);
                        removeQuizFromCatalog(quizId);
                        void fetchQuizzesList();
                      }}
                      currentUserId={userId}
                      currentUserEmail={userEmail}
                    />
                  </React.Suspense>
                </LazyAdminGuard>
              )}

              {/* Safety net: a tab that has no screen of its own must never leave the header sitting
                  over an empty page. Unknown tabs resolve to not-found in lib/appRoute, so this only
                  catches a tab that was added to the known list without a screen. */}
              {!KNOWN_TABS.has(activeTab) && activeTab !== 'offer' && activeTab !== 'not-found' && !activeTab.startsWith('legal-') && (
                <LazyNotFound lang={lang} onGoHome={() => handleSetTab('landing')} />
              )}
                </React.Suspense>
              </LazyRouteErrorBoundary>
            </div>

        )}

    </main>
  );
}
